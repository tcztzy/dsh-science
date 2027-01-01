import { localized, useT } from "./locale";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { observeQuoteLayout, QuoteComment, useQuoteDismiss, useQuoteRequest } from "./QuoteComment";
import { CommentPortal, pageLocation } from "./pdf-selection";
import { sessionFileTarget } from "./artifact-open";
import { delegateSlot, type ClientContext, type DocumentBodyProps, type SlotEntry } from "./slots";
import { officeQuoteText } from "./word-quote";
import { nextNumber, useAnnotations } from "./annotations";

const native = "sidebar.right.tab.document.office.native";

// The experimental rc.1 Office client owns the connection and retained portals.
// Only observe its existing opens. Opening a second handle would replace the view.
interface FileKey { address: string; owner: string; revision: number }
interface OpenRequest extends FileKey { sessionId: string; path: string }
interface Opened {
  documentId: string; version: string; format: string;
  info: { documentType: string; rectangles: string };
}
interface Office {
  views: { getSnapshot(): readonly unknown[]; subscribe(update: () => void): () => void };
  connection: {
    open(request: OpenRequest, progress?: unknown): Promise<Opened>;
    release(id: string, state?: string): Promise<void>;
  };
}
interface Frame {
  documentId: string; failed?: string;
  event: { kind: "callback"; type: number; payload: string } | { kind: "failure" | "presentation" };
}
export interface OfficeRemote {
  officePreview: {
    events(signal: AbortSignal): AsyncIterable<Frame>;
    selection(id: string, mime: string): Promise<{ ok: false } | {
      ok: true; value: { documentId: string; text: string; failed?: string };
    }>;
  };
  $stream(options: { name: string; open(signal: AbortSignal): AsyncIterable<Frame>; ended(): Error }):
    AsyncIterable<{ value: Frame; accept(): void }> & { dispose(): Promise<void> };
}

function rectangles(value: string) {
  return value.split(";").filter(part => part.trim()).map(part => {
    const [x, y, width, height] = part.split(",").map(Number);
    return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
      ? new DOMRect(x, y, width, height) : undefined;
  });
}

// Both Writer callbacks and page bounds use twips in document coordinates.
export function wordLocations(pages: string, payload: string) {
  const selection = rectangles(payload);
  if (!selection.length || selection.includes(undefined)) return [];
  const seen = new Set<DOMRect>();
  const locations = rectangles(pages).flatMap((page, index) => {
    if (!page) return [];
    const boxes = selection.flatMap(rect => {
      if (!rect) return [];
      const left = Math.max(rect.left, page.left), top = Math.max(rect.top, page.top);
      const width = Math.min(rect.right, page.right) - left, height = Math.min(rect.bottom, page.bottom) - top;
      if (width <= 0 || height <= 0) return [];
      seen.add(rect);
      return [new DOMRect(left, top, width, height)];
    });
    return boxes.length ? [pageLocation(index + 1, page, boxes)] : [];
  });
  return seen.size === selection.length ? locations : [];
}

interface Selection { documentId: string; locations: string[]; path: string; rectangles: string }
interface Binding { opened?: Opened; selection?: Selection; path: string }
const keyOf = ({ address, owner, revision }: FileKey) => JSON.stringify([address, owner, revision]);

