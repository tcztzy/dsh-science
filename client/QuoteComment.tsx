import { useT, displayError, errorText, type DisplayError } from "./locale";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Check, Trash2, X } from "lucide-react";

/** A repeated Enter must not submit twice, and a closed quote must not reach the composer. */
export function useQuoteRequest(sessionId?: string) {
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [sessionId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<DisplayError>("");
  const reset = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
    setError("");
  }, []);
  async function run(submit: (signal: AbortSignal) => Promise<unknown>) {
    if (pending.current) return;
    pending.current = new AbortController();
    const { signal } = pending.current;
    setBusy(true);
    setError("");
    try {
      await submit(signal);
    } catch (reason) {
      if (!signal.aborted) setError(displayError(reason));
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return { pending, busy, error, setError, reset, run };
}

// Only the editor is exclusive. Switching previews keeps the newly selected draft note.
type CloseEditor = (reason?: "superseded") => void;
let activeEditor: CloseEditor | undefined;

export function useQuoteDismiss(target: object | null | undefined, close: CloseEditor, visibleOnly = false) {
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!target) return;
    activeEditor?.("superseded");
    activeEditor = close;
    const dismiss = (event: Event) => {
      if (activeEditor !== close || visibleOnly && !popup.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    const menu = (event: MouseEvent) => {
      if (!(event.target instanceof Node && popup.current?.contains(event.target))) dismiss(event);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.isComposing) dismiss(event);
    };
    window.addEventListener("contextmenu", menu, true);
    window.addEventListener("keydown", key, true);
    return () => {
      if (activeEditor === close) activeEditor = undefined;
      window.removeEventListener("contextmenu", menu, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [target, close, visibleOnly]);
  return popup;
}

export function observeQuoteLayout(elements: Element[], refresh: () => void, valid: () => boolean, close: () => void) {
  const root = elements[0];
  const image = root instanceof HTMLImageElement;
  const active = () => root.isConnected && root.getClientRects().length && valid();
  const update = () => active() ? refresh() : close();
  const size = new ResizeObserver(update);
  for (const element of elements) size.observe(element);
  const mutations = new MutationObserver(image ? () => { if (!active()) close(); } : update);
  // A gallery can replace the clicked image itself. Word only needs its preview subtree.
  mutations.observe(image ? document.body : root, {
    childList: true, subtree: true, ...(image && { attributes: true, attributeFilter: ["hidden", "src"] }),
  });
  window.addEventListener("scroll", update, true);
  window.addEventListener("resize", update);
  return () => {
    mutations.disconnect();
    size.disconnect();
    window.removeEventListener("scroll", update, true);
    window.removeEventListener("resize", update);
  };
}

export function QuoteComment({ label, note, onChange, onSubmit, onDelete, onCancel, busy = false, error, selection }: {
  label: string;
  note: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onDelete?: () => void;
  onCancel?: () => void;
  busy?: boolean;
  error?: DisplayError;
  selection?: object;
}) {
  const t = useT();
  // A new text selection can reuse the open box. Moving an image pin retains focus.
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => input.current?.focus({ preventScroll: true }), [selection]);
  return <form aria-label={label} onSubmit={event => { event.preventDefault(); event.stopPropagation(); onSubmit(); }}>
    <div className="dsh-science-typst-comment-pill">
      <input ref={input}
        aria-label={t("annotation.note")} placeholder={t("annotation.optionalComment")} value={note}
        onChange={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          onSubmit();
        }} />
      {onDelete && <button type="button" aria-label={t("annotation.delete")} title={t("annotation.delete")} disabled={busy}
        onClick={onDelete}><Trash2 size={15} aria-hidden="true" /></button>}
      {onCancel && <button type="button" aria-label={t("annotation.cancel")} title={t("annotation.cancel")}
        onClick={onCancel}><X size={15} aria-hidden="true" /></button>}
      <button type="submit" className="dsh-science-typst-comment-send" disabled={busy}
        aria-label={onDelete ? t("annotation.save") : t("annotation.addQuoteToChat")} title={onDelete ? t("annotation.save") : t("annotation.addQuoteToChat")}>
        {onDelete ? <Check size={16} aria-hidden="true" /> : <ArrowUp size={16} aria-hidden="true" />}
      </button>
    </div>
    {error && <p className="dsh-science-typst-comment-error" role="alert">{errorText(t, error)}</p>}
  </form>;
}
