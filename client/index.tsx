import { CodeBlock, QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useRef, type ComponentType } from "react";
import { highlightTypst, typstHighlightStyles } from "./typst-highlight";
import { TypstFilePane, type InsertTypstQuote, type TypstEndpoint } from "./TypstFilePane";
import { matchTypstQuote, typstQuoteNodeId, quoteSummary } from "./typst-quote-link";
import { sessionFileAddress } from "./artifact-open";
import { registerSlot, registerStyles, registerUserText, type SlotDefinition, type UserTextMatch } from "./slots";
import styles from "./typst.css?inline";

export type DocumentPreviewContent =
  | { kind: "renderer"; revision: number; loaded: (version: string) => void; failed: () => void }
  | { kind: "text"; text: string; eof: boolean }
  | { kind: "bytes"; data: Uint8Array };

export interface DocumentBodyProps {
  resourceAddress: string;
  content: DocumentPreviewContent;
  wrap: boolean;
  scrollportRef: (node: HTMLElement | null) => void;
  inputActions: { insertQuote: InsertTypstQuote };
  useTabInfo: () => { tab: { visible: boolean } };
}

export interface TypstClientContext {
  effect(register: () => (() => void) | void, label: string): void;
  inject?(names: readonly string[], apply: (scope: PreviewContext) => void): void;
  documentPreviews?: {
    register(definition: {
      id: string; title: () => string; extensions: readonly string[]; priority?: "builtin" | "extension";
      loading: "renderer" | "text-pages" | "bytes-complete"; sourceLines?: boolean; wrap?: boolean;
    }): () => void;
  };
  uiConversation: {
    userText: { register(rule: { id: string; order: number; match: UserTextMatch<unknown> }): () => void };
  };
  sidebarRight: {
    openResourceIn(sessionId: string, address: string, options?: { params: { line: number } }): void;
  };
  slots: {
    inject(name: string, register: () => () => void): () => void;
    register<P>(definition: SlotDefinition, component: ComponentType<P>): () => void;
  };
}

type PreviewContext = TypstClientContext & Required<Pick<TypstClientContext, "documentPreviews">>;

export function registerSourceFile(
  scope: PreviewContext, language: "typst" | "pdb", extensions: string[], Preview: ComponentType<DocumentBodyProps>,
) {
  const typst = language === "typst";
  const label = typst ? "science: native Typst" : "science: PDB";
  const id = "@tcztzy/dsh-science/" + language;
  const name = "sidebar.right.tab.document";
  scope.effect(() => scope.documentPreviews.register({
    id: id + "-preview", title: () => "Preview", extensions, loading: typst ? "renderer" : "bytes-complete",
  }), label + " Preview option");
  scope.effect(() => scope.documentPreviews.register({
    id: id + "-code", title: () => "Code", extensions, loading: "text-pages", ...(typst && { sourceLines: true }), wrap: true,
  }), label + " Code option");
  registerSlot(scope, { name, key: id + "-preview" }, Preview, label + " Preview body");
  registerSlot(scope, { name, key: id + "-code" }, function CodeBody({ content, wrap, scrollportRef }: DocumentBodyProps) {
    const source = useRef<HTMLDivElement>(null);
    const text = content.kind === "text" ? content.text : undefined;
    useEffect(() => {
      if (typst && text && source.current) return highlightTypst(source.current);
    }, [text]);
    if (content.kind !== "text") return null;
    const className = "dsh-science-source-code" + (typst ? " dsh-science-typst-native-code" : "");
    return <div ref={source} className={className} data-wrap={wrap}>
      <CodeBlock code={content.text} lang={typst ? "typst" : "text"} streaming={!content.eof} wrap={wrap} lineNumbers
        contentRef={scrollportRef} copyLabel="Copy" copiedLabel="Copied"
        toolbarLabels={{ codeLabel: language, wrapLabel: "Wrap lines", unwrapLabel: "Unwrap lines" }} />
    </div>;
  }, label + " Code body");
}

// A label-only native summary separates display text from the Markdown payload.
// DSH 0.2.2-rc.2 always opens summary popovers; apply its plain-quote overflow
// rule to label-only summaries, without replacing the native quote renderer.
export function suppressUnclippedQuoteSummary(event: Event): void {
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

export function registerTypst(ctx: TypstClientContext, endpoint: TypstEndpoint): void {
  registerStyles(ctx, styles + "\n" + typstHighlightStyles, "science: Typst styles");
  ctx.effect(() => {
    const events = ["pointerover", "pointerout", "focusin"];
    for (const event of events) document.addEventListener(event, suppressUnclippedQuoteSummary, true);
    return () => { for (const event of events) document.removeEventListener(event, suppressUnclippedQuoteSummary, true); };
  }, "science: label-only quote hover");
  registerUserText(ctx, typstQuoteNodeId, matchTypstQuote, "science: sent Typst quote", function SentTypstQuote({
    sessionId, node, interactive,
  }) {
    const { excerpt, path, range, note } = node.data;
    const preview = <QuotePreview text={excerpt} summary={note ? quoteSummary(excerpt, note) : undefined} />;
    if (!interactive) return preview;
    return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => {
      ctx.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path), { params: { line: range.line } });
    }}>{preview}</button>;
  });
  ctx.inject?.(["documentPreviews"], scope => {
    registerSourceFile(scope, "typst", ["typ", "typst"], function TypstPreviewBody({ resourceAddress, content, inputActions, useTabInfo }) {
      const { tab } = useTabInfo();
      if (content.kind !== "renderer") return null;
      return <TypstFilePane endpoint={endpoint} key={resourceAddress} address={resourceAddress} visible={tab.visible}
        reloadRevision={content.revision} onLoaded={content.loaded} onFailed={content.failed}
        insertQuote={(text, summary) => inputActions.insertQuote(text, summary)}
        openImage={(sessionId, path) => scope.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path))} />;
    });
  });
}

export { TypstFilePane, pdfQuoteText, typstFileTarget } from "./TypstFilePane";
export { matchTypstQuote, parseTypstQuote, typstQuoteMarkdown, typstQuoteNodeId } from "./typst-quote-link";