export function observeWord(office: Office, remote: OfficeRemote) {
  const documents = new Map<string, Binding>();
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of listeners) listener(); };
  const api = remote.officePreview;
  const original = office.connection;
  const open: typeof original.open = async (request, ...rest) => {
    const file = sessionFileTarget(request.address);
    if (!file || file.sessionId !== request.sessionId || file.path !== request.path || !/\.docx$/iu.test(file.path))
      return original.open(request, ...rest);
    const key = keyOf(request);
    const binding: Binding = { path: file.path };
    documents.set(key, binding);
    notify();
    try {
      const result = await original.open(request, ...rest);
      if (result.format === "docx" && result.info?.documentType === "text" && result.version && result.documentId)
        binding.opened = result;
      return result;
    } finally {
      if (!binding.opened && documents.get(key) === binding) documents.delete(key);
      notify();
    }
  };
  const release: typeof original.release = (id, ...rest) => {
    for (const [key, doc] of documents) if (doc.opened?.documentId === id) documents.delete(key);
    notify();
    return original.release(id, ...rest);
  };
  const connection = new Proxy(original, {
    get(target, prop) {
      if (prop === "open") return open;
      if (prop === "release") return release;
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

  const events = remote.$stream({
    name: "Science Word selection", open: signal => api.events(signal),
    ended: () => new Error("Office events ended."),
  });
  const clear = () => { documents.clear(); notify(); };
  void (async () => {
    for await (const frame of events) {
      frame.accept();
      const { documentId, failed, event } = frame.value;
      if (!failed && event.kind !== "failure" && !(event.kind === "callback" && event.type === 2)) continue;
      for (const doc of documents.values()) {
        if (!doc.opened || doc.opened.documentId !== documentId) continue;
        const locations = !failed && event.kind === "callback" ? wordLocations(doc.opened.info.rectangles, event.payload) : [];
        doc.selection = locations.length && event.kind === "callback" ? { documentId, path: doc.path, locations, rectangles:event.payload } : undefined;
        notify();
      }
    }
  })().catch(clear);
  return {
    office: { views: office.views, connection },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get: (key: string) => documents.get(key)?.selection,
    opened: (key: string) => documents.get(key)?.opened,
    dismiss(key: string, selection?: Selection) {
      const doc = documents.get(key);
      if (!selection || doc?.selection !== selection) return;
      doc.selection = undefined;
      notify();
    },
    async text(selection: Selection) {
      const result = await api.selection(selection.documentId, "text/plain;charset=utf-8");
      if (result.ok && !result.value.failed && result.value.documentId === selection.documentId)
        return result.value.text.trim();
    },
    dispose() { clear(); void events.dispose(); },
  };
}

const officeLocation = z.object({
  type: z.literal("office"), address: z.string(), version: z.string(), pages: z.string(),
  rectangles: z.string(), locations: z.array(z.string()), selected: z.string(),
});

export function WordComment({ bridge, docKey, root, signal, sessionId, address }: {
  bridge: ReturnType<typeof observeWord>; docKey: string; root: React.RefObject<HTMLDivElement | null>;
  signal: AbortSignal; sessionId: string; address: string;
}) {
  const t = useT();
  const selected = useSyncExternalStore(bridge.subscribe, () => bridge.get(docKey));
  const opened = useSyncExternalStore(bridge.subscribe, () => bridge.opened(docKey));
  const { notes, save, remove, editing, edit } = useAnnotations(sessionId);
  const editingNote = notes.find(item => item.id === editing && item.kind === "document"
    && officeLocation.safeParse(item.location).data?.address === address);
  const [comment, setComment] = useState<{id?:string;source?:string;value:string}>({value:""});
  const note = comment.id === editingNote?.id && comment.source === editingNote?.note ? comment.value : editingNote?.note ?? "";
  const setNote = (value:string) => setComment({id:editingNote?.id,source:editingNote?.note,value});
  const [dragging, setDragging] = useState(false);
  const [, refresh] = useReducer(n => n + 1, 0);
  const { run, reset, setError, ...quote } = useQuoteRequest();
  const dismiss = useCallback((reason?: "superseded") => {
    reset();
    setComment({value:""});
    bridge.dismiss(docKey, selected);
    if (reason !== "superseded") edit();
  }, [reset, bridge, docKey, selected, edit]);
  const popup = useQuoteDismiss(selected ?? editingNote, dismiss, true);
  useEffect(() => {
    const pane = root.current;
    if (!pane) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, capture: true };
    pane.addEventListener("pointerdown", event => {
      if (event.target instanceof Element && event.target.closest("[data-science-word-annotation]")) return;
      setDragging(true);
    }, options);
    const up = () => setDragging(false);
    window.addEventListener("pointerup", up, options);
    window.addEventListener("pointercancel", up, options);
    return () => controller.abort();
  }, [root]);
  useEffect(() => {
    const pane = root.current;
    if (!pane) return;
    const cleanup = observeQuoteLayout([pane], refresh, () => !signal.aborted, () => {});
    const styles = new MutationObserver(refresh);
    styles.observe(pane, {attributes:true,subtree:true,attributeFilter:["style"]});
    return () => { cleanup(); styles.disconnect(); };
  }, [root, signal]);

  const viewport = root.current?.querySelector("[data-office-viewport]");
  const layer = viewport?.querySelector("[data-office-interaction-overlay]")?.parentElement;
  const target = opened && "office:" + JSON.stringify([address, opened.version]);
  const marks = useMemo(() => notes.flatMap(item => {
    if (!opened || item.kind !== "document" || item.target !== target) return [];
    const location = officeLocation.safeParse(item.location).data;
    if (!location || location.address !== address || location.version !== opened.version || location.pages !== opened.info.rectangles
      || !location.selected || !wordLocations(location.pages,location.rectangles).length) return [];
    return [{item,location,boxes:rectangles(location.rectangles).filter((rect): rect is DOMRect => !!rect)}];
  }),[notes,opened,target,address]);
  const saved = marks.find(({item}) => item.id === editingNote?.id);
  const previousSelection = useRef(selected);
  useEffect(() => {
    const fresh = selected !== previousSelection.current;
    previousSelection.current = selected;
    if (selected && editing && (!editingNote || saved)) {
      // A fresh native selection starts a new note; only an explicitly missing location is relocated.
      if (fresh) edit(undefined);
      else bridge.dismiss(docKey,selected);
    }
  }, [selected, editing, editingNote, saved, bridge, docKey, edit]);
  useEffect(() => {
    if (!editingNote || !saved || selected || !layer) return;
    layer.querySelector(`[data-science-word-annotation="${CSS.escape(editingNote.id)}"]`)?.scrollIntoView({block:"center",inline:"nearest"});
  }, [editingNote, saved, selected, layer]);
  if (!opened || !viewport || !layer || signal.aborted) return null;
  const scale = Number.parseFloat(getComputedStyle(layer).getPropertyValue("--office-content-scale"));
  let lastTop = -Infinity;
  const positions = new Map<string,number>();
  for (const {item,boxes} of marks.slice().sort((a,b) => a.boxes[0].top-b.boxes[0].top)) {
    lastTop = Math.max(boxes[0].top * scale,lastTop+24);
    positions.set(item.id,lastTop);
  }
  const overlays = createPortal(<div data-science-word-annotations style={{position:"absolute",inset:0,pointerEvents:"none",zIndex:4}}>
    {marks.map(({item,boxes}) => <div key={item.id}>
      {boxes.map((box,index) => <span key={index} data-science-word-highlight={item.id} style={{position:"absolute",
        left:`calc(${box.x}px * var(--office-content-scale))`,top:`calc(${box.y}px * var(--office-content-scale))`,
        width:`calc(${box.width}px * var(--office-content-scale))`,height:`calc(${box.height}px * var(--office-content-scale))`,
        background:"rgba(250,204,21,.32)",outline:editingNote?.id===item.id ? "1px solid #a16207" : undefined}} />)}
      {Number.isFinite(scale) && <button type="button" data-science-word-annotation={item.id} aria-label={t("wordDocument.editAnnotation", { number: item.number })}
        title={item.note || item.label} style={{position:"absolute",left:0,top:positions.get(item.id),pointerEvents:"auto",
          minWidth:22,height:22,borderRadius:11,border:"1px solid #a16207",background:"#fef08a",color:"#713f12",cursor:"pointer"}}
        onClick={event => { event.stopPropagation(); bridge.dismiss(docKey,selected); edit(item.id); }}>{item.number}</button>}
    </div>)}
  </div>,layer);
  if (!selected && !editingNote || dragging) return overlays;
  if (!selected && !saved) return <>{overlays}<p role="alert">{t("wordDocument.revisionOrLayoutChanged")}</p></>;
  const bounds = viewport.getBoundingClientRect();
  const candidates = selected ? viewport.querySelectorAll("[data-office-selection]")
    : layer.querySelectorAll(`[data-science-word-highlight="${CSS.escape(editingNote!.id)}"]`);
  const anchor = Array.from(candidates, mark => mark.getBoundingClientRect())
    .find(r => r.bottom > bounds.top && r.top < bounds.bottom && r.right > bounds.left && r.left < bounds.right);
  if (!anchor) return overlays;
  return <>{overlays}<CommentPortal preview={viewport} viewport={bounds} anchor={anchor} popup={popup}>
    <QuoteComment {...quote} label={t("wordDocument.annotation")} selection={selected ?? editingNote} note={note} onChange={setNote}
      onCancel={dismiss} onDelete={editingNote ? () => void run(async () => { remove(editingNote.id); dismiss(); }) : undefined}
      onSubmit={() => void run(async cancel => {
        const current = () => !signal.aborted && !cancel.aborted && viewport.isConnected && bridge.get(docKey) === selected
          && bridge.opened(docKey) === opened;
        if (!current()) return;
        const text = selected ? await bridge.text(selected) : saved?.location.selected;
        if (!current()) return;
        if (!text) return setError(["wordDocument.reselectText"]);
        const path = sessionFileTarget(address)!.path;
        const location = selected ? {type:"office" as const,address,version:opened.version,pages:opened.info.rectangles,
          rectangles:selected.rectangles,locations:selected.locations,selected:text} : saved!.location;
        const number = editingNote && editingNote.target === target ? editingNote.number : nextNumber(notes,target!);
        save({id:editingNote?.id ?? crypto.randomUUID(),kind:"document",target:target!,number,note:note.trim(),
          label:`Word: ${text}`,text:officeQuoteText(path,location.locations,text,note)
            + `\nSource address: ${address}\nDocument version: ${opened.version}\nAnnotation: ${number}`,location});
        dismiss();
      })} />
  </CommentPortal></>;
}

function install(ctx: ClientContext, base: SlotEntry, remote: OfficeRemote) {
  const { component, locale, store, inject } = base;
  if (locale !== "desktopOffice" || !store || typeof inject !== "function" ||
      typeof component !== "function" || (base.options.priority ?? 0) !== 0) return;
  const office = (inject() as { office?: Office })?.office;
  if (typeof office?.views?.getSnapshot !== "function" || typeof office.views.subscribe !== "function" ||
      typeof office.connection?.open !== "function" || typeof office.connection.release !== "function") return;
  const Preview = component as ComponentType<DocumentBodyProps & { office: Office }>;
  let dispose: (() => void) | undefined;
  const mount = () => {
    // Swapping a connection under an already retained body would reopen its document.
    if (dispose || office.views.getSnapshot().length) return;
    const bridge = observeWord(office, remote);
    function Delegate(props: DocumentBodyProps) {
      const { tab } = props.useTabInfo();
      const root = useRef<HTMLDivElement>(null);
      const { resourceAddress: address, content } = props;
      const file = sessionFileTarget(address);
      const key = content.kind === "renderer" && /\.docx$/iu.test(address) && tab.visible &&
        keyOf({ address, owner: tab.id, revision: content.revision });
      return <div style={{ height: "100%", minHeight: 0 }} ref={root}>
        <Preview {...props} office={bridge.office} />
        {key && file && <WordComment key={key} root={root} bridge={bridge} docKey={key} sessionId={file.sessionId} address={address} signal={tab.signal} />}
      </div>;
    }
    const remove = ctx.slots.register({ name: native, priority: -1, locale, store }, localized(ctx, Delegate));
    dispose = () => { remove(); bridge.dispose(); };
  };
  mount();
  const unsubscribe = dispose ? undefined : office.views.subscribe(mount);
  return () => { unsubscribe?.(); dispose?.(); };
}

export function registerNativeWord(ctx: ClientContext) {
  ctx.inject(["remote", "remote:officePreview"], scope => {
    const { remote } = scope;
    if (typeof remote.$stream !== "function" || typeof remote.officePreview?.events !== "function" ||
        typeof remote.officePreview.selection !== "function") return;
    delegateSlot(scope, native, () => {
      const others = scope.slots.entries(native).filter(entry => entry.module !== "@tcztzy/dsh-science");
      const [base] = others;
      if (others.length === 1 && base.module === "@deepseek-ai/dsh-client-ui-office-frame-forwarding") return base;
    }, base => install(scope, base, remote));
  });
}
