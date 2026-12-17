import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QuoteComment } from "./QuoteComment";
import { pdfQuoteText, type InsertTypstQuote } from "./TypstFilePane";
import type { TypstClientContext } from "./index";

const office = '[data-document-preview="@deepseek-ai/dsh-client-ui-sidebar-documentpreview/office"][data-textpreview-url]';
const textLayer = "[data-pdf-text]";
const scrollport = "[data-document-zoom-scrollport]";

interface PageRange { page: number; layer: Element; range: Range; }
interface WordSelection { preview: HTMLElement; path: string; pages: PageRange[]; text: string; }

function layerOf(node: Node | null) {
  return (node instanceof Element ? node : node?.parentElement)?.closest(textLayer);
}

function wordPath(preview: HTMLElement) {
  try {
    const url = new URL(preview.dataset.textpreviewUrl ?? "");
    if (url.protocol !== "dsh-resource:" || url.host !== "file") return;
    const [, kind, session, ...segments] = url.pathname.split("/");
    if (kind !== "session" || !session) return;
    const path = segments.map(part => decodeURIComponent(part)).join("/");
    if (/\.docx$/iu.test(path)) return path;
  } catch { /* Not a workspace file. */ }
}

function readSelection(preview: HTMLElement): WordSelection | undefined {
  const selected = document.getSelection();
  const path = wordPath(preview);
  if (!path || !selected?.rangeCount || selected.isCollapsed) return;
  const range = selected.getRangeAt(0);
  const start = layerOf(range.startContainer);
  const end = layerOf(range.endContainer);
  if (!start || !end || start.closest(office) !== preview || end.closest(office) !== preview) return;
  const layers = Array.from(preview.querySelectorAll(textLayer));
  const pages = layers.slice(layers.indexOf(start), layers.indexOf(end) + 1).flatMap(layer => {
    const page = Number(layer.closest("[data-pdf-page]")?.getAttribute("data-pdf-page"));
    if (!Number.isInteger(page) || page < 1) return [];
    const part = document.createRange();
    part.selectNodeContents(layer);
    if (layer === start) part.setStart(range.startContainer, range.startOffset);
    if (layer === end) part.setEnd(range.endContainer, range.endOffset);
    return pdfQuoteText(part) ? [{ page, layer, range: part }] : [];
  });
  const text = pages.map(({ range }) => pdfQuoteText(range)).join("\n");
  if (text) return { preview, path, pages, text };
}

function boxes({ layer, range }: PageRange) {
  const page = layer.getBoundingClientRect();
  // Text nodes only: fully selected wrapper elements can span an entire page.
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  const glyphs = document.createRange();
  const rects: DOMRect[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || !range.intersectsNode(node)) continue;
    glyphs.setStart(node, node === range.startContainer ? range.startOffset : 0);
    glyphs.setEnd(node, node === range.endContainer ? range.endOffset : node.textContent.length);
    for (const rect of glyphs.getClientRects()) {
      const left = Math.max(rect.left, page.left);
      const top = Math.max(rect.top, page.top);
      const right = Math.min(rect.right, page.right);
      const bottom = Math.min(rect.bottom, page.bottom);
      if (right > left && bottom > top) rects.push(new DOMRect(left, top, right - left, bottom - top));
    }
  }
  return { page, rects };
}

function pageLocations(pages: PageRange[]) {
  return pages.flatMap(item => {
    const { page, rects } = boxes(item);
    if (!page.width || !page.height || !rects.length) return [];
    const percent = (value: number) => (100 * value).toFixed(1) + "%";
    const x = (edge: number) => percent((edge - page.left) / page.width);
    const y = (edge: number) => percent((edge - page.top) / page.height);
    return [`Page ${item.page}: x=${x(Math.min(...rects.map(r => r.left)))}–${x(Math.max(...rects.map(r => r.right)))}, y=${y(Math.min(...rects.map(r => r.top)))}–${y(Math.max(...rects.map(r => r.bottom)))}`];
  });
}

