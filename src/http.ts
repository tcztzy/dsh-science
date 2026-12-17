import { isAbsolute, relative, sep } from "node:path";
import { z } from "zod";
import { locateTypstImageRequestSchema, type LocateTypstQuoteRequest, type PreviewTypstDocumentRequest, type TypstDocumentPreview } from "./contracts.js";
import type { TypstQuoteLocation } from "./typst-preview.js";

export interface TypstSessionWorkspace {
  cwd: string;
  science: {
    locateTypstImage?(sessionId: string, request: z.infer<typeof locateTypstImageRequestSchema>, signal: AbortSignal): Promise<string | null>;
    locateTypstQuote(sessionId: string, request: LocateTypstQuoteRequest, signal: AbortSignal): Promise<TypstQuoteLocation[]>;
    previewTypstDocument(sessionId: string, request: PreviewTypstDocumentRequest, signal: AbortSignal): Promise<TypstDocumentPreview>;
    watchTypstDocument(
      sessionId: string, request: PreviewTypstDocumentRequest, changed: () => void,
      closed: () => void, signal: AbortSignal,
    ): Promise<() => void>;
  };
}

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
  if (request.method === 'POST' && url.searchParams.has('typstImage')) {
    const body = locateTypstImageRequestSchema.omit({ relativePath: true }).extend({
      path: z.string().min(1).max(4096),
    }).parse(JSON.parse((await readBody(request, 16 * 1024)).toString('utf8')));
    const { cwd, science } = await workspace(sessionId);
    const { path, ...query } = body;
    const relativePath = isAbsolute(path) ? relative(cwd, path).split(sep).join('/') : path;
    const input = locateTypstImageRequestSchema.parse({ relativePath, ...query });
    return json({ path: await science.locateTypstImage?.(sessionId, input, request.signal) ?? null });
  }
  if (request.method === 'POST' && url.searchParams.has('typstQuote')) {
    const body = z.strictObject({
      path: z.string().min(1).max(4096),
      text: z.string().trim().min(1).max(8000),
      pdfRevision: z.string(),
      page: z.number(), x: z.number(), y: z.number(),
      geometry: z.strictObject({ width: z.number(), height: z.number() }).optional(),
    }).parse(JSON.parse((await readBody(request, 64 * 1024)).toString('utf8')));
    const { cwd, science } = await workspace(sessionId);
    const { path, ...query } = body;
    const relativePath = isAbsolute(path) ? relative(cwd, path).split(sep).join('/') : path;
    return json({ locations: await science.locateTypstQuote(sessionId, { relativePath, ...query }, request.signal) });
  }
  if (request.method === 'GET' && url.searchParams.has('typst')) {
    const path = url.searchParams.get('path');
    if (!path) return json({ error: 'A Typst file path is required.' }, 400);
    const { cwd, science } = await workspace(sessionId);
    const relativePath = isAbsolute(path) ? relative(cwd, path).split(sep).join('/') : path;
    if (url.searchParams.has('changes')) {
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
      pdfBase64: preview.pdfRevision === url.searchParams.get('pdfRevision') ? null : preview.pdfBase64,
    });
  }
}
