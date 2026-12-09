import { isAbsolute } from "node:path";
import { ZodError } from "zod";
import { locateTypstQuoteRequestSchema, previewTypstDocumentRequestSchema } from "./contracts.js";
import { TypstError } from "./errors.js";
import { handleTypstRequest } from "./http.js";
import { NodeProcessRuntime } from "./process-runner.js";
import { TypstPreviewRuntime } from "./typst-preview.js";

export const name = 'science';
export const inject = ["connection", "sessions"];

const endpoint = "/api/dsh-science/typst";
type Session = { header?: { cwd?: string } };
interface Context {
  sessions: { get(id: string): Session | undefined };
  get(service: "sessionPersistence"): { stat(id: string): Promise<Session | undefined> } | undefined;
  connection: {
    fetch: { register(route: {
      path: string; methods: string[]; requestBody: "buffered";
      fetch(request: Request): Promise<Response>;
    }): () => void };
  };
  effect(register: () => () => void, label: string): void;
}

async function readBody(request: Request, limit: number): Promise<Buffer> {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new TypstError("The quote request is too large.", "INVALID_REQUEST");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export function apply(ctx: Context): void {
  const lifetime = new AbortController();
  const preview = new TypstPreviewRuntime(new NodeProcessRuntime(), {
    command: "typst", graceMs: 2000, initialCompileTimeoutMs: 15000,
    maxDiagnosticsBytes: 64 * 1024, maxPdfBytes: 32 * 1024 * 1024, maxSourceBytes: 1024 * 1024,
  });
  ctx.effect(() => () => {
    lifetime.abort();
    void preview.close();
  }, "science: close Typst previews");

  ctx.effect(() => ctx.connection.fetch.register({
    path: endpoint, methods: ["GET", "POST"], requestBody: "buffered",
    async fetch(request) {
      const url = new URL(request.url);
      const sessionId = url.searchParams.get("sessionId");
      if (!sessionId) return Response.json({ error: "sessionId is required." }, { status: 400 });
      try {
        const result = await handleTypstRequest(request, url, sessionId, {
          readBody, json: (value, status) => Response.json(value, { status }), lifetime: lifetime.signal,
          async workspace(id) {
            const session = ctx.sessions.get(id) ?? await ctx.get("sessionPersistence")?.stat(id);
            const cwd = session?.header?.cwd;
            if (!cwd || !isAbsolute(cwd)) throw new TypstError("Select a DSH session with a workspace.", "INVALID_REQUEST");
            const workspace = { workspaceKey: cwd, workspaceRoot: cwd };
            return {
              cwd,
              science: {
                previewTypstDocument: (_, req, signal) => preview.preview({
                  ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
                }),
                watchTypstDocument: (_, req, changed, closed, signal) => preview.watchChanges({
                  ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
                }, changed, closed),
                locateTypstQuote: async (_, req, signal) => preview.locateQuote({
                  ...workspace, ...locateTypstQuoteRequestSchema.parse(req), signal,
                }),
              },
            };
          },
        });
        return result ?? Response.json({ error: "Unsupported Typst request." }, { status: 400 });
      } catch (error) {
        const status = error instanceof TypstError ? (error.code === "REVISION_CONFLICT" ? 409 : 400)
          : error instanceof ZodError || error instanceof SyntaxError ? 400 : 500;
        return Response.json({
          error: error instanceof Error ? error.message : "Typst preview failed.",
        }, { status });
      }
    },
  }), "science: Typst preview API");
}
