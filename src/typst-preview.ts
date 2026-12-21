import { watch } from "node:fs";
import { util } from "zod/v4/core";
import { hash, randomUUID } from "node:crypto";
import {
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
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
  const context = lines.slice(Math.max(0, from.line - 2), Math.min(lines.length, to.line + 1)).join("\n").slice(0, 280);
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
  diagnosticsOffset = 0;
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
  ) {
    this.outputPath = join(outputDirectory, "preview.pdf");
  }

  notify = () => {
    for (const { changed } of this.listeners) changed();
  };
}

const MAX_WATCH_CONTROLLERS = 16;
const IDLE_CONTROLLER_MS = 5 * 60 * 1_000;
const TYPST_PROGRESS_LINE =
  /^(?:watching |writing to |\[\d{2}:\d{2}:\d{2}\] compiling\b|\[\d{2}:\d{2}:\d{2}\] compiled successfully\b)/u;

function sha256(bytes: Uint8Array): Revision {
  return `sha256:${hash("sha256", bytes)}`;
}

function isInside(root: string, candidate: string): boolean {
  const fromRoot = relative(root, candidate);
  return fromRoot === "" || (!fromRoot.startsWith(`..${sep}`) && fromRoot !== "..");
}

function validRelativePath(path: string): boolean {
  return typstRelativePathSchema.safeParse(path).success;
}

