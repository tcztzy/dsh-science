import { useCallback } from "react";
import { ArrowUp } from "lucide-react";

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
