import { useT, displayError, errorText, type DisplayError } from "./locale";
import { QuoteComment, useQuoteDismiss, useQuoteRequest } from "./QuoteComment";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { PdfAnnotations, PdfComment, pdfLocation, readPdfSelection, selectedTextNodes, trackSelection, type PdfSelection } from "./pdf-selection";
import type { TypstDocumentPreview } from "@tcztzy/dsh-science/contracts";
import { typstQuoteMarkdown } from "./typst-quote-link";
import { imagePointAt, type ImagePoint } from "./image-quote";
import { fetchJson, post, scienceEndpoint } from "./science-api";
import type { TypstQuoteLocation as QuoteLocation } from "../src/typst-preview";
import type { DocumentRenderer } from "./slots";
import { sessionFileAddress, sessionFileTarget } from "./artifact-open";
import { nextNumber, useAnnotations, type Annotation } from "./annotations";

const endpoint = (session: string, params: Record<string, string>) => scienceEndpoint("typst", session, params);

interface PdfPoint {
  page: number;
  revision: string;
  point: ImagePoint;
  geometry: { width: number; height: number };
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

// The text layer excludes the native page's side borders. PDF.js scales
// points to CSS pixels before rounding the physical page box to whole pixels.
function pdfPoint(layer: Element, x: number, y: number, revision: string): PdfPoint | undefined {
  const page = Number(layer.closest<HTMLElement>(".page")?.dataset.pageNumber);
  const bounds = layer.getBoundingClientRect();
  const style = getComputedStyle(layer);
  const scale = Number(style.getPropertyValue("--scale-factor")) * Number(style.getPropertyValue("--user-unit"));
  const point = imagePointAt(x, y, bounds);
  if (!point || !Number.isSafeInteger(page) || page < 1 || !(scale > 0)) return;
  return { point, page, revision, geometry: { width: bounds.width / scale, height: bounds.height / scale } };
}

interface TypstActions {
  renderPdf: (data: Uint8Array<ArrayBuffer>) => ReactNode;
  openImage: (sessionId: string, path: string) => void;
}

interface PdfData { data: Uint8Array<ArrayBuffer>; revision: string; sourceRevision:string | null }

function PdfPreview({ pdf, renderPdf, sessionId, path, openImage }: TypstActions & {
  sessionId: string; path: string; pdf: PdfData;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const address = sessionFileAddress(sessionId,path);
  const {notes,editing,edit,save,remove} = useAnnotations(sessionId);
  const [active,setActive] = useState<Annotation>();
  const imageLookup = useQuoteRequest();
  const { pending: imagePending, reset: resetImage } = imageLookup;
  const [storedAnnotation, setAnnotation] = useState<(PdfSelection & { pdf: PdfData; origin?:PdfPoint }) | null>(null);
  const [note, setNote] = useState("");
  const { pending, reset, run, setError, ...quote } = useQuoteRequest();
  const annotation = storedAnnotation && (!active || editing === active.id) ? storedAnnotation : null;
  // Keep the exact displayed bytes until the comment is dismissed.
  const displayed = annotation?.pdf ?? pdf;
  const target = `typst:${JSON.stringify([address,displayed.revision,displayed.sourceRevision])}`;

  const dismissAnnotation = useCallback((reason?: "superseded") => {
    reset();
    setAnnotation(null);
    setActive(undefined);
    setNote("");
    if (reason !== "superseded") edit();
    const selection = document.getSelection();
    if (selection?.anchorNode && host.current?.contains(selection.anchorNode)) selection.removeAllRanges();
  }, [reset,edit,setAnnotation,setActive,setNote]);

  useEffect(() => {
    const pane = host.current;
    if (!pane) return;
    const { signal, begin, update, dispose } = trackSelection(surface => {
      const selected = readPdfSelection(surface);
      const first = selected?.pages[0];
      const start = first && quoteStart(first.range);
      const point = start && pdfPoint(first.layer, start.x, start.y, displayed.revision);
      if (!selected || !point) return dismissAnnotation();
      reset();
      if (imagePending.current) resetImage();
      edit(); setActive(undefined);
      setAnnotation({ ...selected, origin:point, pdf: displayed });
    });
    pane.addEventListener("pointerdown", event => {
      if (event.button === 0) begin(event.pointerId, pane);
    }, { signal });
    window.addEventListener("keyup", event => {
      if (!event.shiftKey && event.key !== "Shift") return;
      const focus = document.getSelection()?.focusNode;
      if (focus && pane.contains(focus)) update(pane);
    }, { capture: true, signal });
    return dispose;
  }, [displayed, dismissAnnotation, reset, imagePending, resetImage,edit]);

  const quoteTools = useQuoteDismiss(annotation, dismissAnnotation);

  async function locate({ page, revision, point, geometry }: PdfPoint, signal: AbortSignal, text?: string) {
    const image = text === undefined;
    const result = await fetchJson<{ locations?: QuoteLocation[]; path?: string | null }>(
      endpoint(sessionId, image ? { typstImage: "1" } : { typstQuote: "1" }),
      post({ path, text, page, pdfRevision: revision, ...point, geometry }, signal),
      image ? "typstPreview.cannotLocateImage" : "typstPreview.cannotLocateSource",
    );
    if (image && !signal.aborted && result.path) openImage(sessionId, result.path);
    return result.locations ?? [];
  }

  function addQuote() {
    if (!annotation || pending.current) return;
    if (annotation.pdf.revision !== pdf.revision || annotation.pdf.sourceRevision !== pdf.sourceRevision) {
      return setError(["documentPreview.changedWhileWriting"]);
    }
    void run(async signal => {
      const { text } = annotation;
      const savedSource = active?.location as {source?:QuoteLocation} | undefined;
      const source = savedSource?.source;
      if (active && (!source || typeof source.path !== "string" ||
        ![source.line,source.column,source.endLine,source.endColumn].every(value => Number.isSafeInteger(value) && value > 0)))
        return setError(["typstPreview.cannotVerifySourceRange"]);
      const locations = source ? [source] : annotation.origin ? await locate(annotation.origin, signal, text) : [];
      if (signal.aborted) return;
      if (locations.length !== 1) {
        return setError(["typstPreview.cannotMapSelectionToSource"]);
      }
      const comment = note.trim();
      const number = active?.number ?? nextNumber(notes,target);
      save({id:active?.id ?? crypto.randomUUID(),kind:"document",target,number,note:comment,label:text,
        text:`Annotation ${number}\n` + typstQuoteMarkdown(locations[0],text,comment),
        location:{...pdfLocation(annotation,address,pdf.revision),source:locations[0],sourceRevision:annotation.pdf.sourceRevision,line:locations[0].line}});
      dismissAnnotation();
    });
  }

  useEffect(resetImage, [pdf.revision, resetImage]);
  const requested = notes.find(item => item.id === editing);
  const requestedLocation = requested?.location as {address?:string} | undefined;
  const revisionError = requested?.kind === "document" && requestedLocation?.address === address && requested.target !== target
    ? t("documentPreview.revisionChanged") : "";
  const editAnnotation = useCallback((item:Annotation,selected:PdfSelection) => {
    reset(); edit(item.id); setActive(item); setNote(item.note); setAnnotation({...selected,pdf});
  },[edit,pdf,reset,setActive,setNote,setAnnotation]);

  function openImageAt(event: React.MouseEvent<HTMLDivElement>) {
    const target = event.target;
    if (annotation || !(target instanceof Element) || target.closest("span, br")) return;
    const layer = target.closest("[data-pdf-preview] .page")?.querySelector(".textLayer");
    const point = layer && pdfPoint(layer, event.clientX, event.clientY, pdf.revision);
    if (!point) return;
    resetImage();
    void imageLookup.run(signal => locate(point, signal));
  }

  return <>
    {imageLookup.error && <p role="alert">{errorText(t, imageLookup.error)}</p>}
    <div ref={host} className="dsh-science-typst-pdf-panel" onDoubleClick={openImageAt}>
      {renderPdf(displayed.data)}
    </div>
    <PdfAnnotations preview={host} target={target} notes={notes} editing={editing} onOpen={editAnnotation} onError={setError} />
    {!annotation && (revisionError || quote.error) && <p role="alert">{errorText(t, revisionError || quote.error)}</p>}
    {annotation && <PdfComment selected={annotation} popup={quoteTools} dismiss={dismissAnnotation}>
      <QuoteComment {...quote} label={t("documentPreview.annotation")} selection={annotation} note={note}
        onChange={setNote} onSubmit={addQuote} onCancel={dismissAnnotation}
        onDelete={active ? () => {
          try { remove(active.id); dismissAnnotation(); } catch (reason) { setError(displayError(reason)); }
        } : undefined} />
    </PdfComment>}
  </>;
}

export function TypstFilePane({ address, visible, content, ...actions }: TypstActions & {
  address: string; visible: boolean; content: DocumentRenderer;
}) {
  const t = useT();
  const file = sessionFileTarget(address);
  const target = file && /\.(?:typ|typst)$/iu.test(file.path) ? file : undefined;
  const { sessionId, path } = target ?? {};
  const revision = useRef<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<string[]>([]);
  const [pdf, setPdf] = useState<PdfData | null>(null);
  const [error, setError] = useState<DisplayError>("");
  const renderer = useRef(content);
  useEffect(() => { renderer.current = content; }, [content]);
  useEffect(() => {
    if (!visible || !sessionId || !path) return;
    const reconnecting: DisplayError = ["typstPreview.reconnecting"];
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
        if (controller.signal.aborted) return;
        if (!response.ok) {
          renderer.current.failed();
          setError(result.error || ["typstPreview.requestFailed", { status: response.status }]);
          return;
        }
        setError("");
        setDiagnostics(result.diagnostics);
        renderer.current.loaded(result.sourceRevision);
        if (result.pdfBase64 && result.pdfRevision && revision.current !== result.pdfRevision) {
          const binary = atob(result.pdfBase64);
          const data = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
          revision.current = result.pdfRevision;
          setPdf({ data, revision: result.pdfRevision,sourceRevision:result.pdfSourceRevision });
        } else if (result.pdfRevision && result.pdfSourceRevision) {
          setPdf(current => current && current.revision === result.pdfRevision && current.sourceRevision !== result.pdfSourceRevision
            ? {...current,sourceRevision:result.pdfSourceRevision} : current);
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          renderer.current.failed();
          setError(reason instanceof TypeError ? reconnecting : displayError(reason));
          if (reason instanceof TypeError) retry = setTimeout(() => void refresh(), 1_000);
        }
      } finally {
        running = false;
        if (pending && !controller.signal.aborted) { pending = false; void refresh(); }
      }
    };
    changes.onmessage = () => void refresh();
    changes.onerror = () => setError(reconnecting);
    return () => { controller.abort(); clearTimeout(retry); changes.close(); };
  }, [visible, sessionId, path, content.revision]);

  if (!target) return <p role="alert">{t("typstPreview.invalidLink")}</p>;

  return <section className="dsh-science-typst" aria-label={t("typstPreview.title")}>
    {!pdf && !error && !diagnostics.length && <p role="status">{t("typstPreview.compiling")}</p>}
    {error ? <p role="alert">{errorText(t, error)}</p>
      : diagnostics.length ? <pre role="alert">{diagnostics.join("\n")}</pre> : null}
    {visible && pdf && <PdfPreview {...actions} {...target} pdf={pdf} />}
  </section>;
}
