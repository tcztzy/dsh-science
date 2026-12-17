import { CodeBlock, QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useRef, type ComponentType } from "react";
import { highlightTypst, typstHighlightStyles } from "./typst-highlight";
import { TypstFilePane, type InsertTypstQuote, type TypstEndpoint } from "./TypstFilePane";
import { matchTypstQuote, typstQuoteNodeId, type TypstQuoteLink } from "./typst-quote-link";
import styles from "./typst.css?inline";

export type DocumentPreviewContent =
  | { kind: "renderer"; revision: number; loaded: (version: string) => void; failed: () => void }
  | { kind: "text"; text: string; eof: boolean }
  | { kind: "bytes"; data: Uint8Array };

interface TypstDocumentBodyProps {
  resourceAddress: string;
  content: DocumentPreviewContent;
  wrap: boolean;
  scrollportRef: (node: HTMLElement | null) => void;
  inputActions: { insertQuote: InsertTypstQuote };
  useTabInfo: () => { tab: { visible: boolean } };
}

interface SlotDefinition {
  name: string;
  key?: string;
  id?: string;
  order?: number;
  priority?: number;
  label?: () => string;
  inject?: (sessionId: string) => unknown;
}
export interface TypstClientContext {
  effect(register: () => (() => void) | void, label: string): void;
  inject?(names: readonly string[], apply: (scope: TypstClientContext & Required<Pick<TypstClientContext, "documentPreviews">>) => void): void;
  documentPreviews?: {
    register(definition: {
      id: string; title: () => string; extensions: readonly string[]; priority?: "builtin" | "extension";
      loading: "renderer" | "text-pages" | "bytes-complete"; sourceLines?: boolean; wrap?: boolean;
    }): () => void;
  };
  uiConversation: {
    userText: { register(rule: { id: string; order: number; match(text: string, from: number): { id: string; start: number; end: number; data: unknown } | undefined }): () => void };
  };
  sidebarRight: {
    openResourceIn(sessionId: string, address: string, options?: { params: { line: number } }): void;
  };
  slots: {
    inject(name: string, register: () => () => void): () => void;
    register<P>(definition: SlotDefinition, component: ComponentType<P>): () => void;
  };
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
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = styles + "\n" + typstHighlightStyles;
    document.head.appendChild(style);
    return () => style.remove();
  }, "science: Typst styles");
  ctx.effect(() => {
    const events = ["pointerover", "pointerout", "focusin"];
    for (const event of events) document.addEventListener(event, suppressUnclippedQuoteSummary, true);
    return () => { for (const event of events) document.removeEventListener(event, suppressUnclippedQuoteSummary, true); };
  }, "science: label-only quote hover");
  ctx.effect(() => ctx.uiConversation.userText.register({
    id: typstQuoteNodeId,
    order: -11, // Win only for exact Typst quotes, ahead of DSH's generic blockquote rule.
    match: matchTypstQuote,
  }), "science: sent Typst quote recognition");
  ctx.effect(() => ctx.slots.inject("conversation.user.text.node", () => ctx.slots.register({
    name: "conversation.user.text.node",
    key: typstQuoteNodeId,
  }, function SentTypstQuote({ sessionId, node, interactive }: {
    sessionId: string; node: { data: TypstQuoteLink }; interactive: boolean;
  }) {
    const { excerpt, path, range, note } = node.data;
    const preview = <QuotePreview text={excerpt} summary={note ? { label: excerpt, title: excerpt, detail: note, body: "" } : undefined} />;
    if (!interactive) return preview;
    return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => {
      const address = `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${path.split("/").map(encodeURIComponent).join("/")}`;
      ctx.sidebarRight.openResourceIn(sessionId, address, { params: { line: range.line } });
    }}>{preview}</button>;
  })), "science: sent Typst quote display");
  ctx.inject?.(["documentPreviews"], scope => {
    const typstPreviewId = "@tcztzy/dsh-science/typst-preview";
    const typstCodeId = "@tcztzy/dsh-science/typst-code";
    const extensions = ["typ", "typst"];
    scope.effect(() => scope.documentPreviews.register({
      id: typstPreviewId, title: () => "Preview", extensions, loading: "renderer",
    }), "science: native Typst Preview option");
    scope.effect(() => scope.documentPreviews.register({
      id: typstCodeId, title: () => "Code", extensions, loading: "text-pages", sourceLines: true, wrap: true,
    }), "science: native Typst Code option");
    scope.effect(() => scope.slots.inject("sidebar.right.tab.document", () => scope.slots.register({
      name: "sidebar.right.tab.document", key: typstPreviewId,
    }, function TypstPreviewBody({ resourceAddress, content, inputActions, useTabInfo }: TypstDocumentBodyProps) {
      const { tab } = useTabInfo();
      if (content.kind !== "renderer") return null;
      return <TypstFilePane endpoint={endpoint} key={resourceAddress} address={resourceAddress} visible={tab.visible}
        reloadRevision={content.revision} onLoaded={content.loaded} onFailed={content.failed}
        insertQuote={(text, summary) => inputActions.insertQuote(text, summary)}
        openImage={(sessionId, path) => {
          const address = `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${path.split("/").map(encodeURIComponent).join("/")}`;
          scope.sidebarRight.openResourceIn(sessionId, address);
        }} />;
    })), "science: native Typst Preview body");
    scope.effect(() => scope.slots.inject("sidebar.right.tab.document", () => scope.slots.register({
      name: "sidebar.right.tab.document", key: typstCodeId,
    }, function TypstCodeBody({ content, wrap, scrollportRef }: TypstDocumentBodyProps) {
      const source = useRef<HTMLDivElement>(null);
      const text = content.kind === "text" ? content.text : undefined;
      useEffect(() => {
        if (text && source.current) return highlightTypst(source.current);
      }, [text]);
      if (content.kind !== "text") return null;
      return <div ref={source} className="dsh-science-source-code dsh-science-typst-native-code" data-wrap={wrap}>
        <CodeBlock code={content.text} lang="typst" streaming={!content.eof} wrap={wrap} lineNumbers
          contentRef={scrollportRef} copyLabel="Copy" copiedLabel="Copied"
          toolbarLabels={{ codeLabel: "typst", wrapLabel: "Wrap lines", unwrapLabel: "Unwrap lines" }} />
      </div>;
    })), "science: native Typst Code body");
  });
}

export { TypstFilePane, pdfQuoteText, typstFileTarget } from "./TypstFilePane";
export { matchTypstQuote, parseTypstQuote, typstQuoteMarkdown, typstQuoteNodeId } from "./typst-quote-link";
