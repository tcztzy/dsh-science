import { basename, isAbsolute, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { locks } from "node:worker_threads";
import { createMessageConnection } from "vscode-jsonrpc/node";
import { z } from "zod";
import type { TypstSourceUpdate } from "./contracts.js";
import type { PreviewProcess } from "./subprocess.js";

const position = z.object({ line: z.number().int().nonnegative(), character: z.number().int().nonnegative() });
const jump = z.object({ uri: z.string().startsWith("file:"), selection: z.object({ start: position }) });
const preview = z.object({ dataPlanePort: z.number().int().min(1).max(65535) });
const diagnostic = z.object({ uri: z.string(), diagnostics: z.array(z.object({
  severity: z.number().optional(), message: z.string(),
  range: z.object({ start: position }).optional(),
})) });

export class TinymistPreview {
  private readonly connection;
  private socket?: WebSocket;
  private receivePoint: ((point: z.infer<typeof jump>) => void) | undefined;
  private version = 1;
  private readonly jumpLock = crypto.randomUUID();
  private readonly errors = new Map<string, string[]>();
  private generation = 0;
  private exported = -1;
  lookupTimedOut = false;

  private constructor(
    readonly handle: PreviewProcess, private readonly entry: string, root: string,
    changed: () => void, readonly commandPath: string, private sourceRevision: string,
  ) {
    if (!handle.stdout || !handle.stdin) throw new Error("Tinymist needs stdio pipes.");
    this.connection = createMessageConnection(handle.stdout, handle.stdin);
    this.connection.onRequest("window/showDocument", (raw: unknown) => {
      const result = jump.safeParse(raw);
      if (result.success) this.receivePoint?.(result.data);
      return { success: result.success };
    });
    this.connection.onRequest("workspace/configuration", (request: { items: unknown[] }) => request.items.map(() => null));
    this.connection.onNotification("textDocument/publishDiagnostics", (raw: unknown) => {
      const result = diagnostic.safeParse(raw);
      if (!result.success) return;
      const { uri, diagnostics } = result.data;
      const errors = diagnostics.filter(value => value.severity === 1).map(value => {
        const start = value.range?.start;
        const message = value.message.slice(0, 4096);
        if (!start || !uri.startsWith("file:")) return message;
        try {
          const path = fileURLToPath(uri);
          const local = relative(root, path);
          const file = isAbsolute(local) || /^\.\.(?:[\\/]|$)/u.test(local) ? basename(path) : local;
          return `${file}:${start.line + 1}:${start.character + 1}: ${message}`;
        } catch {
          return message;
        }
      });
      const previous = this.errors.get(uri) ?? [];
      if (errors.length) this.errors.set(uri, errors);
      else this.errors.delete(uri);
      if (!isDeepStrictEqual(errors, previous)) changed();
    });
    this.connection.onNotification("tinymist/documentOutline", () => { this.generation++; changed(); });

    this.connection.listen();
  }

  static async start(
    handle: PreviewProcess, root: string, entry: string, outputStem: string, document: TypstSourceUpdate,
    changed: () => void, commandPath: string,
  ): Promise<TinymistPreview> {
    let process: TinymistPreview | undefined;
    try {
      process = new TinymistPreview(handle, entry, root, changed, commandPath, document.sourceRevision);
      await process.connection.sendRequest("initialize", {
        processId: globalThis.process.pid, rootUri: pathToFileURL(root).href,
        capabilities: { window: { showDocument: { support: true } } },
        // Confine older servers that ignore write:false to private scratch space.
        initializationOptions: { outputPath: outputStem, exportPdf: "never" },
      });
      await process.connection.sendNotification("initialized", {});
      await process.connection.sendNotification("textDocument/didOpen", {
        textDocument: { uri: pathToFileURL(entry).href, version: 1, languageId: "typst", text: document.source },
      });
      const { dataPlanePort } = preview.parse(await process.command("tinymist.doStartPreview", [
        ["--data-plane-host=127.0.0.1:0", "--no-open", "--root", root, entry],
      ]));
      const socket = process.socket = new WebSocket(`ws://127.0.0.1:${dataPlanePort}/`);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Tinymist preview did not connect.")), 5000);
        socket.addEventListener("open", () => { clearTimeout(timer); resolve(); }, { once: true });
        socket.addEventListener("error", () => { clearTimeout(timer); reject(new Error("Tinymist preview connection failed.")); }, { once: true });
      });
      socket.send("current");
      return process;
    } catch (error) {
      if (process) process.close();
      else handle.terminate();
      throw error;
    }
  }

  get diagnostics(): string[] {
    return Array.from(this.errors.values()).flat().slice(0, 100);
  }

  private command(command: string, args: unknown[]) {
    return this.connection.sendRequest("workspace/executeCommand", { command, arguments: args });
  }

  get stale() {
    return this.exported !== this.generation;
  }

  async exportPdf({ source, sourceRevision }: TypstSourceUpdate) {
    if (this.sourceRevision !== sourceRevision) {
      this.generation++;
      await this.connection.sendNotification("textDocument/didChange", {
        textDocument: { uri: pathToFileURL(this.entry).href, version: ++this.version },
        contentChanges: [{ text: source }],
      });
      this.sourceRevision = sourceRevision;
    }
    if (!this.stale) return;
    const generation = this.generation;
    const result = await this.command("tinymist.exportPdf", [
      this.entry, { creationTimestamp: "0" }, { write: false, open: false },
    ]);
    if (generation !== this.generation || this.errors.size) return;
    const pdf = z.object({ data: z.string().min(1) }).safeParse(result);
    if (!pdf.success) throw new Error("Tinymist returned no PDF data.");
    return { data: pdf.data.data, accept: () => { this.exported = generation; } };
  }

  async locate(page: number, x: number, y: number, signal?: AbortSignal) {
    return locks.request(this.jumpLock, async () => {
      signal?.throwIfAborted();
      const hit = await this.point(page, x, y);
      signal?.throwIfAborted();
      return hit ? { path: fileURLToPath(hit.uri), start: hit.selection.start } : null;
    });
  }

  private async point(page: number, x: number, y: number) {
    if (this.lookupTimedOut || this.socket?.readyState !== WebSocket.OPEN) return null;
    const socket = this.socket;
    return new Promise<z.infer<typeof jump> | null>((resolve) => {
      const timer = setTimeout(() => {
        this.receivePoint = undefined;
        // Late jump replies have no request ID. Keep PDF export alive but
        // stop using this connection for jumps until a fresh one is started.
        this.lookupTimedOut = true;
        resolve(null);
      }, 2000);
      this.receivePoint = (value) => {
        clearTimeout(timer);
        this.receivePoint = undefined;
        resolve(value);
      };
      socket.send(`src-point ${JSON.stringify({ page_no: page, x, y })}`);
    });
  }

  close() {
    this.socket?.close();
    this.connection.dispose();
    this.handle.terminate();
  }
}

export function tinymistOffset(source: string, line: number, column: number): number | undefined {
  const lines = source.split("\n");
  const row = lines[line];
  if (row === undefined) return;
  const characters = Array.from(row);
  if (column > characters.length) return;
  return lines.slice(0, line).reduce((count, value) => count + value.length + 1, 0) +
    characters.slice(0, column).join("").length;
}
