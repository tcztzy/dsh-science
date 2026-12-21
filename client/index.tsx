import type { OnboardingForm } from "./Import";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import type { ResearchSessions } from "./research-navigation";
import type { PreviewParams } from "./research";
import type { DocumentContent, DocumentPreviewDefinition } from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";
import { CodeBlock, QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useRef, type ComponentType } from "react";
import { highlightTypst, typstHighlightStyles } from "./typst-highlight";
import { TypstFilePane, type InsertTypstQuote } from "./TypstFilePane";
import { matchTypstQuote, typstQuoteNodeId, quoteSummary } from "./typst-quote-link";
import { sessionFileAddress } from "./artifact-open";
import { registerSlot, registerStyles, registerUserText, type SlotDefinition, type UserTextMatch } from "./slots";
import styles from "./typst.css?inline";

export type DocumentRenderer = Extract<DocumentContent, { kind: "renderer" }>;

export interface DocumentBodyProps {
  resourceAddress: string;
  content: DocumentContent;
  wrap: boolean;
  scrollportRef: (node: HTMLElement | null) => void;
  inputActions: { insertQuote: InsertTypstQuote };
  useTabInfo: () => { tab: { visible: boolean } };
}

export interface ClientServices {
  documentPreviews: { register(definition: DocumentPreviewDefinition): () => void };
  sidebarRightTabs: { register(definition: object): () => void };
  sessions: ResearchSessions & { refresh(): Promise<void> };
  uiWorkspace: { openSession(id: string): void };
  configForms: { get(namespace: string): OnboardingForm | undefined };
}

export interface TypstClientContext {
  effect(register: () => (() => void) | void, label: string): void;
  inject<K extends keyof ClientServices>(names: K[], apply: (scope: TypstClientContext & Pick<ClientServices, K>) => void): void;
  get?<T>(name: string): T | undefined;
  uiConversation: {
    userText: { register(rule: { id: string; order: number; match: UserTextMatch<unknown> }): () => void };
  };
  sidebarRight: {
    mounted: ObservableSnapshot<string | undefined>;
    openTabIn(session: string, kind: string, options?: { params: PreviewParams }): void;
    openResourceIn(sessionId: string, address: string, options?: { params: { line: number } }): void;
  };
  slots: {
    inject(name: string, register: () => () => void): () => void;
    register<P>(definition: SlotDefinition, component: ComponentType<P>): () => void;
  };
}

export function registerSourceFile(
  scope: TypstClientContext & Pick<ClientServices, "documentPreviews">, language: "typst" | "pdb", extensions: string[], Preview: ComponentType<DocumentBodyProps>,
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

export function registerTypst(ctx: TypstClientContext): void {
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
  ctx.inject(["documentPreviews"], scope => {
    registerSourceFile(scope, "typst", ["typ", "typst"], function TypstPreviewBody({ resourceAddress, content, inputActions, useTabInfo }) {
      const { tab } = useTabInfo();
      if (content.kind !== "renderer") return null;
      return <TypstFilePane key={resourceAddress} address={resourceAddress} visible={tab.visible}
        content={content}
        insertQuote={(text, summary) => inputActions.insertQuote(text, summary)}
        openImage={(sessionId, path) => scope.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path))} />;
    });
  });
}
