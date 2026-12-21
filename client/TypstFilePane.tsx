import { QuoteComment, useQuoteDismiss, useQuoteRequest } from "./QuoteComment";
import { Button, type QuoteSummary } from "@deepseek-ai/dsh-client-ui-primitives";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TypstDocumentPreview } from "@tcztzy/dsh-science/contracts";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask, TextLayer } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { typstQuoteMarkdown, quoteSummary } from "./typst-quote-link";
import { imagePointAt, type ImagePoint } from "./image-quote";
import { post } from "./science-api";
import type { TypstQuoteLocation as QuoteLocation } from "../src/typst-preview";
import { sessionFileTarget } from "./artifact-open";

export function typstFileTarget(address: string) {
  const target = sessionFileTarget(address);
  return target && /\.(?:typ|typst)$/iu.test(target.path) ? target : undefined;
}

export type TypstEndpoint = (sessionId: string, params: Record<string, string>) => string;

interface PdfPoint {
  page: number;
  revision: string;
  point: ImagePoint;
  geometry: { width: number; height: number };
}

interface RenderedPage extends Omit<PdfPoint, "point"> {
  layer: HTMLDivElement;
  paneWidth: number;
}

interface PdfSelection extends PdfPoint {
  text: string;
  x: number;
  y: number;
  above: boolean;
  sheet: HTMLElement;
  boxes: { left: number; top: number; width: number; height: number }[];
  scrollTop: number;
}

export type InsertTypstQuote = (text: string, summary: QuoteSummary) => boolean;

export function pdfQuoteText(range: Range): string {
  // PDF.js writes line endings as BR nodes. Range.toString() omits them.
  const content = range.cloneContents();
  for (const lineBreak of content.querySelectorAll("br")) lineBreak.replaceWith("\n");
  return (content.textContent ?? "").trim();
}

/** Read a complete native selection on the frame after a matching pointer release. */
export function trackSelection(read: (surface: HTMLElement) => void) {
  const controller = new AbortController();
  const { signal } = controller;
  let started: { id: number; surface: HTMLElement } | undefined;
  let frame = 0;
  function begin(id: number, surface?: HTMLElement) {
    cancelAnimationFrame(frame);
    if (surface) started = { id, surface };
  }
  function update(surface: HTMLElement) {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => read(surface));
  }
  window.addEventListener("pointerup", event => {
    if (event.button !== 0 || event.pointerId !== started?.id) return;
    update(started.surface);
    started = undefined;
  }, { capture: true, signal });
  window.addEventListener("pointercancel", event => {
    if (event.pointerId === started?.id) started = undefined;
  }, { capture: true, signal });
  function dispose() {
    cancelAnimationFrame(frame);
    controller.abort();
  }
  return { signal, begin, update, dispose };
}

export function* selectedTextNodes(range: Range, root = range.commonAncestorContainer) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let child = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode(); child; child = walker.nextNode()) {
    if (!range.intersectsNode(child)) continue;
    const node = child as Text;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    yield { node, start, end };
  }
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Pick the first selected glyph, then probe inside its source-start half. */
function quoteStart(range: Range) {
  for (const { node, start, end } of selectedTextNodes(range)) {
    for (const { index, segment } of graphemes.segment(node.data.slice(start, end))) {
      if (segment.trim()) return probeGlyph(node, start + index, segment.length);
    }
  }
}

function probeGlyph(node: Text, start: number, length: number) {
  const probe = document.createRange();
  probe.setStart(node, start);
  probe.setEnd(node, start + length);
  const glyph = Array.from(probe.getClientRects()).find(rect => rect.width > 0 && rect.height > 0);
  if (!glyph) return;
  // Query the start of the boundary grapheme; the locator checks the original
  // source text to determine where that grapheme ends.
  probe.collapse(true);
  const caret = probe.getBoundingClientRect();
  const center = { x: glyph.left + glyph.width / 2, y: glyph.top + glyph.height / 2 };
  const x = Math.max(glyph.left, Math.min(glyph.right, caret.left + caret.width / 2));
  const y = Math.max(glyph.top, Math.min(glyph.bottom, caret.top + caret.height / 2));
  return { x: (x + center.x) / 2, y: (y + center.y) / 2 };
}

interface TypstActions {
  endpoint: TypstEndpoint;
  insertQuote: InsertTypstQuote;
  openImage?: (sessionId: string, path: string) => void;
}

interface PdfData { base64: string; revision: string }

