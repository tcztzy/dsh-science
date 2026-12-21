import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowUp } from "lucide-react";

/** A repeated Enter must not submit twice, and a closed quote must not reach the composer. */
export function useQuoteRequest(sessionId?: string) {
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [sessionId]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
      if (!signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  return { pending, busy, error, setError, reset, run };
}

/** Right click and Escape cancel the same way across all three quote surfaces. */
export function useQuoteDismiss(
  target: object | null | undefined, popup: RefObject<HTMLElement | null>, close: () => void, visibleOnly = false,
) {
  useEffect(() => {
    if (!target) return;
    const dismiss = (event: Event) => {
      if (visibleOnly && !popup.current) return;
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
      window.removeEventListener("contextmenu", menu, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [target, popup, close, visibleOnly]);
}

export function observeQuoteLayout(elements: Element[], update: () => void, checkImage?: () => void) {
  const size = new ResizeObserver(update);
  for (const element of elements) size.observe(element);
  const mutations = new MutationObserver(checkImage ?? update);
  // A gallery can replace the clicked image itself. Word only needs its preview subtree.
  mutations.observe(checkImage ? document.body : elements[0], {
    childList: true, subtree: true, ...(checkImage && { attributes: true, attributeFilter: ["hidden", "src"] }),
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

export function QuoteComment({ label, note, onChange, onSubmit, busy, error, autoFocus = true }: {
  label: string;
  note: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  busy: boolean;
  error?: string;
  autoFocus?: boolean;
}) {
  const focus = useCallback((input: HTMLInputElement | null) => input?.focus({ preventScroll: true }), []);
  return <form aria-label={label} onSubmit={event => { event.preventDefault(); event.stopPropagation(); onSubmit(); }}>
    <div className="dsh-science-typst-comment-pill">
      <input ref={autoFocus ? focus : undefined}
        aria-label="Annotation note" placeholder="Add an optional comment…" value={note}
        onChange={event => onChange(event.currentTarget.value)}
        onKeyDown={event => {
          if (event.key !== "Enter") return;
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          event.preventDefault();
          onSubmit();
        }} />
      <button type="submit" className="dsh-science-typst-comment-send" aria-label="Add quote to chat"
        title="Add quote to chat" disabled={busy}><ArrowUp size={16} aria-hidden="true" /></button>
    </div>
    {error && <p className="dsh-science-typst-comment-error" role="alert">{error}</p>}
  </form>;
}
