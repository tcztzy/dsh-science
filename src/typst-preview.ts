import { hash, randomUUID } from "node:crypto";
import { watch } from "node:fs";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { util } from "zod/v4/core";
import {
  typstRelativePathSchema,
  type LocateTypstQuoteRequest,
  type ResolveTypstSourceAtPointRequest,
  type TypstDocumentPreview,
  type TypstSourceUpdate,
  type UpdateTypstSourceRequest,
} from "./contracts.js";
import { TypstError, type TypstErrorCode } from "./errors.js";
import { TinymistPreview, tinymistOffset } from "./tinymist-preview.js";
import { parsedImagePath, parsedQuoteEnd } from "./typst-quote.js";
import type { TypstProcessHandle, TypstProcessRuntime } from "./subprocess.js";

const PDF_HEADER = Buffer.from("%PDF-");
const PDF_CHANGED = "The PDF changed. Try again in the current preview.";
const WATCH_ENVIRONMENT: NodeJS.ProcessEnv = { NO_PROXY: "", no_proxy: "" };
for (const name of ["ALL_PROXY", "HTTP_PROXY", "HTTPS_PROXY"]) {
  WATCH_ENVIRONMENT[name] = WATCH_ENVIRONMENT[name.toLowerCase()] = "http://127.0.0.1:9";
}

function previewFailure(stage: string, error: unknown): string {
  const detail = (error instanceof Error ? error.message : String(error ?? ""))
    .replace(/[\u0000-\u001F\u007F]+/gu, " ").trim().slice(0, 1024);
  return detail ? `${stage}: ${detail}` : `${stage}.`;
}

export interface TypstPreviewRuntimeConfig {
  readonly command: string;
  readonly tinymistCommand?: string;
  readonly graceMs: number;
  readonly initialCompileTimeoutMs: number;
  readonly maxDiagnosticsBytes: number;
  readonly maxPdfBytes: number;
  readonly maxSourceBytes: number;
}

interface PreviewRequest {
  readonly workspaceKey: string;
  readonly workspaceRoot: string;
  readonly relativePath: string;
  readonly signal?: AbortSignal;
}

type Revision = `sha256:${string}`;
type ResolveRequest = PreviewRequest & ResolveTypstSourceAtPointRequest;
type PointRequest = ResolveRequest & { readonly geometry: NonNullable<LocateTypstQuoteRequest["geometry"]> };

interface AuthorizedPaper {
  readonly path: string;
  readonly sourceMtimeMs: number;
  readonly document: TypstSourceUpdate & { readonly sourceRevision: Revision };
}

export interface TypstQuoteLocation {
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly endLine: number;
  readonly endColumn: number;
  readonly context: string;
}

function quoteLocation(path: string, source: string, start: number, end: number): TypstQuoteLocation {
  const position = (offset: number) => {
    const before = source.slice(0, offset);
    return { line: before.split("\n").length, column: offset - before.lastIndexOf("\n") };
  };
  const from = position(start);
  const to = position(end);
  const lines = source.split("\n");
  const context = lines.slice(Math.max(0, from.line - 2), to.line + 1).join("\n").slice(0, 280);
  return { path, ...from, endLine: to.line, endColumn: to.column, context };
}

interface LastPdf {
  readonly base64: string;
  readonly compiledAt: number;
  readonly revision: Revision;
  readonly size: number;
  readonly sourceRevision: Revision;
  readonly dependencies?: readonly string[];
  readonly fileMtimeMs: number;
}

class Controller {
  readonly listeners = new Set<{ changed: () => void; closed: () => void }>();
  readonly outputPath: string;
  stopWatching?: () => void;
  diagnostics: string[] = [];
  private diagnosticsOffset = 0;
  handle: TypstProcessHandle | null = null;
  lastPdf: LastPdf | null = null;
  lastUsedAt = Date.now();
  tinymist: TinymistPreview | null = null;
  tinymistSource?: string;
  tinymistGeneration = -1;
  tinymistExport: Promise<void> | null = null;
  tinymistRestart?: Promise<void>;
  unavailable: string | null = null;

