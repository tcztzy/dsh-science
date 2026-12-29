import { hash } from "node:crypto";
import { replaceFile, workspaceRelative } from "./workspace.js";
import { watch } from "node:fs";
import { locks } from "node:worker_threads";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { util } from "zod/v4/core";
import {
  typstRelativePathSchema,
  type LocateTypstQuoteRequest,
  type LocateTypstImageRequest,
  type TypstDocumentPreview,
  type TypstSourceUpdate,
  type UpdateTypstSourceRequest,
} from "./contracts.js";
import { TypstError, type TypstErrorCode } from "./errors.js";
import { TinymistPreview, tinymistOffset } from "./tinymist-preview.js";
import { parsedImagePath, parsedQuoteEnd } from "./typst-quote.js";
import type { PreviewProcess, PreviewHost } from "./subprocess.js";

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

type PointRequest = PreviewRequest & LocateTypstImageRequest;

interface AuthorizedPaper {
  readonly root: string;
  readonly path: string;
  readonly sourceMtimeMs: number;
  readonly document: TypstSourceUpdate;
}

export type TypstQuoteLocation = Readonly<ReturnType<typeof quoteLocation>>;

function quoteLocation(path: string, source: string, start: number, end: number) {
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

const revision = (bytes: Buffer) => "sha256:" + hash("sha256", bytes);

function pdfFields(bytes?: Buffer, sourceRevision: string | null = null, time?: number) {
  return {
    pdfBase64: bytes?.toString("base64") ?? null,
    pdfRevision: bytes ? revision(bytes) : null,
    pdfSourceRevision: sourceRevision,
    pdfSize: bytes?.length ?? null,
    compiledAt: time === undefined ? null : Math.max(0, Math.trunc(time)),
  };
}

class Controller {
  readonly listeners = new Set<{ changed: () => void; closed: () => void }>();
  readonly outputPath: string;
  stopWatching?: () => void;
  diagnostics: string[] = [];
  private pendingDiagnostics = Buffer.alloc(0);
  handle: PreviewProcess | null = null;
  lastPdf?: { preview: ReturnType<typeof pdfFields>; mtimeMs: number; inputs?: string[] };
  lastUsedAt = Date.now();
  tinymist: TinymistPreview | null = null;
  readonly exportLock = crypto.randomUUID();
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

  collectDiagnostics = (bytes: Buffer) => {
    this.pendingDiagnostics = Buffer.concat([this.pendingDiagnostics, bytes]).subarray(-this.config.maxDiagnosticsBytes);
    this.notify();
  };

  private async dependencies(root: string, pdfMtimeMs: number) {
    const file = join(this.outputDirectory, "dependencies.json");
    const { size, mtimeMs } = await fs.stat(file);
    // Typst may still be publishing the dependencies for this compilation.
    if (size > 256 * 1024 || mtimeMs < pdfMtimeMs) return;
    const { inputs } = JSON.parse(await fs.readFile(file, "utf8")) as { inputs: unknown };
    if (!Array.isArray(inputs)) return;
    return [...new Set(inputs.filter(input => typeof input === "string")
      .map(input => workspaceRelative(root, resolve(root, input)))
      .filter(validRelativePath))];
  }

  refresh(paper: AuthorizedPaper) {
    // Serialize document updates, export and publication of the corresponding revision.
    return locks.request(this.exportLock, async () => {
      await this.compile(paper);
      return this.snapshot(paper.document);
    });
  }

  private publishPdf(paper: AuthorizedPaper, bytes: Buffer, mtimeMs: number, inputs?: string[]) {
    if (!bytes.subarray(0, PDF_HEADER.byteLength).equals(PDF_HEADER)) {
      this.diagnostics = ["Typst produced an invalid PDF preview."];
      return false;
    }
    this.lastPdf = { preview: pdfFields(bytes, paper.document.sourceRevision, mtimeMs), mtimeMs, inputs };
    this.diagnostics = [];
    this.unavailable = null;
    return true;
  }

  async compile(paper: AuthorizedPaper) {
    const tinymist = this.tinymist;
    if (tinymist) {
      if (this.unavailable !== null) return;
      try {
        // No output file. Bound the source freshness check by the start of this export.
        const started = performance.timeOrigin + performance.now();
        const pdf = await tinymist.exportPdf(paper.document);
        this.diagnostics = tinymist.diagnostics;
        if (!pdf || this.diagnostics.length) return;
        if (Buffer.byteLength(pdf.data, "base64") > this.config.maxPdfBytes) {
          this.unavailable = "Compiled PDF exceeds the configured preview limit.";
          return;
        }
        if (this.publishPdf(paper, Buffer.from(pdf.data, "base64"), started)) pdf.accept();
      } catch (error) {
        this.diagnostics = tinymist.diagnostics;
        if (!this.diagnostics.length) this.diagnostics = [previewFailure("Tinymist could not generate the PDF", error)];
      }
      return;
    }
    if (this.pendingDiagnostics.length) {
      this.diagnostics = boundedDiagnostics(
        this.diagnostics.join("\n") + "\n" + this.pendingDiagnostics.toString("utf8"), this.config.maxDiagnosticsBytes,
      );
      this.pendingDiagnostics = Buffer.alloc(0);
    }
    try {
      const { size, mtimeMs } = await fs.stat(this.outputPath);
      if (size > this.config.maxPdfBytes) {
        this.unavailable = "Compiled PDF exceeds the configured preview limit.";
        return;
      }
      if (mtimeMs + 1 < paper.sourceMtimeMs || (this.lastPdf && mtimeMs <= this.lastPdf.mtimeMs)) return;
      const bytes = await fs.readFile(this.outputPath);
      const after = await fs.stat(this.outputPath);
      if (after.size !== size || after.mtimeMs !== mtimeMs) return;
      if (!bytes.length || bytes.length > this.config.maxPdfBytes) return;
      // Keep the PDF available even when the CLI does not expose dependencies.
      const dependencies = await this.dependencies(paper.root, mtimeMs).catch(() => undefined);
      if (dependencies === undefined && Date.now() - mtimeMs < 200) return;
      this.publishPdf(paper, bytes, mtimeMs, dependencies);
    } catch {
      // A watcher may not have produced its first output yet.
    }
  }

  private snapshot(document: TypstSourceUpdate): TypstDocumentPreview {
    const { unavailable, tinymist, diagnostics } = this;
    const pdf = this.lastPdf?.preview ?? pdfFields();
    const current = pdf.pdfSourceRevision === document.sourceRevision &&
      (!tinymist || (!tinymist.stale && !diagnostics.length));
    let status: TypstDocumentPreview["status"] = "compiling";
    if (unavailable !== null) status = "unavailable";
    else if (current) status = "ready";
    else if (diagnostics.length) status = pdf.pdfRevision ? "stale" : "error";
    return {
      ...document,
      status,
      diagnostics: unavailable === null ? diagnostics : [unavailable, ...diagnostics].slice(0, 100),
      ...pdf,
    };
  }
}

const MAX_WATCH_CONTROLLERS = 16;
const IDLE_CONTROLLER_MS = 5 * 60 * 1_000;
const TYPST_PROGRESS_LINE =
  /^(?:watching |writing to |\[\d{2}:\d{2}:\d{2}\] (?:compiling|compiled successfully)\b)/u;

function validRelativePath(path: string | undefined): path is string {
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
    private readonly subprocess: PreviewHost,
    private readonly config: TypstPreviewRuntimeConfig,
    private readonly ErrorType: new (message: string, code: TypstErrorCode, options?: ErrorOptions) => Error = TypstError,
  ) {}

  controllerCount(): number {
    return this.controllers.size;
  }

  async preview(request: PreviewRequest): Promise<TypstDocumentPreview> {
    this.ensureOpen();
    const { workspaceRoot, relativePath, signal } = request;
    const read = () => this.authorize(workspaceRoot, relativePath);
    signal?.throwIfAborted();
    const paper = await read();
    const controller = await this.controller(request, paper);
    const preview = await controller.refresh(paper);
    if (preview.pdfRevision || preview.status === "unavailable") return preview;
    const deadline = Date.now() + this.config.initialCompileTimeoutMs;
    while (Date.now() < deadline && !controller.lastPdf &&
        !controller.diagnostics.length && controller.unavailable === null) {
      signal?.throwIfAborted();
      await delay(25);
      await controller.refresh(await read());
    }
    return controller.refresh(await read());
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
      controller.stopWatching = () => { entry.close(); output?.close(); };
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
    try {
      const existing = await fs.lstat(paper.path);
      if (!existing.isFile()) {
        this.conflict("Typst source is no longer a regular file");
      }
      await replaceFile(paper.path, sourceBytes, existing.mode & 0o777, async () => {
        request.signal?.throwIfAborted();
        const current = await readSource();
        if (current.path !== paper.path || current.document.sourceRevision !== request.expectedSourceRevision) {
          this.conflict("Typst source changed during save");
        }
      });
      await using directory = await fs.open(dirname(paper.path), "r");
      await directory.sync();
      return (await readSource()).document;
    } catch (error) {
      request.signal?.throwIfAborted();
      if (error instanceof this.ErrorType) throw error;
      throw new this.ErrorType("Typst source could not be saved", "WORKSPACE_UNAVAILABLE", {
        cause: error,
      });
    }
  }

  private async locate(request: PointRequest | (PreviewRequest & LocateTypstQuoteRequest), message = PDF_CHANGED) {
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    const preview = await controller.refresh(paper);
    const pdf = controller.lastPdf;
    if (!pdf || preview.status !== "ready" || preview.pdfRevision !== request.pdfRevision || controller.diagnostics.length) {
      this.conflict(message);
    }
    const { geometry, signal } = request;
    const { root } = paper;
    if (!controller.tinymist) {
      // Only text selections without coordinates can search the CLI dependency list.
      if (!geometry && pdf.inputs?.length) return { root, paths: pdf.inputs, mtimeMs: pdf.mtimeMs };
      return;
    }
    if (!geometry) return;
    if (controller.tinymist.lookupTimedOut) {
      // Jumps have no request ID. Discard a timed-out channel before using it again.
      await locks.request(controller.exportLock, () => this.restartTinymist(controller, paper));
      signal?.throwIfAborted();
    }
    const tinymist = controller.tinymist;
    if (!tinymist || controller.unavailable !== null) return;
    const target = await tinymist.locate(
      request.page, request.x * geometry.width, request.y * geometry.height, signal,
    );
    if (!target) return;
    const path = workspaceRelative(root, target.path);
    if (!validRelativePath(path)) return;
    const source = await this.authorize(root, path);
    const start = tinymistOffset(source.document.source, target.start.line, target.start.character);
    if (start === undefined) return;
    signal?.throwIfAborted();
    const currentPaper = await this.authorize(request.workspaceRoot, request.relativePath);
    if (currentPaper.document.sourceRevision !== paper.document.sourceRevision) this.conflict(PDF_CHANGED);
    await controller.refresh(currentPaper);
    // Tinymist can publish the next outline while an export is in flight.
    if (tinymist.stale) await controller.refresh(currentPaper);
    const currentSource = await this.authorize(root, path);
    if (controller.tinymist !== tinymist || tinymist.stale || controller.diagnostics.length ||
        source.sourceMtimeMs > pdf.mtimeMs ||
        currentSource.document.sourceRevision !== source.document.sourceRevision ||
        controller.lastPdf?.preview.pdfRevision !== request.pdfRevision) {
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
    for (const path of hit.paths) {
      request.signal?.throwIfAborted();
      const { document, sourceMtimeMs } = await this.authorize(hit.root, path);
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
    if (!workspaceRelative(hit.root, target)) return null;
    try {
      if (!(await fs.lstat(target)).isFile()) return null;
      const path = workspaceRelative(hit.root, await fs.realpath(target));
      if (!path || !/\.(png|svg)$/iu.test(path)) return null;
      request.signal?.throwIfAborted();
      return path;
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
      if (!sourceStat.isFile()) {
        this.invalid("Typst paper must be a regular workspace file");
      }
      const canonicalPaper = await fs.realpath(unresolved);
      if (!workspaceRelative(canonicalRoot, canonicalPaper)) {
        this.invalid("Typst paper escapes the workspace");
      }
      this.checkSourceSize(sourceStat.size);
      const bytes = await fs.readFile(canonicalPaper);
      this.checkSourceSize(bytes.byteLength);
      return {
        root: canonicalRoot,
        path: canonicalPaper,
        sourceMtimeMs: sourceStat.mtimeMs,
        document: {
          relativePath,
          title: basename(relativePath),
          source: bytes.toString("utf8"),
          sourceRevision: revision(bytes),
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
      // Map iteration visits the least recently used preview first.
      this.controllers.delete(key);
      this.controllers.set(key, existing);
      existing.lastUsedAt = Date.now();
      return existing;
    }
    if (existing) await this.disposeController(existing);
    const cutoff = Date.now() - IDLE_CONTROLLER_MS;
    for (const entry of this.controllers.values()) {
      if (entry.key === key || entry.listeners.size) continue;
      if (entry.lastUsedAt > cutoff && this.controllers.size < MAX_WATCH_CONTROLLERS) break;
      await this.disposeController(entry);
    }
    if (this.controllers.size >= MAX_WATCH_CONTROLLERS) {
      this.invalid("Too many Typst previews are open. Close a preview and try again.");
    }
    const outputDirectory = await fs.mkdtemp(join(tmpdir(), "typst-"));
    await fs.chmod(outputDirectory, 0o700);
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
      stage = "Could not launch the Typst watcher";
      const packages = join(outputDirectory, "packages");
      const cache = join(outputDirectory, "package-cache");
      for (const path of [packages, cache]) await fs.mkdir(path, { mode: 0o700 });
      signal?.throwIfAborted();
      if (this.controllers.get(key) !== controller) return controller;
      controller.handle = await this.spawn(workspaceRoot, executable, "watch",
        "--root", workspaceRoot,
        "--deps", join(outputDirectory, "dependencies.json"),
        "--deps-format", "json",
        "--diagnostic-format", "short",
        "--package-path", packages,
        "--package-cache-path", cache,
        paper.path, controller.outputPath,
      );
      controller.handle.stderr?.on("data", controller.collectDiagnostics);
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

  private async spawn(cwd: string, command: string, mode: "watch" | "lsp", ...args: string[]) {
    return this.subprocess.spawn({
      argv: [command, mode, ...args],
      cwd,
      env: WATCH_ENVIRONMENT,
      graceMs: this.config.graceMs,
      stdio: {
        stdin: mode === "lsp" ? "pipe" : "ignore",
        stdout: mode === "lsp" ? "pipe" : { maxBytes: 4_096 },
        stderr: mode === "lsp" ? { maxBytes: this.config.maxDiagnosticsBytes } : "pipe",
      },
    });
  }

  private async startTinymist(controller: Controller, paper: AuthorizedPaper, command: string): Promise<void> {
    const { root } = paper;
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
      paper.document, controller.notify, command,
    );
    this.watchExit(controller, handle, "Tinymist stopped");
  }

  private watchExit(controller: Controller, handle: PreviewProcess, stage: string) {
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
    if (!previous?.lookupTimedOut) return;
    controller.handle = null;
    previous.close();
    await previous.handle.waitForExit();
    try {
      this.ensureOpen();
      if (this.controllers.get(controller.key) !== controller) return;
      await this.startTinymist(controller, paper, previous.commandPath);
      await controller.compile(paper);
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

  private ensureOpen(): void {
    if (!this.open) throw new this.ErrorType("Typst preview runtime is closed", "SCIENCE_CLOSED");
  }
}
