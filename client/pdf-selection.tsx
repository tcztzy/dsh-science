import { useT, LocalizedError, type DisplayError } from "./locale";
import { useEffect, useLayoutEffect, useReducer, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { observeQuoteLayout } from "./QuoteComment";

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

const textLayer = "[data-pdf-preview] .page[data-page-number] .textLayer";
const scrollport = "[data-document-zoom-scrollport]";

interface PageRange { page: number; layer: Element; range: Range; }

function layerOf(node: Node | null) {
  return (node instanceof Element ? node : node?.parentElement)?.closest(textLayer);
}

export function readPdfSelection(preview: HTMLElement) {
  const selected = document.getSelection();
  if (!selected?.rangeCount || selected.isCollapsed) return;
  const range = selected.getRangeAt(0);
  const start = layerOf(range.startContainer);
  const end = layerOf(range.endContainer);
  if (!start || !end || !preview.contains(start) || !preview.contains(end) || start.closest("[data-pdf-preview]") !== end.closest("[data-pdf-preview]")) return;
  const layers = Array.from(preview.querySelectorAll(textLayer));
  const pages = layers.slice(layers.indexOf(start), layers.indexOf(end) + 1).flatMap(layer => {
    const page = Number(layer.closest<HTMLElement>(".page")?.dataset.pageNumber);
    if (!Number.isInteger(page) || page < 1) return [];
    const part = document.createRange();
    part.selectNodeContents(layer);
    if (layer === start) part.setStart(range.startContainer, range.startOffset);
    if (layer === end) part.setEnd(range.endContainer, range.endOffset);
    const text = pdfQuoteText(part);
    return text ? [{ page, layer, range: part, text }] : [];
  });
  const text = pages.map(page => page.text).join("\n");
  if (text) return { preview, pages, text };
}

function boxes({ layer, range }: PageRange) {
  const page = layer.getBoundingClientRect();
  // Text nodes only: fully selected wrapper elements can span an entire page.
  const glyphs = document.createRange();
  const rects: DOMRect[] = [];
  for (const { node, start, end } of selectedTextNodes(range, layer)) {
    if (!node.data.trim()) continue;
    glyphs.setStart(node, start);
    glyphs.setEnd(node, end);
    for (const rect of glyphs.getClientRects()) {
      const left = Math.max(rect.left, page.left);
      const top = Math.max(rect.top, page.top);
      const right = Math.min(rect.right, page.right);
      const bottom = Math.min(rect.bottom, page.bottom);
      if (right > left && bottom > top) rects.push(new DOMRect(left, top, right - left, bottom - top));
    }
  }
  return { layer, page, rects };
}

export function pageLocations(pages: PageRange[]) {
  return pages.flatMap(item => {
    const { page, rects } = boxes(item);
    if (!page.width || !page.height || !rects.length) return [];
    return [pageLocation(item.page, page, rects)];
  });
}

export function pageLocation(number: number, page: DOMRect, rects: DOMRect[]) {
  const percent = (value: number) => (100 * value).toFixed(1) + "%";
  const x = (edge: number) => percent((edge - page.left) / page.width);
  const y = (edge: number) => percent((edge - page.top) / page.height);
  return `Page ${number}: x=${x(Math.min(...rects.map(r => r.left)))}–${x(Math.max(...rects.map(r => r.right)))}, y=${y(Math.min(...rects.map(r => r.top)))}–${y(Math.max(...rects.map(r => r.bottom)))}`;
}

export type PdfSelection = NonNullable<ReturnType<typeof readPdfSelection>>;

export function PdfComment({ selected, popup, dismiss, children }: {
  selected: PdfSelection; popup: RefObject<HTMLDivElement | null>; dismiss: () => void; children: ReactNode;
}) {
  const { preview, pages } = selected;
  const [, refresh] = useReducer(value => value + 1, 0);
  useEffect(() => observeQuoteLayout([preview, ...pages.map(page => page.layer)], refresh,
    () => pages.every(({ layer, range }) => layer.isConnected && layer.contains(range.startContainer) && layer.contains(range.endContainer)),
    dismiss), [preview, pages, dismiss]);

  useLayoutEffect(() => {
    // PDF.js owns and may destroy the page DOM during zoom or virtualization.
    if (typeof Highlight === "undefined") return;
    const mark = CSS.highlights.get("science-pdf") ?? new Highlight();
    CSS.highlights.set("science-pdf", mark);
    for (const { range } of pages) mark.add(range);
    preview.setAttribute("data-science-pdf-selection", "");
    return () => {
      for (const { range } of pages) mark.delete(range);
      if (!mark.size) CSS.highlights.delete("science-pdf");
      preview.removeAttribute("data-science-pdf-selection");
    };
  }, [preview, pages]);

  const viewport = preview.querySelector(scrollport)?.getBoundingClientRect();
  if (!viewport) return null;
  const anchor = pages.flatMap(page => boxes(page).rects)
    .find(rect => rect.bottom > Math.max(0, viewport.top) && rect.top < Math.min(window.innerHeight, viewport.bottom)
      && rect.right > viewport.left && rect.left < viewport.right);
  if (!anchor) return null;
  return <CommentPortal {...{ preview, viewport, anchor, popup }}>{children}</CommentPortal>;
}

export function CommentPortal({ preview, viewport, anchor, popup, children }: {
  preview: Element; viewport: DOMRect; anchor: DOMRect; popup: RefObject<HTMLDivElement | null>; children: ReactNode;
}) {
  const width = Math.min(300, viewport.width - 16);
  const above = anchor.top - viewport.top >= 62;
  return createPortal(<div ref={popup} className="dsh-science-typst dsh-science-typst-selection-tools" data-above={above}
    style={{ width, left: Math.max(viewport.left + 8, Math.min(anchor.left, viewport.right - width - 8)),
      top: above ? anchor.top - 6 : Math.max(viewport.top + 4, anchor.bottom + 6) }}>
    {children}
  </div>, preview.closest("dialog") ?? document.body);
}

/** Offsets refer to PDF.js text content within the exact displayed PDF revision. */
export interface PdfLocation {
  address: string;
  revision: string;
  pages: { page: number; start: number; end: number; text: string }[];
}

export function pdfLocation(selected: PdfSelection, address: string, revision: string): PdfLocation {
  if (!selected.pages.every(({layer,range,text}) => selected.preview.contains(layer) &&
    layer.contains(range.startContainer) && layer.contains(range.endContainer) && pdfQuoteText(range) === text))
    throw new LocalizedError("documentPreview.cannotVerifyPassage");
  return { address, revision, pages: selected.pages.map(({page,layer,range,text}) => {
    const before = document.createRange();
    before.selectNodeContents(layer);
    before.setEnd(range.startContainer,range.startOffset);
    const start = before.toString().length;
    before.setEnd(range.endContainer,range.endOffset);
    return {page,start,end:before.toString().length,text};
  }) };
}

export function isPdfLocation(value: unknown): value is PdfLocation {
  if (!value || typeof value !== "object") return false;
  const location = value as PdfLocation;
  return typeof location.address === "string" && typeof location.revision === "string" && Array.isArray(location.pages) &&
    location.pages.length > 0 && location.pages.every(part => part && Number.isSafeInteger(part.page) && part.page > 0 &&
      Number.isSafeInteger(part.start) && part.start >= 0 && Number.isSafeInteger(part.end) && part.end > part.start && typeof part.text === "string");
}

export function restorePdfSelection(preview: HTMLElement, location: PdfLocation): PdfSelection | undefined {
  const pages: PdfSelection["pages"] = [];
  for (const part of location.pages) {
    const layer = preview.querySelector(`.page[data-page-number="${part.page}"] .textLayer`);
    if (!layer) return;
    const walker = document.createTreeWalker(layer,NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    let offset = 0, started = false, ended = false;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (!started && part.start < offset + node.length) {
        range.setStart(node,part.start - offset);
        started = true;
      }
      if (started && part.end <= offset + node.length) {
        range.setEnd(node,part.end - offset);
        ended = true;
        break;
      }
      offset += node.length;
    }
    if (!ended || pdfQuoteText(range) !== part.text) return;
    pages.push({page:part.page,layer,range,text:part.text});
  }
  return {preview,pages,text:pages.map(page => page.text).join("\n")};
}

export function PdfAnnotations({ preview, target, notes, editing, onOpen, onError }: {
  preview: RefObject<HTMLDivElement | null>; target: string; notes: import("./annotations").Annotation[]; editing?: string;
  onOpen: (note: import("./annotations").Annotation, selected: PdfSelection) => void; onError: (message:DisplayError) => void;
}) {
  const t = useT();
  const [, refresh] = useReducer(value => value + 1,0);
  const opened = useRef<string | undefined>(undefined);
  useEffect(() => { opened.current = undefined; },[target]);
  useEffect(() => {
    const root = preview.current;
    if (!root) return;
    refresh();
    return observeQuoteLayout([root],refresh,() => true,refresh);
  },[preview]);
  const root = preview.current;
  const saved = root ? notes.filter(note => note.kind === "document" && note.target === target && isPdfLocation(note.location))
    .map(note => ({note,selected:restorePdfSelection(root,note.location as PdfLocation)})) : [];
  useLayoutEffect(() => {
    if (typeof Highlight === "undefined" || typeof CSS === "undefined" || !CSS.highlights) return;
    const ranges = saved.flatMap(({selected}) => selected?.pages.map(page => page.range) ?? []);
    if (!ranges.length) return;
    const mark = CSS.highlights.get("science-document") ?? new Highlight();
    CSS.highlights.set("science-document",mark);
    for (const range of ranges) mark.add(range);
    return () => {
      for (const range of ranges) mark.delete(range);
      if (!mark.size) CSS.highlights.delete("science-document");
    };
  });
  useEffect(() => {
    if (!editing) { opened.current = undefined; return; }
    if (opened.current === editing) return;
    const item = saved.find(({note}) => note.id === editing);
    if (!item || !root) return;
    const location = item.note.location as PdfLocation;
    root.querySelector(`.page[data-page-number="${location.pages[0].page}"]`)?.scrollIntoView({block:"center"});
    // PDF.js can populate or replace the text layer between render and this effect.
    const selection = restorePdfSelection(root,location);
    if (!selection) {
      const layersReady = location.pages.every(page => root.querySelector(`.page[data-page-number="${page.page}"] .textLayer`)?.textContent);
      if (layersReady) onError(["documentPreview.cannotVerifyPassage"]);
      return;
    }
    opened.current = editing;
    onOpen(item.note,selection);
  });
  const positions: {left:number;top:number}[] = [];
  return <>{saved.flatMap(({note,selected}) => {
    if (!selected) return [];
    const anchor = selected.pages.flatMap(page => boxes(page).rects)[0];
    const viewport = root?.querySelector(scrollport)?.getBoundingClientRect();
    if (!anchor || !viewport || anchor.bottom < viewport.top || anchor.top > viewport.bottom) return [];
    const left = Math.max(viewport.left,Math.min(anchor.left,viewport.right - 24));
    let top = anchor.top;
    while (positions.some(position => Math.abs(position.left - left) < 24 && Math.abs(position.top - top) < 24)) top += 24;
    positions.push({left,top});
    return [createPortal(<button type="button" className="dsh-science-document-marker" aria-label={t("annotation.edit", { number: note.number })}
      style={{left,top}} onClick={() => { opened.current = note.id; onOpen(note,selected); }}>{note.number}</button>,
    root?.closest("dialog") ?? document.body,note.id)];
  })}</>;
}