  constructor(
    readonly key: string,
    readonly workspaceRoot: string,
    readonly paperPath: string,
    readonly outputDirectory: string,
    private readonly config: TypstPreviewRuntimeConfig,
  ) {
    this.outputPath = join(outputDirectory, "preview.pdf");
  }

  notify = () => {
    for (const { changed } of this.listeners) changed();
  };

  private async exportPdf(tinymist: TinymistPreview, { source, sourceRevision }: TypstSourceUpdate) {
    try {
      if (this.tinymistSource !== sourceRevision) {
        await tinymist.updateSource(source);
        this.tinymistSource = sourceRevision;
      }
      const generation = tinymist.generation;
      await tinymist.exportPdf();
      this.tinymistGeneration = generation;
    } catch (error) {
      this.diagnostics = tinymist.diagnostics;
      if (!this.diagnostics.length) this.diagnostics = [previewFailure("Tinymist could not generate the PDF", error)];
    }
  }

  private async dependencies(pdfMtimeMs: number) {
    const file = join(this.outputDirectory, "dependencies.json");
    const { size, mtimeMs } = await fs.stat(file);
    // Typst may still be publishing the dependencies for this compilation.
    if (size > 256 * 1024 || mtimeMs < pdfMtimeMs) return;
    const { inputs } = JSON.parse(await fs.readFile(file, "utf8")) as { inputs: unknown };
    if (!Array.isArray(inputs)) return;
    const root = await fs.realpath(this.workspaceRoot);
    return [...new Set(inputs.filter(input => typeof input === "string")
      .map(input => workspacePath(root, resolve(root, input)))
      .filter(validRelativePath))];
  }

  async refresh(paper: AuthorizedPaper, restarting = false) {
    if (this.tinymistRestart && !restarting) return;
    const tinymist = this.tinymist;
    if (tinymist) {
      if (this.unavailable !== null) return;
      this.diagnostics = tinymist.diagnostics;
      if (this.tinymistSource !== paper.document.sourceRevision || this.tinymistGeneration !== tinymist.generation) {
        this.tinymistExport ??= this.exportPdf(tinymist, paper.document)
          .finally(() => { this.tinymistExport = null; });
      }
      await this.tinymistExport;
      if (this.tinymistGeneration !== tinymist.generation || this.diagnostics.length) return;
    } else {
      const output = this.handle?.collected.stderr?.readFrom(this.diagnosticsOffset);
      if (output?.text) {
        this.diagnostics = boundedDiagnostics(
          `${this.diagnostics.join("\n")}\n${output.text}`, this.config.maxDiagnosticsBytes,
        );
      }
      if (output) this.diagnosticsOffset = output.nextOffset;
    }
    try {
      const { size, mtimeMs } = await fs.stat(this.outputPath);
      if (size > this.config.maxPdfBytes) {
        this.unavailable = "Compiled PDF exceeds the configured preview limit.";
        return;
      }
      if (mtimeMs + 1 < paper.sourceMtimeMs || (this.lastPdf && mtimeMs <= this.lastPdf.fileMtimeMs)) return;
      const bytes = await fs.readFile(this.outputPath);
      const after = await fs.stat(this.outputPath);
      if (after.size !== size || after.mtimeMs !== mtimeMs) return;
      if (!bytes.length || bytes.length > this.config.maxPdfBytes) return;
      if (!bytes.subarray(0, PDF_HEADER.byteLength).equals(PDF_HEADER)) {
        this.diagnostics = ["Typst produced an invalid PDF preview."];
        return;
      }
      // Keep the PDF available even when the CLI does not expose dependencies.
      const dependencies = tinymist ? undefined : await this.dependencies(mtimeMs).catch(() => undefined);
      if (!tinymist && dependencies === undefined && Date.now() - mtimeMs < 200) return;
      this.lastPdf = {
        base64: bytes.toString("base64"),
        compiledAt: Math.max(0, Math.trunc(mtimeMs)),
        revision: sha256(bytes),
        size: bytes.byteLength,
        sourceRevision: paper.document.sourceRevision,
        fileMtimeMs: mtimeMs,
        dependencies,
      };
      this.diagnostics = [];
      this.unavailable = null;
    } catch {
      // A watcher may not have produced its first output yet.
    }
  }

