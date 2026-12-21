import { isAbsolute, relative, sep } from "node:path";
import { z } from "zod";
import { locateTypstImageRequestSchema, locateTypstQuoteRequestSchema, previewTypstDocumentRequestSchema, type LocateTypstImageRequest, type LocateTypstQuoteRequest, type PreviewTypstDocumentRequest, type TypstDocumentPreview } from "./contracts.js";
import type { TypstQuoteLocation } from "./typst-preview.js";

export interface TypstSessionWorkspace {
  cwd: string;
  science: {
    locateTypstImage?(sessionId: string, request: LocateTypstImageRequest, signal: AbortSignal): Promise<string | null>;
    locateTypstQuote(sessionId: string, request: LocateTypstQuoteRequest, signal: AbortSignal): Promise<TypstQuoteLocation[]>;
    previewTypstDocument(sessionId: string, request: PreviewTypstDocumentRequest, signal: AbortSignal): Promise<TypstDocumentPreview>;
    watchTypstDocument(
      sessionId: string, request: PreviewTypstDocumentRequest, changed: () => void,
      closed: () => void, signal: AbortSignal,
    ): Promise<() => void>;
  };
}

const pathField = z.string().min(1).max(4096);
const imageBody = locateTypstImageRequestSchema.omit({ relativePath: true }).extend({ path: pathField });
const quoteBody = z.strictObject({
  path: pathField, text: locateTypstQuoteRequestSchema.shape.text, pdfRevision: z.string(),
  page: z.number(), x: z.number(), y: z.number(),
  geometry: z.strictObject({ width: z.number(), height: z.number() }).optional(),
});

/** Handle preview and quote requests; the host authorizes each session's workspace. */
export async function handleTypstRequest(
  request: Request, url: URL, sessionId: string,
  { workspace, readBody, json, lifetime }: {
    workspace: (sessionId: string) => Promise<TypstSessionWorkspace>;
    readBody: (request: Request, limit: number) => Promise<Buffer>;
    json: (value: unknown, status?: number) => Response;
    lifetime: AbortSignal;
  },
): Promise<Response | undefined> {
  const query = url.searchParams;
  const target = async (path: string) => {
    const { cwd, science } = await workspace(sessionId);
    return { science, relativePath: isAbsolute(path) ? relative(cwd, path).split(sep).join("/") : path };
  };
  if (request.method === "POST" && (query.has("typstImage") || query.has("typstQuote"))) {
    const image = query.has("typstImage");
    const raw = JSON.parse((await readBody(request, (image ? 16 : 64) * 1024)).toString("utf8"));
    const { path, ...point } = (image ? imageBody : quoteBody).parse(raw);
    const { science, relativePath } = await target(path);
    if ("text" in point) {
      return json({ locations: await science.locateTypstQuote(sessionId, { relativePath, ...point }, request.signal) });
    }
    const input = { ...previewTypstDocumentRequestSchema.parse({ relativePath }), ...point };
    return json({ path: await science.locateTypstImage?.(sessionId, input, request.signal) ?? null });
  }
  if (request.method === "GET" && query.has("typst")) {
    const path = query.get("path");
    if (!path) return json({ error: "A Typst file path is required." }, 400);
    const { science, relativePath } = await target(path);
    if (query.has("changes")) {
      const signal = AbortSignal.any([request.signal, lifetime]);
      const encoder = new TextEncoder();
      let body: ReadableStreamDefaultController<Uint8Array> | undefined;
      const send = () => {
        if (body && (body.desiredSize ?? 0) > 0) body.enqueue(encoder.encode('data: changed\n\n'));
      };
      const close = () => {
        cleanup();
        body?.close();
        body = undefined;
      };
      let stop: (() => void) | undefined;
      const cleanup = () => { signal.removeEventListener('abort', close); stop?.(); };
      stop = await science.watchTypstDocument(sessionId, { relativePath }, send, close, signal);
      if (signal.aborted) { cleanup(); signal.throwIfAborted(); }
      return new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          body = controller;
          signal.addEventListener('abort', close, { once: true });
          send(); // Also refresh after reconnect, in case a change happened offline.
        },
        cancel() { body = undefined; cleanup(); },
      }), { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
    }
    const preview = await science.previewTypstDocument(sessionId, { relativePath }, request.signal);
    // Do not retransmit an unchanged PDF.
    return json({
      ...preview,
      pdfBase64: preview.pdfRevision === query.get("pdfRevision") ? null : preview.pdfBase64,
    });
  }
}