function PdfPage({ base64, revision, sessionId, path, endpoint, openImage, insertQuote }: TypstActions & PdfData & {
  sessionId: string; path: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; revision: string } | null>(null);
  const [page, setPage] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState("");
  const { pending: imageLookup, error: imageError, reset: resetImage, run: lookupImage } = useQuoteRequest();
  const [annotation, setAnnotation] = useState<PdfSelection | null>(null);
  const [note, setNote] = useState("");
  const { pending, error: noteError, setError: setNoteError, busy, reset, run } = useQuoteRequest();
  const quoteTools = useRef<HTMLDivElement>(null);
  const rendered = useRef<RenderedPage | null>(null);
  const annotating = annotation !== null;
  const currentPage = pdf ? Math.min(page, pdf.document.numPages) : page;

  useLayoutEffect(() => {
    // A new selection can reuse the open box; move focus back after each drag.
    if (annotation) quoteTools.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [annotation]);

  const dismissAnnotation = useCallback(() => {
    reset();
    setAnnotation(null);
    setNote("");
    const selection = document.getSelection();
    if (selection?.anchorNode && host.current?.contains(selection.anchorNode)) selection.removeAllRanges();
  }, [reset]);

  useEffect(() => {
    const pane = host.current;
    if (!pane) return;
    const { signal, begin, update, dispose } = trackSelection(surface => {
      const value = document.getSelection();
      const visiblePage = rendered.current;
      if (!value?.rangeCount || value.isCollapsed || !visiblePage ||
          !visiblePage.layer.contains(value.anchorNode) || !visiblePage.layer.contains(value.focusNode)) {
        dismissAnnotation();
        return;
      }
      const range = value.getRangeAt(0);
      const text = pdfQuoteText(range);
      const paneBox = surface.getBoundingClientRect();
      const boxes = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
      const anchor = boxes.find(rect => rect.bottom > paneBox.top && rect.top < paneBox.bottom);
      const sheet = visiblePage.layer.parentElement;
      const layer = visiblePage.layer.getBoundingClientRect();
      const start = text && quoteStart(range);
      if (!text || !anchor || !sheet || !layer.width || !layer.height || !start) {
        dismissAnnotation();
        return;
      }
      const above = anchor.top - paneBox.top >= 62;
      reset();
      if (imageLookup.current) resetImage();
      const scrollTop = surface.scrollTop;
      setScrollTop(scrollTop);
      setAnnotation({
        text, page: visiblePage.page, revision: visiblePage.revision,
        x: Math.max(8, anchor.left - paneBox.left),
        y: Math.max(4, (above ? anchor.top : anchor.bottom) - paneBox.top + (above ? -6 : 6)),
        above, sheet, scrollTop,
        boxes: boxes.map(rect => ({ left: rect.left - layer.left, top: rect.top - layer.top,
          width: rect.width, height: rect.height })),
        point: {
          x: Math.max(0, Math.min(1, (start.x - layer.left) / layer.width)),
          y: Math.max(0, Math.min(1, (start.y - layer.top) / layer.height)),
        },
        geometry: visiblePage.geometry,
      });
    });
    pane.addEventListener("pointerdown", event => {
      if (event.button === 0) begin(event.pointerId, pane);
    }, { signal });
    window.addEventListener("keyup", event => {
      if (!event.shiftKey && event.key !== "Shift") return;
      const focus = document.getSelection()?.focusNode;
      if (focus && pane.contains(focus)) update(pane);
    }, { capture: true, signal });
    pane.addEventListener("scroll", () => setScrollTop(pane.scrollTop), { passive: true, signal });
    return dispose;
  }, [dismissAnnotation, reset, imageLookup, resetImage]);

  useQuoteDismiss(annotation, quoteTools, dismissAnnotation);

  async function locate({ page, revision, point, geometry }: PdfPoint, signal: AbortSignal, text?: string) {
    const image = text === undefined;
    const response = await fetch(endpoint(sessionId, image ? { typstImage: "1" } : { typstQuote: "1" }), {
      ...post({ path, text, page, pdfRevision: revision, ...point, geometry }), signal,
    });
    const result: { locations?: QuoteLocation[]; path?: string | null; error?: string } = await response.json();
    if (!response.ok) {
      throw new Error(result.error || (image ? "Could not locate the image." : "Could not locate the Typst source."));
    }
    if (image && !signal.aborted && result.path) openImage?.(sessionId, result.path);
    return result.locations ?? [];
  }

  function addQuote() {
    if (!annotation || pending.current) return;
    if (annotation.revision !== revision) {
      setNoteError("The PDF changed while you were writing. Reselect the passage in the current preview.");
      return;
    }
    void run(async signal => {
      const { text } = annotation;
      const locations = await locate(annotation, signal, text);
      if (signal.aborted) return;
      if (locations.length !== 1) {
        setNoteError("This PDF selection could not be mapped to one exact Typst source range.");
        return;
      }
      const comment = note.trim();
      if (insertQuote(typstQuoteMarkdown(locations[0], text, comment), quoteSummary(text, comment))) dismissAnnotation();
      else setNoteError("The conversation is not ready for another quote. Try again.");
    });
  }

  useEffect(() => {
    let disposed = false;
    setError("");
    let loading: PDFDocumentLoadingTask | undefined;
    void (async () => {
      const { GlobalWorkerOptions, getDocument } = await import("pdfjs-dist");
      if (disposed) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      loading = getDocument({ data: atob(base64) });
      const document = await loading.promise;
      if (disposed) return;
      loading = undefined; // The displayed document now owns its loading task.
      setPdf({ document, revision });
    })().catch((reason: unknown) => {
      if (!disposed) setError(String(reason));
    });
    return () => {
      disposed = true;
      void loading?.destroy().catch(() => {});
    };
  }, [base64, revision]);

  useEffect(() => () => { void pdf?.document.loadingTask.destroy().catch(() => {}); }, [pdf]);

  useLayoutEffect(() => {
    const pane = host.current;
    if (!pane) return;
    const measure = () => setWidth(pane.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const pane = host.current;
    if (!pdf || !pane || width === 0 || annotating) return;
    const displayed = rendered.current;
    if (displayed?.revision === pdf.revision && displayed.page === currentPage && displayed.paneWidth === width) return;
    let disposed = false;
    let renderTask: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    setError("");
    void (async () => {
      const [{ TextLayer }, pdfPage] = await Promise.all([import("pdfjs-dist"), pdf.document.getPage(currentPage)]);
      if (disposed) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const size = pdfPage.getViewport({ scale: 1 });
      const scale = Math.min(1.5, Math.max(1, width - 24) / size.width);
      const viewport = pdfPage.getViewport({ scale: scale * ratio });
      const canvas = document.createElement("canvas");
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `PDF page ${currentPage}`);
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.style.width = `${viewport.width / ratio}px`;
      canvas.style.height = `${viewport.height / ratio}px`;
      const sheet = document.createElement("div");
      sheet.className = "dsh-science-typst-sheet";
      sheet.style.width = canvas.style.width;
      sheet.style.height = canvas.style.height;
      const layer = document.createElement("div");
      layer.className = "dsh-science-typst-text-layer";
      const textViewport = pdfPage.getViewport({ scale });
      layer.style.setProperty("--total-scale-factor", String(scale * textViewport.userUnit));
      sheet.append(canvas, layer);
      renderTask = pdfPage.render({ canvas, viewport });
      textLayer = new TextLayer({ textContentSource: pdfPage.streamTextContent(), container: layer, viewport: textViewport });
      await Promise.all([renderTask.promise, textLayer.render()]);
      if (!disposed) {
        rendered.current = {
          layer, page: currentPage, revision: pdf.revision, paneWidth: width,
          geometry: { width: size.width, height: size.height },
        };
        // Keep the latest scroll offset when refreshing the same page, not when turning a page.
        const previousScroll = displayed?.page === currentPage ? pane.scrollTop : 0;
        pane.replaceChildren(sheet);
        pane.scrollTop = previousScroll;
      }
    })().catch((reason: unknown) => {
      if (!disposed) setError(String(reason));
    });
    return () => { disposed = true; renderTask?.cancel(); textLayer?.cancel(); };
  }, [pdf, currentPage, width, annotating]);

  useEffect(resetImage, [revision, currentPage, resetImage]);

  function openImageAt(event: React.MouseEvent<HTMLDivElement>) {
    const displayed = rendered.current;
    if (!openImage || annotation || !displayed ||
        displayed.revision !== revision || displayed.page !== currentPage ||
        !(event.target instanceof Element) ||
        event.target.closest(".dsh-science-typst-sheet") !== displayed.layer.parentElement ||
        event.target.closest("span, br")) return;
    const point = imagePointAt(event.clientX, event.clientY, displayed.layer.getBoundingClientRect());
    if (!point) return;
    resetImage();
    void lookupImage(signal => locate({ ...displayed, point }, signal));
  }

  function pageButton(delta: -1 | 1) {
    const label = delta < 0 ? "Previous page" : "Next page";
    const Chevron = delta < 0 ? ChevronLeft : ChevronRight;
    const next = currentPage + delta;
    return <Button type="button" size="sm" variant="toolbar" aria-label={label} title={label}
      disabled={!pdf || next < 1 || next > pdf.document.numPages}
      onClick={() => { dismissAnnotation(); setPage(next); }}>
      <Chevron size={16} aria-hidden="true" />
    </Button>;
  }

  const panelWidth = annotation ? Math.min(300, Math.max(0, (host.current?.clientWidth ?? 0) - 16)) : 0;
  return <>
    {error && <p role="alert">Could not display the PDF: {error}</p>}
    {imageError && <p role="alert">{imageError}</p>}
    <div ref={host} className="dsh-science-typst-page" data-annotating={!!annotation} onDoubleClick={openImageAt} />
    {annotation && createPortal(<div className="dsh-science-typst-selection-mark" aria-hidden="true">
      {annotation.boxes.map((box, index) => <div key={index} style={box} />)}
    </div>, annotation.sheet)}
    {annotation && <div ref={quoteTools} className="dsh-science-typst-selection-tools" data-above={annotation.above}
      style={{
        left: `min(${annotation.x}px, max(8px, calc(100% - ${panelWidth + 8}px)))`,
        top: Math.max(annotation.above ? (noteError ? 148 : 54) : 4,
          annotation.y + annotation.scrollTop - scrollTop),
        width: panelWidth,
      }}>
      <QuoteComment label="PDF annotation" note={note} onChange={setNote} onSubmit={addQuote}
        busy={busy} error={noteError} autoFocus={false} />
    </div>}
    <div className="dsh-science-typst-page-tools" role="group" aria-label="PDF pages">
      {pageButton(-1)}
      <span>{pdf ? `${currentPage} / ${pdf.document.numPages}` : "Loading PDF…"}</span>
      {pageButton(1)}
    </div>
  </>;
}

export function TypstFilePane({ address, visible, reloadRevision, onLoaded, onFailed, ...actions }: TypstActions & {
  address: string; visible: boolean; reloadRevision?: number;
  onLoaded?: (version: string) => void; onFailed?: () => void;
}) {
  const { endpoint } = actions;
  const target = typstFileTarget(address);
  const sessionId = target?.sessionId;
  const path = target?.path;
  const revision = useRef<string | null>(null);
  const [preview, setPreview] = useState<TypstDocumentPreview | null>(null);
  const [pdf, setPdf] = useState<PdfData | null>(null);
  const [error, setError] = useState("");
  const loadCallbacks = useRef({ onLoaded, onFailed });
  useEffect(() => { loadCallbacks.current = { onLoaded, onFailed }; }, [onLoaded, onFailed]);
  useEffect(() => {
    if (!visible || !sessionId || !path) return;
    const controller = new AbortController();
    const changes = new EventSource(endpoint(sessionId, { typst: "1", path, changes: "1" }));
    let retry: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let pending = false;
    const refresh = async () => {
      if (running) { pending = true; return; }
      clearTimeout(retry);
      running = true;
      try {
        const response = await fetch(endpoint(sessionId, {
          typst: "1", path, ...(revision.current ? { pdfRevision: revision.current } : {}),
        }), { signal: controller.signal, cache: "no-store" });
        const result: TypstDocumentPreview & { error?: string } = await response.json();
        if (!response.ok) throw new Error(result.error || `Preview request failed (${response.status}).`);
        if (controller.signal.aborted) return;
        setError("");
        setPreview(result);
        loadCallbacks.current.onLoaded?.(result.sourceRevision);
        if (result.pdfBase64) {
          revision.current = result.pdfRevision;
          setPdf({ base64: result.pdfBase64, revision: result.pdfRevision ?? "" });
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          loadCallbacks.current.onFailed?.();
          setError(reason instanceof TypeError
            ? "Cannot reach the preview service. Reconnecting…"
            : reason instanceof Error ? reason.message : String(reason));
          if (reason instanceof TypeError) retry = setTimeout(() => void refresh(), 1_000);
        }
      } finally {
        running = false;
        if (pending && !controller.signal.aborted) { pending = false; void refresh(); }
      }
    };
    changes.onmessage = () => void refresh();
    changes.onerror = () => setError("Cannot reach the preview service. Reconnecting…");
    return () => { controller.abort(); clearTimeout(retry); changes.close(); };
  }, [endpoint, visible, sessionId, path, reloadRevision]);

  if (!target) return <p role="alert">The link does not name a Typst file in a DSH workspace.</p>;

  return <section className="dsh-science-typst" aria-label="Typst preview">
    <div className="dsh-science-typst-pdf-panel" aria-label="PDF">
      {!pdf && !error && !preview?.diagnostics.length && <p role="status">Compiling…</p>}
      {error ? <p role="alert">{error}</p>
        : preview?.diagnostics.length ? <pre role="alert">{preview.diagnostics.join("\n")}</pre> : null}
      {visible && pdf && <PdfPage {...actions} {...target} {...pdf} />}
    </div>
  </section>;
}