function WordQuote({ sessionId, inputActions }: { sessionId: string; inputActions: { insertQuote: InsertTypstQuote } }) {
  const [selected, setSelected] = useState<WordSelection>();
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [, refresh] = useState(0);
  const popup = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let started: { id: number; preview: HTMLElement } | undefined;
    let frame = 0;
    function update(preview: HTMLElement) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = readSelection(preview);
        setSelected(next);
        setError("");
        if (!next) setNote("");
      });
    }
    function down(event: PointerEvent) {
      if (event.button !== 0 || !(event.target instanceof Element) || popup.current?.contains(event.target)) return;
      cancelAnimationFrame(frame);
      const preview = event.target.closest<HTMLElement>(office);
      const owner = preview?.closest<HTMLElement>("[data-sidebar-right-session]");
      if (preview && owner?.dataset.sidebarRightSession === sessionId && event.target.closest("[data-pdf-preview]")) {
        started = { id: event.pointerId, preview };
        // Use the native highlight during the drag; keep any unsent note.
        setSelected(undefined);
      } else {
        setSelected(undefined);
        setNote("");
      }
    }
    function up(event: PointerEvent) {
      if (event.button !== 0 || started?.id !== event.pointerId) return;
      const { preview } = started;
      started = undefined;
      update(preview);
    }
    function cancel(event: PointerEvent) { if (started?.id === event.pointerId) started = undefined; }
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
  }, [sessionId]);

  const dismiss = useCallback(() => {
    if (selected?.preview.contains(document.getSelection()?.anchorNode ?? null)) document.getSelection()?.removeAllRanges();
    setSelected(undefined);
    setNote("");
    setError("");
  }, [selected]);

  useEffect(() => {
    if (!selected) return;
    const active = () => selected.preview.isConnected && selected.preview.getClientRects().length > 0
      && selected.pages.every(({ layer, range }) => layer.isConnected && layer.contains(range.startContainer) && layer.contains(range.endContainer));
    const update = () => {
      if (active()) refresh(value => value + 1);
      else { setSelected(undefined); setNote(""); }
    };
    const menu = (event: MouseEvent) => {
      if (!popup.current || popup.current.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    };
    const key = (event: KeyboardEvent) => {
      if (!popup.current || event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      dismiss();
    };
    const size = new ResizeObserver(update);
    size.observe(selected.preview);
    for (const { layer } of selected.pages) size.observe(layer);
    const observer = new MutationObserver(update);
    observer.observe(selected.preview, { childList: true, subtree: true });
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    window.addEventListener("contextmenu", menu, true);
    window.addEventListener("keydown", key, true);
    return () => {
      size.disconnect();
      observer.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      window.removeEventListener("contextmenu", menu, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [selected, dismiss]);

  useLayoutEffect(() => {
    if (!selected) return;
    selected.preview.setAttribute("data-science-word-selection", "");
    popup.current?.querySelector("input")?.focus({ preventScroll: true });
    return () => selected.preview.removeAttribute("data-science-word-selection");
  }, [selected]);

  if (!selected) return null;
  const viewport = selected.preview.querySelector(scrollport)?.getBoundingClientRect();
  if (!viewport) return null;
  const geometry = selected.pages.map(item => ({ layer: item.layer, ...boxes(item) }));
  const anchor = geometry.flatMap(item => item.rects)
    .find(rect => rect.bottom > Math.max(0, viewport.top) && rect.top < Math.min(window.innerHeight, viewport.bottom)
      && rect.right > viewport.left && rect.left < viewport.right);
  if (!anchor) return null;
  const width = Math.min(300, viewport.width - 16);
  const above = anchor.top - viewport.top >= 62;
  return <>
    {geometry.map(({ layer, page, rects }, index) => createPortal(
      <div className="dsh-science-typst-selection-mark" data-science-word-highlight aria-hidden="true">
        {rects.map((rect, i) => <div key={i} style={{
          left: `${(rect.left - page.left) / page.width * 100}%`,
          top: `${(rect.top - page.top) / page.height * 100}%`,
          width: `${rect.width / page.width * 100}%`,
          height: `${rect.height / page.height * 100}%`,
        }} />)}
      </div>, layer.parentElement!, index,
    ))}
    {createPortal(<div ref={popup} className="dsh-science-typst dsh-science-typst-selection-tools dsh-science-word-quote" data-above={above}
    style={{ width, left: Math.max(viewport.left + 8, Math.min(anchor.left, viewport.right - width - 8)),
      top: above ? anchor.top - 6 : Math.max(viewport.top + 4, anchor.bottom + 6) }}>
    <QuoteComment label="Word annotation" note={note} onChange={setNote} busy={false} error={error}
      onSubmit={() => {
        const locations = pageLocations(selected.pages);
        if (locations.length !== selected.pages.length) {
          setError("The preview changed. Select the text again.");
          return;
        }
        const comment = note.trim();
        const text = [`Word document: ${selected.path}`, ...locations.map(loc => `${loc} (from top left)`),
          `Selected text: ${selected.text}`, ...(comment ? [`Comment: ${comment}`] : [])].join("\n");
        if (inputActions.insertQuote(text, { label: selected.text, title: selected.text, detail: comment || undefined, body: "" })) dismiss();
        else setError("The DSH input is busy. Try again when the draft is editable.");
      }} />
    </div>, selected.preview.closest("dialog") ?? document.body)}
  </>;
}

export function registerWordQuote(ctx: TypstClientContext) {
  ctx.effect(() => ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
    name: "conversation.input.overlay", id: "science:word-quote",
  }, WordQuote)), "science: native Word preview quotes");
}
