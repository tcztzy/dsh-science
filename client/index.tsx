import { registerImageQuote } from "./image";
import { registerScientificFiles } from "./scientific-files";
import { registerWordQuote } from "./word-quote";
import type { ImageQuoteConversation } from "./image-quote";
import { registerImport } from "./Import";
import { registerResearch } from "./research";
import codeStyles from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/src/client/code/CodeBody.module.css?inline";
import pdfStyles from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/src/client/pdf/PdfBody.module.css?inline";
import { QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { typstHighlightStyles } from "./typst-highlight";
import { matchTypstQuote, typstQuoteNodeId, quoteSummary } from "./typst-quote-link";
import { sessionFileAddress } from "./artifact-open";
import { registerStyles, registerUserText, type ClientContext } from "./slots";
import styles from "./typst.css?inline";

// A label-only native summary separates display text from the Markdown payload.
// DSH 0.2.2-rc.2 always opens summary popovers; apply its plain-quote overflow
// rule to label-only summaries, without replacing the native quote renderer.
function suppressUnclippedQuoteSummary(event: Event): void {
  // React can synthesize an enter from the previous element's pointerout.
  const target = event instanceof MouseEvent && event.type === "pointerout" ? event.relatedTarget : event.target;
  if (!(target instanceof Element)) return;
  const source = target.closest("[data-composer-quote] [data-quote-preview]")
    ?.querySelector("[data-quote-preview-text]");
  if (!source || source.children.length !== 3 || source.scrollWidth > source.clientWidth) return;
  const [label, accessible, body] = Array.from(source.children);
  if (label.getAttribute("aria-hidden") === "true" && label.textContent === accessible.textContent && body.textContent === "") {
    event.stopPropagation();
    if (event instanceof MouseEvent && event.type === "pointerout" && event.target instanceof Element) {
      // Still let the previous native hover card see a leave.
      event.target.dispatchEvent(new MouseEvent("pointerout", { bubbles: true }));
    }
  }
}

export const name = "science";
export const inject = ["slots", "sidebarRight", "uiConversation", "conversation"];

export function apply(ctx: ClientContext & { conversation: ImageQuoteConversation }): void {
  registerImport(ctx);
  ctx.inject(["documentPreviews"], registerScientificFiles);
  registerImageQuote(ctx, registerResearch(ctx));
  registerWordQuote(ctx);

  registerStyles(ctx, [codeStyles, pdfStyles, styles, typstHighlightStyles].join("\n"), "science: Typst styles");
  ctx.effect(() => {
    const events = ["pointerover", "pointerout", "focusin"];
    for (const event of events) document.addEventListener(event, suppressUnclippedQuoteSummary, true);
    return () => { for (const event of events) document.removeEventListener(event, suppressUnclippedQuoteSummary, true); };
  }, "science: label-only quote hover");
  registerUserText(ctx, typstQuoteNodeId, matchTypstQuote, function SentTypstQuote({
    sessionId, node, interactive,
  }) {
    const { excerpt, path, range, note } = node.data;
    const preview = <QuotePreview text={excerpt} summary={note ? quoteSummary(excerpt, note) : undefined} />;
    if (!interactive) return preview;
    return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => {
      ctx.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path), { params: { line: range.line } });
    }}>{preview}</button>;
  });
}
