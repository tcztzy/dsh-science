import { dictionaries } from "./locale";
import { registerAnnotations } from "./annotations";
import { registerImageQuote } from "./image";
import { registerScientificFiles } from "./scientific-files";
import { registerNativeWord } from "./native-word";
import { registerWordQuote } from "./word-quote";
import type { ImageQuoteConversation } from "./image-quote";
import { registerImport } from "./Import";
import { registerResearch } from "./research";
import { QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { matchTypstQuote, typstQuoteNodeId, quoteSummary } from "./typst-quote-link";
import { fileAddressFor } from "@deepseek-ai/dsh-util-workspace-path";
import { registerStyles, registerUserText, type ClientContext, type ClientServices } from "./slots";
import styles from "./document-preview.css?inline";

export const name = "science";
export const inject = ["locale", "slots", "sidebarRight", "uiConversation", "conversation", "sessions", "inputTriggers"];

export function apply(ctx: ClientContext & { conversation: ImageQuoteConversation }): void {
  ctx.effect(() => ctx.locale.register("science", dictionaries), "science: dictionaries");
  registerAnnotations(ctx);
  registerImport(ctx);
  ctx.inject(["documentPreviews"], registerScientificFiles);
  registerImageQuote(ctx, registerResearch(ctx));
  registerWordQuote(ctx);
  registerNativeWord(ctx);

  registerStyles(ctx, styles, "science: document preview styles");
  registerUserText(ctx, typstQuoteNodeId, matchTypstQuote, function SentTypstQuote({
    sessionId, node, interactive,
  }) {
    const { excerpt, path, range, note, number } = node.data;
    const label = number ? `${number}. ${excerpt}` : excerpt;
    const preview = <QuotePreview text={label} summary={note ? quoteSummary(label, note) : undefined} />;
    if (!interactive) return preview;
    return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => {
      // Match the Files tree's absolute address while keeping the Markdown path relative.
      const cwd = ctx.get?.<ClientServices["sessions"]>("sessions")?.list.getSnapshot().byId[sessionId]?.cwd;
      ctx.sidebarRight.openResourceIn(sessionId, fileAddressFor(sessionId, cwd, path), { params: { line: range.line } });
    }}>{preview}</button>;
  });
}