function boundedDiagnostics(text: string, maxBytes: number): string[] {
  const bytes = Buffer.from(text);
  const bounded = bytes.byteLength > maxBytes ? bytes.subarray(bytes.byteLength - maxBytes) : bytes;
  return bounded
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
    await this.refresh(controller, paper);
    if (!controller.lastPdf && controller.unavailable === null) {
      const deadline = Date.now() + this.config.initialCompileTimeoutMs;
      while (Date.now() < deadline && !controller.lastPdf &&
          !controller.diagnostics.length && controller.unavailable === null) {
        signal?.throwIfAborted();
        await delay(25);
        await this.refresh(controller, await this.authorize(workspaceRoot, relativePath));
      }
      paper = await this.authorize(workspaceRoot, relativePath);
      await this.refresh(controller, paper);
    }
    return this.snapshot(controller, paper.document);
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

  private checkSourceSize(size: number): void {
    if (size > this.config.maxSourceBytes) {
      throw new this.ErrorType("Typst source exceeds the configured limit", "INVALID_REQUEST");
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
      throw new this.ErrorType("Typst source changed since it was opened", "REVISION_CONFLICT");
    }
    const sourceDirectory = dirname(paper.path);
    const temporaryPath = join(sourceDirectory, `.swarmx-science-${randomUUID()}.typ.tmp`);
    let temporaryCreated = false;
    try {
      const existing = await lstat(paper.path);
      if (!existing.isFile() || existing.isSymbolicLink()) {
        throw new this.ErrorType("Typst source is no longer a regular file", "REVISION_CONFLICT");
      }
      {
        await using temporary = await open(temporaryPath, "wx", existing.mode & 0o777);
        temporaryCreated = true;
        await temporary.writeFile(sourceBytes);
        await temporary.sync();
      }
      request.signal?.throwIfAborted();
      const current = await readSource();
      if (current.path !== paper.path || current.document.sourceRevision !== request.expectedSourceRevision) {
        throw new this.ErrorType("Typst source changed during save", "REVISION_CONFLICT");
      }
      await rename(temporaryPath, paper.path);
      temporaryCreated = false;
      {
        await using directory = await open(sourceDirectory, "r");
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
      if (temporaryCreated) await rm(temporaryPath, { force: true });
    }
  }

  private async currentPdf(request: ResolveRequest, conflict: string) {
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    await this.refresh(controller, paper);
    const pdf = controller.lastPdf;
    if (!pdf || pdf.revision !== request.pdfRevision || controller.diagnostics.length) {
      throw new this.ErrorType(conflict, "REVISION_CONFLICT");
    }
    return { controller, paper, pdf };
  }

  /** Resolve rendered selections through Tinymist when available. */
  async locateQuote(request: PreviewRequest & LocateTypstQuoteRequest): Promise<TypstQuoteLocation[]> {
    const { text, geometry } = request;
    const { controller, paper, pdf } = await this.currentPdf(
      request, "The PDF has changed or is stale. Select the text again in the current preview.",
    );
    if (controller.tinymist) {
      if (!geometry) return [];
      const hit = await this.renderedSourcePoint({ ...request, geometry }, controller, paper, pdf);
      if (!hit) return [];
      const end = await parsedQuoteEnd(hit.source, hit.start, text);
      if (end === undefined) return [];
      return [quoteLocation(hit.path, hit.source, hit.start, end)];
    }
    if (geometry || !pdf.dependencies?.length) return [];
    const pattern = text.trim().split(/\s+/u).map(util.escapeRegex).join("\\s+");
    if (!pattern) return [];
    const matches: TypstQuoteLocation[] = [];
    const root = await realpath(request.workspaceRoot);
    for (const path of pdf.dependencies) {
      request.signal?.throwIfAborted();
      const { document, sourceMtimeMs } = await this.authorize(root, path);
      if (sourceMtimeMs > pdf.fileMtimeMs) {
        throw new this.ErrorType("A Typst source file changed. Select the text again after recompilation.", "REVISION_CONFLICT");
      }
      for (const match of document.source.matchAll(new RegExp(pattern, "gu"))) {
        matches.push(quoteLocation(path, document.source, match.index, match.index + match[0].length));
        if (matches.length > 30) {
          throw new this.ErrorType("Too many source matches. Select a longer passage.", "INVALID_REQUEST");
        }
      }
    }
    return matches;
  }

  async locateImage(request: PointRequest): Promise<string | null> {
    const { controller, paper, pdf } = await this.currentPdf(request, "The PDF changed. Try again in the current preview.");
    const hit = await this.renderedSourcePoint(request, controller, paper, pdf);
    if (!hit) return null;
    const asset = await parsedImagePath(hit.source, hit.start);
    if (!asset || /[\\\u0000-\u001f\u007f]/u.test(asset) || /^[a-z][a-z\d+.-]*:/iu.test(asset)) return null;
    const target = asset.startsWith("/") ? resolve(hit.root, "." + asset) : resolve(dirname(hit.file), asset);
    if (!isInside(hit.root, target)) return null;
    try {
      if (!(await lstat(target)).isFile()) return null;
      const canonical = await realpath(target);
      if (!isInside(hit.root, canonical) || !/\.(png|svg)$/iu.test(canonical)) return null;
      request.signal?.throwIfAborted();
      return relative(hit.root, canonical).split(sep).join("/");
    } catch (error) {
      request.signal?.throwIfAborted();
      if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return null;
      throw error;
    }
  }

  private async renderedSourcePoint(
    request: PointRequest, controller: Controller, paper: AuthorizedPaper, pdf: LastPdf,
  ) {
    if (!controller.tinymist) return;
    const root = await realpath(request.workspaceRoot);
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
      request.page, request.x * request.geometry.width, request.y * request.geometry.height, request.signal,
    );
    if (!target) return;
    const path = relative(root, target.path).split(sep).join("/");
    if (!validRelativePath(path)) return;
    const source = await this.authorize(root, path);
    const start = tinymistOffset(source.document.source, target.start.line, target.start.character);
    if (start === undefined) return;
    request.signal?.throwIfAborted();
    await this.refresh(controller, paper);
    // Tinymist can publish the next outline while an export is in flight.
    if (controller.tinymistGeneration !== tinymist.generation) await this.refresh(controller, paper);
    const currentSource = await this.authorize(root, path);
    if (controller.tinymistGeneration !== tinymist.generation ||
        source.sourceMtimeMs > pdf.fileMtimeMs ||
        currentSource.document.sourceRevision !== source.document.sourceRevision ||
        controller.lastPdf?.revision !== pdf.revision) {
      throw new this.ErrorType("The PDF changed. Try again in the current preview.", "REVISION_CONFLICT");
    }
    return { root, path, file: source.path, source: source.document.source, start };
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
      throw new this.ErrorType("Invalid Typst paper path", "INVALID_REQUEST");
    }
    try {
      const canonicalRoot = await realpath(workspaceRoot);
      const unresolved = resolve(canonicalRoot, relativePath);
      const sourceStat = await lstat(unresolved);
      if (!sourceStat.isFile() || sourceStat.isSymbolicLink()) {
        throw new this.ErrorType("Typst paper must be a regular workspace file", "INVALID_REQUEST");
      }
      const canonicalPaper = await realpath(unresolved);
      if (!isInside(canonicalRoot, canonicalPaper)) {
        throw new this.ErrorType("Typst paper escapes the workspace", "INVALID_REQUEST");
      }
      this.checkSourceSize(sourceStat.size);
      const bytes = await readFile(canonicalPaper);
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
      throw new this.ErrorType("Too many Typst previews are open. Close a preview and try again.", "INVALID_REQUEST");
    }
    const outputDirectory = await mkdtemp(join(tmpdir(), "swarmx-science-typst-"));
    await chmod(outputDirectory, 0o700);
    const packages = join(outputDirectory, "packages");
    const cache = join(outputDirectory, "package-cache");
    await mkdir(packages, { mode: 0o700 });
    await mkdir(cache, { mode: 0o700 });
    const controller = new Controller(key, workspaceRoot, paper.path, outputDirectory);
    this.controllers.set(key, controller);
    let stage = "Could not locate Tinymist or Typst";
    try {
      const candidates = [this.config.tinymistCommand || "tinymist"];
      if (!this.config.tinymistCommand && process.platform === "darwin") {
        candidates.push(process.arch === "arm64" ? "/opt/homebrew/bin/tinymist" : "/usr/local/bin/tinymist");
      }
      let tinymist: string | undefined;
      for (const command of candidates) {
        tinymist = await this.subprocess.resolveExecutable(command, {}, signal).catch(() => undefined);
        if (tinymist !== undefined) break;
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
      controller.handle = await this.subprocess.spawn({
        argv: [
          executable, "watch",
          "--root", workspaceRoot,
          "--deps", join(outputDirectory, "dependencies.json"),
          "--deps-format", "json",
          "--diagnostic-format", "short",
          "--package-path", packages,
          "--package-cache-path", cache,
          paper.path, controller.outputPath,
        ],
        cwd: workspaceRoot,
        stdio: {
          stdin: "ignore",
          stdout: { maxBytes: 4_096 },
          stderr: { maxBytes: this.config.maxDiagnosticsBytes },
        },
        graceMs: this.config.graceMs,
        env: WATCH_ENVIRONMENT,
      });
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

  private async startTinymist(controller: Controller, paper: AuthorizedPaper, command: string): Promise<void> {
    const root = await realpath(controller.workspaceRoot);
    const handle = await this.subprocess.spawn({
      argv: [command, "lsp"], cwd: root,
      stdio: { stdin: "pipe", stdout: "pipe", stderr: { maxBytes: this.config.maxDiagnosticsBytes } },
      graceMs: this.config.graceMs, env: WATCH_ENVIRONMENT,
    }).catch((error: unknown) => {
      throw new this.ErrorType(previewFailure("Could not launch Tinymist", error), "WORKSPACE_UNAVAILABLE");
    });
    if (!this.open || this.controllers.get(controller.key) !== controller) {
      handle.terminate();
      await handle.waitForExit();
      throw new Error("The preview was closed.");
    }
    controller.handle = handle;
    controller.tinymist = await TinymistPreview.start(
      handle, root, paper.path, join(await realpath(controller.outputDirectory), "preview"),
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
      await this.refresh(controller, paper, true);
    } catch (error) {
      controller.unavailable = previewFailure("Could not reconnect the Tinymist preview", error);
    }
    controller.notify();
  }

  private async refresh(controller: Controller, paper: AuthorizedPaper, restarting = false): Promise<void> {
    if (controller.tinymistRestart && !restarting) return;
    const tinymist = controller.tinymist;
    if (tinymist) {
      if (controller.unavailable !== null) return;
      controller.diagnostics = tinymist.diagnostics;
      const { source, sourceRevision } = paper.document;
      const changed = controller.tinymistSource !== sourceRevision;
      if (!controller.tinymistExport && (changed || controller.tinymistGeneration !== tinymist.generation)) {
        controller.tinymistExport = (async () => {
          if (changed) {
            await tinymist.updateSource(source);
            controller.tinymistSource = sourceRevision;
          }
          const generation = tinymist.generation;
          await tinymist.exportPdf();
          controller.tinymistGeneration = generation;
        })().catch((error) => {
          const diagnostics = tinymist.diagnostics;
          controller.diagnostics = diagnostics.length
            ? diagnostics
            : [previewFailure("Tinymist could not generate the PDF", error)];
        })
          .finally(() => { controller.tinymistExport = null; });
      }
      await controller.tinymistExport;
      if (controller.tinymistGeneration !== tinymist.generation || controller.diagnostics.length) return;
    }
    const diagnostics = tinymist ? undefined : controller.handle?.collected.stderr?.readFrom(controller.diagnosticsOffset);
    if (diagnostics !== undefined) {
      controller.diagnosticsOffset = diagnostics.nextOffset;
      if (diagnostics.text.length > 0) {
        controller.diagnostics = boundedDiagnostics(
          `${controller.diagnostics.join("\n")}\n${diagnostics.text}`,
          this.config.maxDiagnosticsBytes,
        );
      }
    }
    try {
      const outputStat = await stat(controller.outputPath);
      if (outputStat.size > this.config.maxPdfBytes) {
        controller.unavailable = "Compiled PDF exceeds the configured preview limit.";
        return;
      }
      if (controller.lastPdf && outputStat.mtimeMs <= controller.lastPdf.fileMtimeMs) return;
      const bytes = await readFile(controller.outputPath);
      const verifiedStat = await stat(controller.outputPath);
      if (
        verifiedStat.size !== outputStat.size ||
        verifiedStat.mtimeMs !== outputStat.mtimeMs ||
        outputStat.mtimeMs + 1 < paper.sourceMtimeMs
      ) {
        return;
      }
      if (bytes.byteLength === 0 || bytes.byteLength > this.config.maxPdfBytes) return;
      if (!bytes.subarray(0, PDF_HEADER.byteLength).equals(PDF_HEADER)) {
        controller.diagnostics = ["Typst produced an invalid PDF preview."];
        return;
      }
      // Typst writes dependencies for the same compilation. Do not pair an older
      // dependency list with a newer PDF while the watcher is still publishing.
      let dependencies: string[] | undefined;
      try {
        const depsPath = join(controller.outputDirectory, "dependencies.json");
        const depsStat = await stat(depsPath);
        if (depsStat.size <= 256 * 1024 && depsStat.mtimeMs >= outputStat.mtimeMs) {
          const { inputs } = JSON.parse(await readFile(depsPath, "utf8")) as { inputs: unknown };
          if (Array.isArray(inputs)) {
            const canonicalRoot = await realpath(controller.workspaceRoot);
            dependencies = [...new Set(inputs.filter((input): input is string => typeof input === "string")
              .map(input => relative(canonicalRoot, resolve(canonicalRoot, input)).split(sep).join("/"))
              .filter(validRelativePath))];
          }
        }
      } catch {
        // PDF stays available even when the CLI does not expose source dependencies.
      }
      if (!tinymist && dependencies === undefined && Date.now() - outputStat.mtimeMs < 200) return;
      controller.lastPdf = {
        base64: bytes.toString("base64"),
        compiledAt: Math.max(0, Math.trunc(outputStat.mtimeMs)),
        revision: sha256(bytes),
        size: bytes.byteLength,
        sourceRevision: paper.document.sourceRevision,
        fileMtimeMs: outputStat.mtimeMs,
        dependencies,
      };
      controller.diagnostics = [];
      controller.unavailable = null;
    } catch {
      // A watcher may not have produced its first output yet.
    }
  }

  private snapshot(controller: Controller, document: TypstSourceUpdate): TypstDocumentPreview {
    const { lastPdf: pdf, unavailable, tinymist, diagnostics } = controller;
    const current = pdf?.sourceRevision === document.sourceRevision &&
      (!tinymist || (controller.tinymistGeneration === tinymist.generation && !diagnostics.length));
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

  private async disposeController(controller: Controller): Promise<void> {
    if (this.controllers.get(controller.key) === controller)
      this.controllers.delete(controller.key);
    controller.stopWatching?.();
    for (const { closed } of controller.listeners) closed();
    controller.listeners.clear();
    if (controller.tinymist !== null) controller.tinymist.close();
    else controller.handle?.terminate();
    await controller.handle?.waitForExit();
    await rm(controller.outputDirectory, { recursive: true, force: true });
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
