import { watch } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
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
import type {
  ResolveTypstSourceAtPointRequest,
  TypstDocumentPreview,
  TypstSourceUpdate,
  UpdateTypstSourceRequest,
} from "./contracts.js";
import { TypstError, type TypstErrorCode } from "./errors.js";
import { TinymistPreview, tinymistOffset } from "./tinymist-preview.js";
import { parsedImagePath, parsedQuoteEnd } from "./typst-quote.js";
import type { TypstProcessHandle, TypstProcessRuntime } from "./subprocess.js";


const PDF_HEADER = Buffer.from("%PDF-");
const WATCH_ENVIRONMENT: NodeJS.ProcessEnv = {
  ALL_PROXY: "http://127.0.0.1:9",
  HTTP_PROXY: "http://127.0.0.1:9",
  HTTPS_PROXY: "http://127.0.0.1:9",
  NO_PROXY: "",
  all_proxy: "http://127.0.0.1:9",
  http_proxy: "http://127.0.0.1:9",
  https_proxy: "http://127.0.0.1:9",
  no_proxy: "",
};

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

interface UpdateRequest extends Omit<PreviewRequest, "relativePath">, UpdateTypstSourceRequest {}

interface ResolveRequest
  extends Omit<PreviewRequest, "relativePath">,
    ResolveTypstSourceAtPointRequest {}

interface QuoteGeometry {
  readonly width: number;
  readonly height: number;
}

interface AuthorizedPaper {
  readonly path: string;
  readonly source: string;
  readonly sourceRevision: `sha256:${string}`;
  readonly sourceMtimeMs: number;
  readonly title: string;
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
  readonly revision: `sha256:${string}`;
  readonly size: number;
  readonly sourceRevision: `sha256:${string}`;
  readonly dependencies?: readonly string[];
  readonly fileMtimeMs?: number;
}

interface Controller {
  readonly key: string;
  readonly outputDirectory: string;
  readonly outputPath: string;
  readonly paperPath: string;
  readonly relativePath: string;
  readonly workspaceRoot: string;
  readonly listeners: Set<{ changed: () => void; closed: () => void }>;
  stopWatching?: () => void;
  diagnostics: string[];
  diagnosticsOffset: number;
  handle: TypstProcessHandle | null;
  lastOutputMtimeMs: number;
  lastPdf: LastPdf | null;
  lastUsedAt: number;
  tinymist: TinymistPreview | null;
  tinymistSource: string;
  tinymistGeneration: number;
  tinymistExport: Promise<void> | null;
  tinymistRestart?: Promise<void>;
  unavailable: string | null;
}

const MAX_WATCH_CONTROLLERS = 16;
const IDLE_CONTROLLER_MS = 5 * 60 * 1_000;
const TYPST_PROGRESS_LINE =
  /^(?:watching |writing to |\[\d{2}:\d{2}:\d{2}\] compiling\b|\[\d{2}:\d{2}:\d{2}\] compiled successfully\b)/u;

function sha256(bytes: Uint8Array | string): `sha256:${string}` {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
}

function isInside(root: string, candidate: string): boolean {
  const fromRoot = relative(root, candidate);
  return fromRoot === "" || (!fromRoot.startsWith(`..${sep}`) && fromRoot !== "..");
}

function validRelativePath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length <= 4_096 &&
    !path.startsWith("/") &&
    !/^[a-z]:[\\/]/iu.test(path) &&
    !path.includes("\\") &&
    !path.includes("\0") &&
    path.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== "..") &&
    /\.(?:typ|typst)$/iu.test(path)
  );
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