  snapshot(document: TypstSourceUpdate): TypstDocumentPreview {
    const { lastPdf: pdf, unavailable, tinymist, diagnostics } = this;
    const current = pdf?.sourceRevision === document.sourceRevision &&
      (!tinymist || (this.tinymistGeneration === tinymist.generation && !diagnostics.length));
    let status: TypstDocumentPreview["status"] = "compiling";
    if (unavailable !== null) status = "unavailable";
    else if (current) status = "ready";
    else if (diagnostics.length) status = pdf ? "stale" : "error";
    return {
      ...document,
      status,
      diagnostics: unavailable === null ? diagnostics : [unavailable, ...diagnostics].slice(0, 100),
      pdfBase64: pdf?.base64 ?? null,
      pdfRevision: pdf?.revision ?? null,
      pdfSourceRevision: pdf?.sourceRevision ?? null,
      pdfSize: pdf?.size ?? null,
      compiledAt: pdf?.compiledAt ?? null,
    };
  }
}

const MAX_WATCH_CONTROLLERS = 16;
const IDLE_CONTROLLER_MS = 5 * 60 * 1_000;
const TYPST_PROGRESS_LINE =
  /^(?:watching |writing to |\[\d{2}:\d{2}:\d{2}\] (?:compiling|compiled successfully)\b)/u;

function sha256(bytes: Uint8Array): Revision {
  return `sha256:${hash("sha256", bytes)}`;
}

