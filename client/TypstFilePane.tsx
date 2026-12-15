import { QuoteComment } from "./QuoteComment";
import { Button } from "@deepseek-ai/dsh-client-ui-primitives";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { TypstDocumentPreview } from "@tcztzy/dsh-science/contracts";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { typstQuoteMarkdown } from "./typst-quote-link";

const SESSION_FILE_PREFIX = "dsh-resource://file/session/";

export function typstFileTarget(address: string) {
  try {
    if (!address.startsWith(SESSION_FILE_PREFIX)) return undefined;
    const end = address.search(/[?#]/u);
    const [owner, ...segments] = address
      .slice(SESSION_FILE_PREFIX.length, end === -1 ? undefined : end)
      .split("/");
    if (!owner || segments.length === 0) return undefined;
    const path = segments.map((segment) => decodeURIComponent(segment)).join("/");
    if (!/\.(?:typ|typst)$/iu.test(path)) return undefined;
    return { sessionId: decodeURIComponent(owner), path };
  } catch {
    // A malformed escape is not a file this tab can open.
    return undefined;
  }
}

export type TypstEndpoint = (sessionId: string, params: Record<string, string>) => string;

interface PdfPoint {
  page: number;
  revision: string;
  point: { x: number; y: number };
  geometry: { width: number; height: number };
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

interface QuoteLocation { path: string; line: number; column: number; endLine: number; endColumn: number; context: string; }

interface TypstQuoteSummary { label: string; title: string; detail?: string; body: string; }
export type InsertTypstQuote = (text: string, summary: TypstQuoteSummary) => boolean;

export function pdfQuoteText(range: Range): string {
  // PDF.js writes line endings as BR nodes. Range.toString() omits them.
  const content = range.cloneContents();
  for (const lineBreak of content.querySelectorAll("br")) lineBreak.replaceWith("\n");
  return (content.textContent ?? "").trim();
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Pick the first selected glyph, then probe inside its source-start half. */
function quoteStart(range: Range) {
  const root = range.commonAncestorContainer;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let edge: { node: Text; start: number; length: number } | undefined;
  for (let child = root.nodeType === Node.TEXT_NODE ? root : walker.nextNode(); child; child = walker.nextNode()) {
    if (!range.intersectsNode(child)) continue;
    const node = child as Text;
    const start = node === range.startContainer ? range.startOffset : 0;
    const stop = node === range.endContainer ? range.endOffset : node.length;
    for (const { index, segment } of graphemes.segment(node.data.slice(start, stop))) {
      if (!segment.trim()) continue;
      edge = { node, start: start + index, length: segment.length };
      break;
    }
    if (edge) break;
  }
  if (!edge) return;
  const probe = document.createRange();
  probe.setStart(edge.node, edge.start);
  probe.setEnd(edge.node, edge.start + edge.length);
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

function PdfPage({ base64, revision, active, locate, onAnnotate, locateImage }: {
  base64: string; revision: string; active: boolean;
  locateImage?: (point: PdfPoint, signal: AbortSignal) => Promise<void>;
  locate: (selection: PdfSelection, signal: AbortSignal) => Promise<QuoteLocation[]>;
  onAnnotate: (selection: PdfSelection, note: string, source: QuoteLocation) => boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<{ document: PDFDocumentProxy; revision: string } | null>(null);
  const [page, setPage] = useState(1);
  const [scrollTop, setScrollTop] = useState(0);
  const [width, setWidth] = useState(0);
  const [error, setError] = useState("");
  const imageLookup = useRef<AbortController | null>(null);
  const [imageError, setImageError] = useState("");
  const [annotation, setAnnotation] = useState<PdfSelection | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState("");
  const [locating, setLocating] = useState(false);
  const lookup = useRef<AbortController | null>(null);
  const quoteTools = useRef<HTMLDivElement>(null);
  const rendered = useRef<{ layer: HTMLDivElement; page: number; revision: string; paneWidth: number; width: number; height: number } | null>(null);
  const annotating = annotation !== null;
  const currentPage = pdf ? Math.min(page, pdf.document.numPages) : page;

  useLayoutEffect(() => {
    // A new selection can reuse the open box; move focus back after each drag.
    if (active && annotation) quoteTools.current?.querySelector("input")?.focus({ preventScroll: true });
  }, [active, annotation]);

  const resetLookup = useCallback(() => {
    lookup.current?.abort();
    lookup.current = null;
    setLocating(false);
    setNoteError("");
  }, []);

  const dismissAnnotation = useCallback(() => {
    resetLookup();
    setAnnotation(null);
    setNote("");
    const selection = document.getSelection();
    if (selection?.anchorNode && host.current?.contains(selection.anchorNode)) selection.removeAllRanges();
  }, [resetLookup]);

  useEffect(() => {
    const pane = host.current;
    if (!active || !pane) {
      dismissAnnotation();
      return;
    }
    const surface = pane;
    let pointer: number | undefined;
    let frame = 0;
    function readSelection() {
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
      resetLookup();
      imageLookup.current?.abort();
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
        geometry: { width: visiblePage.width, height: visiblePage.height },
      });
    }
    function readAfterRelease() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(readSelection);
    }
    function onPointerDown(event: PointerEvent) {
      if (event.button === 0) {
        cancelAnimationFrame(frame);
        pointer = event.pointerId;
      }
    }
    function onPointerUp(event: PointerEvent) {
      if (event.button !== 0 || event.pointerId !== pointer) return;
      pointer = undefined;
      // Read the final native range, never a transient range during a drag.
      readAfterRelease();
    }
    function onPointerCancel(event: PointerEvent) {
      if (event.pointerId === pointer) pointer = undefined;
    }
    function onKeyUp(event: KeyboardEvent) {
      if (!event.shiftKey && event.key !== "Shift") return;
      const focus = document.getSelection()?.focusNode;
      if (focus && surface.contains(focus)) readAfterRelease();
    }
    function onScroll() { setScrollTop(surface.scrollTop); }
    pane.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerCancel, true);
    window.addEventListener("keyup", onKeyUp, true);
    pane.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      pane.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerCancel, true);
      window.removeEventListener("keyup", onKeyUp, true);
      pane.removeEventListener("scroll", onScroll);
    };
  }, [active, dismissAnnotation, resetLookup]);

  useEffect(() => {
    if (!active || !annotation) return;
    function onContextMenu(event: MouseEvent) {
      if (event.target instanceof Node && quoteTools.current?.contains(event.target)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissAnnotation();
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismissAnnotation();
    }
    window.addEventListener("contextmenu", onContextMenu, true);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("contextmenu", onContextMenu, true);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [active, annotation, dismissAnnotation]);

  useEffect(() => () => lookup.current?.abort(), []);

  async function addQuote() {
    if (!annotation || lookup.current) return;
    if (annotation.revision !== revision) {
      setNoteError("The PDF changed while you were writing. Reselect the passage in the current preview.");
      return;
    }
    const controller = new AbortController();
    lookup.current = controller;
    setLocating(true);
    setNoteError("");
    try {
      const locations = await locate(annotation, controller.signal);
      if (controller.signal.aborted) return;
      if (locations.length !== 1) {
        setNoteError("This PDF selection could not be mapped to one exact Typst source range.");
      } else if (!onAnnotate(annotation, note.trim(), locations[0])) {
        setNoteError("The conversation is not ready for another quote. Try again.");
      } else {
        dismissAnnotation();
      }
    } catch (reason) {
      if (!controller.signal.aborted) setNoteError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (lookup.current === controller) { lookup.current = null; setLocating(false); }
    }
  }

  useEffect(() => {
    let disposed = false;
    let opened = false;
    setError("");
    let loading: PDFDocumentLoadingTask | undefined;
    void (async () => {
      const { GlobalWorkerOptions, getDocument } = await import("pdfjs-dist");
      if (disposed) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      loading = getDocument({ data: Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)) });
      const document = await loading.promise;
      if (!disposed) { opened = true; setPdf({ document, revision }); }
    })().catch((reason: unknown) => {
      if (!disposed) setError(String(reason));
    });
    return () => {
      disposed = true;
      if (!opened) void loading?.destroy().catch(() => {});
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
    let renderTask: ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]> | undefined;
    let textLayer: import("pdfjs-dist").TextLayer | undefined;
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
        rendered.current = { layer, page: currentPage, revision: pdf.revision, paneWidth: width, width: size.width, height: size.height };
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

  useEffect(() => {
    setImageError("");
    return () => { imageLookup.current?.abort(); imageLookup.current = null; };
  }, [revision, currentPage]);

  async function openImageAt(event: React.MouseEvent<HTMLDivElement>) {
    const displayed = rendered.current;
    if (!active || !locateImage || annotation || !displayed ||
        displayed.revision !== revision || displayed.page !== currentPage ||
        !(event.target instanceof Element) ||
        event.target.closest(".dsh-science-typst-sheet") !== displayed.layer.parentElement ||
        event.target.closest("span, br")) return;
    const bounds = displayed.layer.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    imageLookup.current?.abort();
    const controller = imageLookup.current = new AbortController();
    setImageError("");
    try {
      await locateImage({ page: displayed.page, revision, point: { x, y },
        geometry: { width: displayed.width, height: displayed.height } }, controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted) setImageError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (imageLookup.current === controller) imageLookup.current = null;
    }
  }

  return <>
    {error && <p role="alert">Could not display the PDF: {error}</p>}
    {imageError && <p role="alert">{imageError}</p>}
    <div ref={host} className="dsh-science-typst-page" data-annotating={!!annotation} onDoubleClick={openImageAt} />
    {active && annotation && createPortal(<div className="dsh-science-typst-selection-mark" aria-hidden="true">
      {annotation.boxes.map((box, index) => <div key={index} style={box} />)}
    </div>, annotation.sheet)}
    {active && annotation && (() => {
      const width = Math.min(300, Math.max(0, (host.current?.clientWidth ?? 0) - 16));
      return <div ref={quoteTools} className="dsh-science-typst-selection-tools" data-above={annotation.above}
        style={{
          left: `min(${annotation.x}px, max(8px, calc(100% - ${width + 8}px)))`,
          top: Math.max(annotation.above ? (noteError ? 148 : 54) : 4,
            annotation.y + annotation.scrollTop - scrollTop),
          width,
        }}>
        <QuoteComment label="PDF annotation" note={note} onChange={setNote} onSubmit={() => void addQuote()}
          busy={locating} error={noteError} autoFocus={false} />
      </div>;
    })()}
    <div className="dsh-science-typst-page-tools" role="group" aria-label="PDF pages">
      <Button type="button" size="sm" variant="toolbar" aria-label="Previous page" title="Previous page"
        disabled={!pdf || currentPage <= 1} onClick={() => { dismissAnnotation(); setPage(currentPage - 1); }}>
        <ChevronLeft size={16} aria-hidden="true" />
      </Button>
      <span>{pdf ? `${currentPage} / ${pdf.document.numPages}` : "Loading PDF…"}</span>
      <Button type="button" size="sm" variant="toolbar" aria-label="Next page" title="Next page"
        disabled={!pdf || currentPage >= pdf.document.numPages} onClick={() => { dismissAnnotation(); setPage(currentPage + 1); }}>
        <ChevronRight size={16} aria-hidden="true" />
      </Button>
    </div>
  </>;
}

export function TypstFilePane({ address, visible, insertQuote, reloadRevision, onLoaded, onFailed, endpoint, openImage }: {
  endpoint: TypstEndpoint; address: string; visible: boolean; insertQuote: InsertTypstQuote; reloadRevision?: number;
  openImage?: (sessionId: string, path: string) => void;
  onLoaded?: (version: string) => void; onFailed?: () => void;
}) {
  const target = typstFileTarget(address);
  const sessionId = target?.sessionId;
  const path = target?.path;
  const revision = useRef<string | null>(null);
  const [preview, setPreview] = useState<TypstDocumentPreview | null>(null);
  const [pdf, setPdf] = useState<{ base64: string; revision: string } | null>(null);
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

  const locate = useCallback(async ({ text, page, revision, point, geometry }: PdfSelection, signal: AbortSignal): Promise<QuoteLocation[]> => {
    if (!sessionId || !path) return [];
    const response = await fetch(endpoint(sessionId, { typstQuote: "1" }), {
      method: "POST", headers: { "Content-Type": "application/json" }, signal,
      body: JSON.stringify({ path, text, page, pdfRevision: revision, ...point, geometry }),
    });
    const result = await response.json() as { locations?: QuoteLocation[]; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not locate the Typst source.");
    return result.locations ?? [];
  }, [endpoint, sessionId, path]);

  const locateImage = async ({ page, revision, point, geometry }: PdfPoint, signal: AbortSignal) => {
    if (!sessionId || !path || !openImage) return;
    const response = await fetch(endpoint(sessionId, { typstImage: "1" }), {
      method: "POST", headers: { "Content-Type": "application/json" }, signal,
      body: JSON.stringify({ path, page, pdfRevision: revision, ...point, geometry }),
    });
    const result = await response.json() as { path?: string | null; error?: string };
    if (!response.ok) throw new Error(result.error || "Could not locate the image.");
    if (!signal.aborted && result.path) openImage(sessionId, result.path);
  };

  if (!target) return <p role="alert">The link does not name a Typst file in a DSH workspace.</p>;
  return <section className="dsh-science-typst" aria-label="Typst preview">
    <div className="dsh-science-typst-pdf-panel" aria-label="PDF">
      {!pdf && !error && !preview?.diagnostics.length && <p role="status">Compiling…</p>}
      {error ? <p role="alert">{error}</p>
        : preview?.diagnostics.length ? <pre role="alert">{preview.diagnostics.join("\n")}</pre> : null}
      {visible && pdf && <PdfPage {...pdf} active={visible} locate={locate} locateImage={openImage ? locateImage : undefined} onAnnotate={(selection, note, source) =>
        insertQuote(typstQuoteMarkdown(source, selection.text, note), {
          label: selection.text,
          title: selection.text,
          ...(note ? { detail: note } : {}),
          body: "",
        })
      } />}
    </div>
  </section>;
}