/** Managed, workspace-authorized Typst watch controllers for the live paper workbench. */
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
    request.signal?.throwIfAborted();
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    await this.refresh(controller, paper);
    if (controller.lastPdf === null && controller.unavailable === null) {
      await this.waitForFirstResult(controller, request.signal);
      const refreshed = await this.authorize(request.workspaceRoot, request.relativePath);
      await this.refresh(controller, refreshed);
      return this.snapshot(controller, refreshed);
    }
    return this.snapshot(controller, paper);
  }

  async watchChanges(request: PreviewRequest, changed: () => void, closed: () => void): Promise<() => void> {
    this.ensureOpen();
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    request.signal?.throwIfAborted();
    const controller = await this.controller(request, paper);
    request.signal?.throwIfAborted();
    const listener = { changed, closed };
    if (controller.stopWatching === undefined) {
      const notify = () => this.notify(controller);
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

  private notify(controller: Controller): void {
    for (const { changed } of controller.listeners) changed();
  }

  async updateSource(request: UpdateRequest): Promise<TypstSourceUpdate> {
    this.ensureOpen();
    request.signal?.throwIfAborted();
    const sourceBytes = Buffer.from(request.source, "utf8");
    if (sourceBytes.byteLength > this.config.maxSourceBytes) {
      throw new this.ErrorType("Typst source exceeds the configured limit", "INVALID_REQUEST");
    }
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    if (paper.sourceRevision !== request.expectedSourceRevision) {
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
      const temporary = await open(temporaryPath, "wx", existing.mode & 0o777);
      temporaryCreated = true;
      try {
        await temporary.writeFile(sourceBytes);
        await temporary.sync();
      } finally {
        await temporary.close();
      }
      request.signal?.throwIfAborted();
      const stillAuthorized = await this.authorize(request.workspaceRoot, request.relativePath);
      if (
        stillAuthorized.path !== paper.path ||
        stillAuthorized.sourceRevision !== request.expectedSourceRevision
      ) {
        throw new this.ErrorType("Typst source changed during save", "REVISION_CONFLICT");
      }
      await rename(temporaryPath, paper.path);
      temporaryCreated = false;
      const directory = await open(sourceDirectory, "r");
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
      const updated = await this.authorize(request.workspaceRoot, request.relativePath);
      return {
        relativePath: request.relativePath,
        title: updated.title,
        source: updated.source,
        sourceRevision: updated.sourceRevision,
      };
    } catch (error) {
      if (request.signal?.aborted) request.signal.throwIfAborted();
      if (error instanceof this.ErrorType) throw error;
      throw new this.ErrorType("Typst source could not be saved", "WORKSPACE_UNAVAILABLE", {
        cause: error,
      });
    } finally {
      if (temporaryCreated) await rm(temporaryPath, { force: true });
    }
  }

  /** Resolve rendered selections through Tinymist when available. */
  async locateQuote(request: ResolveRequest & { readonly text: string; readonly geometry?: QuoteGeometry }): Promise<TypstQuoteLocation[]> {
    const { text } = request;
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    await this.refresh(controller, paper);
    const pdf = controller.lastPdf;
    if (!pdf || pdf.revision !== request.pdfRevision || controller.diagnostics.length) {
      throw new this.ErrorType("The PDF has changed or is stale. Select the text again in the current preview.", "REVISION_CONFLICT");
    }
    if (controller.tinymist) {
      if (!request.geometry) return [];
      const hit = await this.renderedSourcePoint({ ...request, geometry: request.geometry }, controller, paper, pdf);
      if (!hit) return [];
      const end = await parsedQuoteEnd(hit.source.source, hit.start, text);
      if (end === undefined) return [];
      return [quoteLocation(hit.path, hit.source.source, hit.start, end)];
    }
    if (request.geometry || !pdf.dependencies?.length || pdf.fileMtimeMs === undefined) return [];
    const pattern = text.trim().split(/\s+/u).map(part => part.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")).join("\\s+");
    if (!pattern) return [];
    const matches: TypstQuoteLocation[] = [];
    const root = await realpath(request.workspaceRoot);
    for (const path of pdf.dependencies) {
      request.signal?.throwIfAborted();
      const source = await this.authorize(root, path);
      if (source.sourceMtimeMs > pdf.fileMtimeMs) {
        throw new this.ErrorType("A Typst source file changed. Select the text again after recompilation.", "REVISION_CONFLICT");
      }
      for (const match of source.source.matchAll(new RegExp(pattern, "gu"))) {
        matches.push(quoteLocation(path, source.source, match.index, match.index + match[0].length));
        if (matches.length > 30) {
          throw new this.ErrorType("Too many source matches. Select a longer passage.", "INVALID_REQUEST");
        }
      }
    }
    return matches;
  }

  async locateImage(request: ResolveRequest & { readonly geometry: QuoteGeometry }): Promise<string | null> {
    const paper = await this.authorize(request.workspaceRoot, request.relativePath);
    const controller = await this.controller(request, paper);
    await this.refresh(controller, paper);
    const pdf = controller.lastPdf;
    if (!pdf || pdf.revision !== request.pdfRevision || controller.diagnostics.length) {
      throw new this.ErrorType("The PDF changed. Try again in the current preview.", "REVISION_CONFLICT");
    }
    const hit = await this.renderedSourcePoint(request, controller, paper, pdf);
    if (!hit) return null;
    const asset = await parsedImagePath(hit.source.source, hit.start);
    if (!asset || /[\\\u0000-\u001f\u007f]/u.test(asset) || /^[a-z][a-z\d+.-]*:/iu.test(asset)) return null;
    const target = asset.startsWith("/") ? resolve(hit.root, "." + asset) : resolve(dirname(hit.source.path), asset);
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
    request: ResolveRequest & { readonly geometry: QuoteGeometry }, controller: Controller, paper: AuthorizedPaper, pdf: LastPdf,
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
    const start = tinymistOffset(source.source, target.start.line, target.start.character);
    if (start === undefined) return;
    request.signal?.throwIfAborted();
    await this.refresh(controller, paper);
    // Tinymist can publish the next outline while an export is in flight.
    if (controller.tinymistGeneration !== tinymist.generation) await this.refresh(controller, paper);
    const currentSource = await this.authorize(root, path);
    if (controller.tinymistGeneration !== tinymist.generation ||
        pdf.fileMtimeMs === undefined || source.sourceMtimeMs > pdf.fileMtimeMs ||
        currentSource.sourceRevision !== source.sourceRevision ||
        controller.lastPdf?.revision !== pdf.revision) {
      throw new this.ErrorType("The PDF changed. Try again in the current preview.", "REVISION_CONFLICT");
    }
    return { root, path, source, start };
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
      if (sourceStat.size > this.config.maxSourceBytes) {
        throw new this.ErrorType("Typst source exceeds the configured limit", "INVALID_REQUEST");
      }
      const bytes = await readFile(canonicalPaper);
      if (bytes.byteLength > this.config.maxSourceBytes) {
        throw new this.ErrorType("Typst source exceeds the configured limit", "INVALID_REQUEST");
      }
      return {
        path: canonicalPaper,
        source: bytes.toString("utf8"),
        sourceRevision: sha256(bytes),
        sourceMtimeMs: sourceStat.mtimeMs,
        title: basename(relativePath),
      };
    } catch (error) {
      if (error instanceof this.ErrorType) throw error;
      throw new this.ErrorType("Typst paper is unavailable in this workspace", "INVALID_REQUEST", {
        cause: error,
      });
    }
  }

  private async controller(request: PreviewRequest, paper: AuthorizedPaper): Promise<Controller> {
    const key = `${request.workspaceKey}\0${request.relativePath}`;
    const existing = this.controllers.get(key);
    if (
      existing !== undefined &&
      existing.paperPath === paper.path &&
      existing.workspaceRoot === request.workspaceRoot
    ) {
      existing.lastUsedAt = Date.now();
      return existing;
    }
    if (existing !== undefined) await this.disposeController(existing);
    await this.pruneControllers(key);
    if (this.controllers.size >= MAX_WATCH_CONTROLLERS) {
      throw new this.ErrorType("Too many Typst previews are open. Close a preview and try again.", "INVALID_REQUEST");
    }
    const outputDirectory = await mkdtemp(join(tmpdir(), "swarmx-science-typst-"));
    await chmod(outputDirectory, 0o700);
    await mkdir(join(outputDirectory, "packages"), { mode: 0o700 });
    await mkdir(join(outputDirectory, "package-cache"), { mode: 0o700 });
    const controller: Controller = {
      key,
      outputDirectory,
      outputPath: join(outputDirectory, "preview.pdf"),
      paperPath: paper.path,
      relativePath: request.relativePath,
      workspaceRoot: request.workspaceRoot,
      listeners: new Set(),
      diagnostics: [],
      diagnosticsOffset: 0,
      handle: null,
      lastOutputMtimeMs: 0,
      lastPdf: null,
      lastUsedAt: Date.now(),
      tinymist: null,
      tinymistSource: paper.sourceRevision,
      tinymistGeneration: -1,
      tinymistExport: null,
      unavailable: null,
    };
    this.controllers.set(key, controller);
    let stage = "Could not locate Tinymist or Typst";
    try {
      const candidates = this.config.tinymistCommand ? [this.config.tinymistCommand] : [
        "tinymist",
        ...(process.platform === "darwin" ? [
          process.arch === "arm64" ? "/opt/homebrew/bin/tinymist" : "/usr/local/bin/tinymist",
        ] : []),
      ];
      let tinymist: string | undefined;
      for (const command of candidates) {
        tinymist = await this.subprocess.resolveExecutable(command, {}, request.signal).catch(() => undefined);
        if (tinymist !== undefined) break;
      }
      request.signal?.throwIfAborted();
      if (tinymist !== undefined) {
        stage = "Could not start the Tinymist preview";
        await this.startTinymist(controller, paper, tinymist);
        return controller;
      }
      const executable = await this.subprocess.resolveExecutable(
        this.config.command,
        {},
        request.signal,
      );
      request.signal?.throwIfAborted();
      stage = "Could not launch the Typst watcher";
      controller.handle = await this.subprocess.spawn({
        argv: [
          executable,
          "watch",
          "--root",
          request.workspaceRoot,
          "--deps",
          join(outputDirectory, "dependencies.json"),
          "--deps-format",
          "json",
          "--diagnostic-format",
          "short",
          "--package-path",
          join(outputDirectory, "packages"),
          "--package-cache-path",
          join(outputDirectory, "package-cache"),
          paper.path,
          controller.outputPath,
        ],
        cwd: request.workspaceRoot,
        stdio: {
          stdin: "ignore",
          stdout: { maxBytes: 4_096 },
          stderr: { maxBytes: this.config.maxDiagnosticsBytes },
        },
        graceMs: this.config.graceMs,
        env: WATCH_ENVIRONMENT,
      });
      void controller.handle.done.then(
        (outcome) => {
          if (this.controllers.get(key) !== controller || !this.open) return;
          controller.unavailable = `Typst watcher stopped (exit ${String(outcome.exitCode ?? outcome.signal ?? "unknown")}).`;
          this.notify(controller);
        },
        (error) => {
          if (this.controllers.get(key) === controller && this.open) {
            controller.unavailable = previewFailure("Typst watcher stopped", error);
            this.notify(controller);
          }
        },
      );
    } catch (error) {
      if (request.signal?.aborted) {
        await this.disposeController(controller);
        request.signal.throwIfAborted();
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
      paper.source, () => this.notify(controller), command,
    );
    controller.tinymistSource = paper.sourceRevision;
    controller.tinymistGeneration = -1;
    const stopped = (message: string) => {
      if (this.controllers.get(controller.key) !== controller || !this.open || controller.handle !== handle) return;
      controller.unavailable = message;
      this.notify(controller);
    };
    void handle.done.then(
      (outcome) => stopped(`Tinymist stopped (exit ${String(outcome.exitCode ?? outcome.signal ?? "unknown")}).`),
      (error) => stopped(previewFailure("Tinymist stopped", error)),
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
    this.notify(controller);
  }

  private async refresh(controller: Controller, paper: AuthorizedPaper, restarting = false): Promise<void> {
    if (controller.tinymistRestart && !restarting) return;
    const tinymist = controller.tinymist;
    if (tinymist) {
      if (controller.unavailable !== null) return;
      controller.diagnostics = tinymist.diagnostics;
      if (!controller.tinymistExport && (controller.tinymistSource !== paper.sourceRevision ||
          controller.tinymistGeneration !== tinymist.generation)) {
        controller.tinymistExport = (async () => {
          if (controller.tinymistSource !== paper.sourceRevision) {
            await tinymist.updateSource(paper.source);
            controller.tinymistSource = paper.sourceRevision;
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
      if (outputStat.mtimeMs <= controller.lastOutputMtimeMs && controller.lastPdf !== null) return;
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
      controller.lastOutputMtimeMs = outputStat.mtimeMs;
      controller.lastPdf = {
        base64: bytes.toString("base64"),
        compiledAt: Math.max(0, Math.trunc(outputStat.mtimeMs)),
        revision: sha256(bytes),
        size: bytes.byteLength,
        sourceRevision: paper.sourceRevision,
        fileMtimeMs: outputStat.mtimeMs,
        ...(dependencies === undefined ? {} : { dependencies }),
      };
      controller.diagnostics = [];
      controller.unavailable = null;
    } catch {
      // A watcher may not have produced its first output yet.
    }
  }

  private snapshot(controller: Controller, paper: AuthorizedPaper): TypstDocumentPreview {
    const pdf = controller.lastPdf;
    const current =
      pdf?.sourceRevision === paper.sourceRevision &&
      (controller.tinymist === null ||
        (controller.tinymistGeneration === controller.tinymist.generation && !controller.diagnostics.length));
    const status: TypstDocumentPreview["status"] =
      controller.unavailable !== null
        ? "unavailable"
        : pdf === null
          ? controller.diagnostics.length > 0
            ? "error"
            : "compiling"
          : current
            ? "ready"
            : controller.diagnostics.length > 0
              ? "stale"
              : "compiling";
    return {
      relativePath: controller.relativePath,
      title: paper.title,
      source: paper.source,
      sourceRevision: paper.sourceRevision,
      status,
      diagnostics:
        controller.unavailable === null
          ? controller.diagnostics
          : [controller.unavailable, ...controller.diagnostics].slice(0, 100),
      pdfBase64: pdf?.base64 ?? null,
      pdfRevision: pdf?.revision ?? null,
      pdfSourceRevision: pdf?.sourceRevision ?? null,
      pdfSize: pdf?.size ?? null,
      compiledAt: pdf?.compiledAt ?? null,
    };
  }

  private async waitForFirstResult(controller: Controller, signal?: AbortSignal): Promise<void> {
    const deadline = Date.now() + this.config.initialCompileTimeoutMs;
    while (
      Date.now() < deadline &&
      controller.lastPdf === null &&
      controller.diagnostics.length === 0 &&
      controller.unavailable === null
    ) {
      signal?.throwIfAborted();
      await new Promise<void>((resolvePromise) => setTimeout(resolvePromise, 25));
      const paper = await this.authorize(controller.workspaceRoot, controller.relativePath);
      await this.refresh(controller, paper);
    }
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