function isInside(root: string, candidate: string): boolean {
  const fromRoot = relative(root, candidate);
  return fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`);
}

function workspacePath(root: string, path: string): string {
  return relative(root, path).replaceAll(sep, "/");
}

function validRelativePath(path: string): boolean {
  return typstRelativePathSchema.safeParse(path).success;
}

function boundedDiagnostics(text: string, maxBytes: number): string[] {
  const bytes = Buffer.from(text);
  return bytes.subarray(Math.max(0, bytes.length - maxBytes))
    .toString("utf8")
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !TYPST_PROGRESS_LINE.test(line))
    .slice(-100)
    .map((line) => line.slice(0, 4_096));
}

/** Managed, workspace-authorized Typst watch controllers for live document previews. */
export class TypstPreviewRuntime {
  private readonly controllers = new Map<string, Controller>();
  private open = true;

  constructor(
    private readonly subprocess: TypstProcessRuntime,
    private readonly config: TypstPreviewRuntimeConfig,
    private readonly ErrorType: new (message: string, code: TypstErrorCode, options?: ErrorOptions) => Error = TypstError,
  ) {}

  controllerCount(): number {
    return this.controllers.size;
  }

  async preview(request: PreviewRequest): Promise<TypstDocumentPreview> {
    this.ensureOpen();
    const { workspaceRoot, relativePath, signal } = request;
    signal?.throwIfAborted();
    let paper = await this.authorize(workspaceRoot, relativePath);
    const controller = await this.controller(request, paper);
    await controller.refresh(paper);
    if (!controller.lastPdf && controller.unavailable === null) {
      const deadline = Date.now() + this.config.initialCompileTimeoutMs;
      while (Date.now() < deadline && !controller.lastPdf &&
          !controller.diagnostics.length && controller.unavailable === null) {
        signal?.throwIfAborted();
        await delay(25);
        await controller.refresh(await this.authorize(workspaceRoot, relativePath));
      }
      paper = await this.authorize(workspaceRoot, relativePath);
      await controller.refresh(paper);
    }
    return controller.snapshot(paper.document);
  }

  async watchChanges(request: PreviewRequest, changed: () => void, closed: () => void): Promise<() => void> {
    this.ensureOpen();
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    request.signal?.throwIfAborted();
    const controller = await this.controller(request, paper);
    request.signal?.throwIfAborted();
    const listener = { changed, closed };
    if (controller.stopWatching === undefined) {
      const { notify } = controller;
      // Watch the parent so atomic saves that replace the entry inode are visible.
      const entry = watch(dirname(paper.path), { persistent: false }, (_event, name) => {
        if (name === null || name === basename(paper.path)) notify();
      });
      entry.on("error", () => entry.close());
      // Without Tinymist, the existing Typst watcher owns dependency discovery.
      const output = controller.tinymist ? undefined : watch(controller.outputDirectory, { persistent: false }, notify);
      output?.on("error", () => output.close());
      const stderr = controller.tinymist ? undefined : controller.handle?.stderr;
      stderr?.on("data", notify);
      controller.stopWatching = () => { entry.close(); output?.close(); stderr?.off("data", notify); };
    }
    controller.listeners.add(listener);
    return () => {
      controller.listeners.delete(listener);
      if (!controller.listeners.size) {
        controller.stopWatching?.();
        delete controller.stopWatching;
      }
    };
  }

  private conflict(message: string): never {
    throw new this.ErrorType(message, "REVISION_CONFLICT");
  }

  private invalid(message: string): never {
    throw new this.ErrorType(message, "INVALID_REQUEST");
  }

  private checkSourceSize(size: number): void {
    if (size > this.config.maxSourceBytes) {
      this.invalid("Typst source exceeds the configured limit");
    }
  }

  async updateSource(request: PreviewRequest & UpdateTypstSourceRequest): Promise<TypstSourceUpdate> {
    this.ensureOpen();
    request.signal?.throwIfAborted();
    const sourceBytes = Buffer.from(request.source, "utf8");
    this.checkSourceSize(sourceBytes.byteLength);
    const readSource = () => this.authorize(request.workspaceRoot, request.relativePath);
    const paper = await readSource();
    if (paper.document.sourceRevision !== request.expectedSourceRevision) {
      this.conflict("Typst source changed since it was opened");
    }
    const sourceDirectory = dirname(paper.path);
    const temporaryPath = join(sourceDirectory, `.swarmx-science-${randomUUID()}.typ.tmp`);
    let temporaryCreated = false;
    try {
      const existing = await fs.lstat(paper.path);
      if (!existing.isFile() || existing.isSymbolicLink()) {
        this.conflict("Typst source is no longer a regular file");
      }
      {
        await using temporary = await fs.open(temporaryPath, "wx", existing.mode & 0o777);
        temporaryCreated = true;
        await temporary.writeFile(sourceBytes);
        await temporary.sync();
      }
      request.signal?.throwIfAborted();
      const current = await readSource();
      if (current.path !== paper.path || current.document.sourceRevision !== request.expectedSourceRevision) {
        this.conflict("Typst source changed during save");
      }
      await fs.rename(temporaryPath, paper.path);
      temporaryCreated = false;
      {
        await using directory = await fs.open(sourceDirectory, "r");
        await directory.sync();
      }
      return (await readSource()).document;
    } catch (error) {
      request.signal?.throwIfAborted();
      if (error instanceof this.ErrorType) throw error;
      throw new this.ErrorType("Typst source could not be saved", "WORKSPACE_UNAVAILABLE", {
        cause: error,
      });
    } finally {
      if (temporaryCreated) await fs.rm(temporaryPath, { force: true });
    }
  }

  private async locate(request: ResolveRequest & Pick<LocateTypstQuoteRequest, "geometry">, message = PDF_CHANGED) {
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    await controller.refresh(paper);
    const pdf = controller.lastPdf;
    if (!pdf || pdf.revision !== request.pdfRevision || controller.diagnostics.length) {
      this.conflict(message);
    }
    const { geometry } = request;
    if (!controller.tinymist) {
      // Only text selections without coordinates can search the CLI dependency list.
      if (!geometry && pdf.dependencies?.length) return { paths: pdf.dependencies, mtimeMs: pdf.fileMtimeMs };
      return;
    }
    if (!geometry) return;
    const root = await fs.realpath(request.workspaceRoot);
    if (controller.tinymist.lookupTimedOut || controller.tinymistRestart) {
      // Jumps have no request ID. Discard a timed-out channel before using it again.
      controller.tinymistRestart ??= this.restartTinymist(controller, paper)
        .finally(() => { delete controller.tinymistRestart; });
      await controller.tinymistRestart;
      request.signal?.throwIfAborted();
    }
    const tinymist = controller.tinymist;
    if (!tinymist || controller.unavailable !== null) return;
    const target = await tinymist.locate(
      request.page, request.x * geometry.width, request.y * geometry.height, request.signal,
    );
    if (!target) return;
    const path = workspacePath(root, target.path);
    if (!validRelativePath(path)) return;
    const source = await this.authorize(root, path);
    const start = tinymistOffset(source.document.source, target.start.line, target.start.character);
    if (start === undefined) return;
    request.signal?.throwIfAborted();
    await controller.refresh(paper);
    // Tinymist can publish the next outline while an export is in flight.
    if (controller.tinymistGeneration !== tinymist.generation) await controller.refresh(paper);
    const currentSource = await this.authorize(root, path);
    if (controller.tinymistGeneration !== tinymist.generation ||
        source.sourceMtimeMs > pdf.fileMtimeMs ||
        currentSource.document.sourceRevision !== source.document.sourceRevision ||
        controller.lastPdf?.revision !== pdf.revision) {
      this.conflict(PDF_CHANGED);
    }
    return { root, path, file: source.path, source: source.document.source, start };
  }

  /** Resolve rendered selections through Tinymist when available. */
  async locateQuote(request: PreviewRequest & LocateTypstQuoteRequest): Promise<TypstQuoteLocation[]> {
    const { text } = request;
    const hit = await this.locate(request, "The PDF has changed or is stale. Select the text again in the current preview.");
    if (!hit) return [];
    if (!hit.paths) {
      const end = await parsedQuoteEnd(hit.source, hit.start, text);
      return end === undefined ? [] : [quoteLocation(hit.path, hit.source, hit.start, end)];
    }
    const pattern = text.trim().split(/\s+/u).map(util.escapeRegex).join("\\s+");
    if (!pattern) return [];
    const matches: TypstQuoteLocation[] = [];
    const root = await fs.realpath(request.workspaceRoot);
    for (const path of hit.paths) {
      request.signal?.throwIfAborted();
      const { document, sourceMtimeMs } = await this.authorize(root, path);
      if (sourceMtimeMs > hit.mtimeMs) {
        this.conflict("A Typst source file changed. Select the text again after recompilation.");
      }
      for (const match of document.source.matchAll(new RegExp(pattern, "gu"))) {
        matches.push(quoteLocation(path, document.source, match.index, match.index + match[0].length));
        if (matches.length > 30) {
          this.invalid("Too many source matches. Select a longer passage.");
        }
      }
    }
    return matches;
  }

  async locateImage(request: PointRequest): Promise<string | null> {
    const hit = await this.locate(request);
    if (!hit || hit.paths) return null;
    const asset = await parsedImagePath(hit.source, hit.start);
    if (!asset || /[\\\u0000-\u001f\u007f]/u.test(asset) || /^[a-z][a-z\d+.-]*:/iu.test(asset)) return null;
    const target = asset.startsWith("/") ? resolve(hit.root, "." + asset) : resolve(dirname(hit.file), asset);
    if (!isInside(hit.root, target)) return null;
    try {
      if (!(await fs.lstat(target)).isFile()) return null;
      const canonical = await fs.realpath(target);
      if (!isInside(hit.root, canonical) || !/\.(png|svg)$/iu.test(canonical)) return null;
      request.signal?.throwIfAborted();
      return workspacePath(hit.root, canonical);
    } catch (error) {
      request.signal?.throwIfAborted();
      if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return null;
      throw error;
    }
  }

  async close(): Promise<void> {
    if (!this.open) return;
    this.open = false;
    const controllers = [...this.controllers.values()];
    this.controllers.clear();
    await Promise.all(controllers.map((controller) => this.disposeController(controller)));
  }

  private async authorize(workspaceRoot: string, relativePath: string): Promise<AuthorizedPaper> {
    if (!validRelativePath(relativePath)) {
      this.invalid("Invalid Typst paper path");
    }
    try {
      const canonicalRoot = await fs.realpath(workspaceRoot);
      const unresolved = resolve(canonicalRoot, relativePath);
      const sourceStat = await fs.lstat(unresolved);
      if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) {
        this.invalid("Typst paper must be a regular workspace file");
      }
      const canonicalPaper = await fs.realpath(unresolved);
      if (!isInside(canonicalRoot, canonicalPaper)) {
        this.invalid("Typst paper escapes the workspace");
      }
      this.checkSourceSize(sourceStat.size);
      const bytes = await fs.readFile(canonicalPaper);
      this.checkSourceSize(bytes.byteLength);
      return {
        path: canonicalPaper,
        sourceMtimeMs: sourceStat.mtimeMs,
        document: {
          relativePath,
          title: basename(relativePath),
          source: bytes.toString("utf8"),
          sourceRevision: sha256(bytes),
        },
      };
    } catch (error) {
      if (error instanceof this.ErrorType) throw error;
      throw new this.ErrorType("Typst paper is unavailable in this workspace", "INVALID_REQUEST", {
        cause: error,
      });
    }
  }

  private async controller(request: PreviewRequest, paper: AuthorizedPaper): Promise<Controller> {
    const { workspaceKey, workspaceRoot, relativePath, signal } = request;
    const key = `${workspaceKey}\0${relativePath}`;
    const existing = this.controllers.get(key);
    if (existing?.paperPath === paper.path && existing.workspaceRoot === workspaceRoot) {
      existing.lastUsedAt = Date.now();
      return existing;
    }
    if (existing) await this.disposeController(existing);
    await this.pruneControllers(key);
    if (this.controllers.size >= MAX_WATCH_CONTROLLERS) {
      this.invalid("Too many Typst previews are open. Close a preview and try again.");
    }
    const outputDirectory = await fs.mkdtemp(join(tmpdir(), "swarmx-science-typst-"));
    await fs.chmod(outputDirectory, 0o700);
    const packages = join(outputDirectory, "packages");
    const cache = join(outputDirectory, "package-cache");
    await fs.mkdir(packages, { mode: 0o700 });
    await fs.mkdir(cache, { mode: 0o700 });
    const controller = new Controller(key, workspaceRoot, paper.path, outputDirectory, this.config);
    this.controllers.set(key, controller);
    let stage = "Could not locate Tinymist or Typst";
    try {
      const find = (name: string) => this.subprocess.resolveExecutable(name, {}, signal).catch(() => undefined);
      let tinymist = await find(this.config.tinymistCommand || "tinymist");
      if (tinymist === undefined && !this.config.tinymistCommand && process.platform === "darwin") {
        tinymist = await find(process.arch === "arm64" ? "/opt/homebrew/bin/tinymist" : "/usr/local/bin/tinymist");
      }
      signal?.throwIfAborted();
      if (tinymist !== undefined) {
        stage = "Could not start the Tinymist preview";
        await this.startTinymist(controller, paper, tinymist);
        return controller;
      }
      const executable = await this.subprocess.resolveExecutable(this.config.command, {}, signal);
      signal?.throwIfAborted();
      stage = "Could not launch the Typst watcher";
      controller.handle = await this.spawn(workspaceRoot, executable, "watch",
        "--root", workspaceRoot,
        "--deps", join(outputDirectory, "dependencies.json"),
        "--deps-format", "json",
        "--diagnostic-format", "short",
        "--package-path", packages,
        "--package-cache-path", cache,
        paper.path, controller.outputPath,
      );
      this.watchExit(controller, controller.handle, "Typst watcher stopped");
    } catch (error) {
      if (signal?.aborted) {
        await this.disposeController(controller);
        signal.throwIfAborted();
      }
      controller.unavailable = error instanceof this.ErrorType ? error.message : previewFailure(stage, error);
    }
    return controller;
  }

  private spawn(cwd: string, command: string, mode: "watch" | "lsp", ...args: string[]) {
    return this.subprocess.spawn({
      argv: [command, mode, ...args],
      cwd,
      env: WATCH_ENVIRONMENT,
      graceMs: this.config.graceMs,
      stdio: {
        stdin: mode === "lsp" ? "pipe" : "ignore",
        stdout: mode === "lsp" ? "pipe" : { maxBytes: 4_096 },
        stderr: { maxBytes: this.config.maxDiagnosticsBytes },
      },
    });
  }

  private async startTinymist(controller: Controller, paper: AuthorizedPaper, command: string): Promise<void> {
    const root = await fs.realpath(controller.workspaceRoot);
    const handle = await this.spawn(root, command, "lsp").catch((error: unknown) => {
      throw new this.ErrorType(previewFailure("Could not launch Tinymist", error), "WORKSPACE_UNAVAILABLE");
    });
    if (!this.open || this.controllers.get(controller.key) !== controller) {
      handle.terminate();
      await handle.waitForExit();
      throw new Error("The preview was closed.");
    }
    controller.handle = handle;
    controller.tinymist = await TinymistPreview.start(
      handle, root, paper.path, join(await fs.realpath(controller.outputDirectory), "preview"),
      paper.document.source, controller.notify, command,
    );
    controller.tinymistSource = paper.document.sourceRevision;
    controller.tinymistGeneration = -1;
    this.watchExit(controller, handle, "Tinymist stopped");
  }

  private watchExit(controller: Controller, handle: TypstProcessHandle, stage: string) {
    const stopped = (message: string) => {
      if (this.controllers.get(controller.key) !== controller || !this.open || controller.handle !== handle) return;
      controller.unavailable = message;
      controller.notify();
    };
    void handle.done.then(
      ({ exitCode, signal }) => stopped(`${stage} (exit ${String(exitCode ?? signal ?? "unknown")}).`),
      error => stopped(previewFailure(stage, error)),
    );
  }

  private async restartTinymist(controller: Controller, paper: AuthorizedPaper): Promise<void> {
    const previous = controller.tinymist;
    if (!previous) return;
    await controller.tinymistExport;
    controller.handle = null;
    previous.close();
    await previous.handle.waitForExit();
    try {
      this.ensureOpen();
      if (this.controllers.get(controller.key) !== controller) return;
      await this.startTinymist(controller, paper, previous.commandPath);
      await controller.refresh(paper, true);
    } catch (error) {
      controller.unavailable = previewFailure("Could not reconnect the Tinymist preview", error);
    }
    controller.notify();
  }

  private async disposeController(controller: Controller): Promise<void> {
    if (this.controllers.get(controller.key) === controller)
      this.controllers.delete(controller.key);
    controller.stopWatching?.();
    for (const { closed } of controller.listeners) closed();
    controller.listeners.clear();
    if (controller.tinymist !== null) controller.tinymist.close();
    else controller.handle?.terminate();
    await controller.handle?.waitForExit();
    await fs.rm(controller.outputDirectory, { recursive: true, force: true });
  }

  private async pruneControllers(preserveKey: string): Promise<void> {
    const now = Date.now();
    const candidates = [...this.controllers.values()]
      .filter((controller) => controller.key !== preserveKey && controller.listeners.size === 0)
      .sort((left, right) => left.lastUsedAt - right.lastUsedAt);
    for (const controller of candidates) {
      if (
        controller.lastUsedAt > now - IDLE_CONTROLLER_MS &&
        this.controllers.size < MAX_WATCH_CONTROLLERS
      ) {
        break;
      }
      await this.disposeController(controller);
    }
  }

  private ensureOpen(): void {
    if (!this.open) throw new this.ErrorType("Typst preview runtime is closed", "SCIENCE_CLOSED");
  }
}
