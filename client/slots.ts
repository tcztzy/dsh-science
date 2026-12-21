import type { ComponentType } from "react";
import type { OnboardingForm } from "./Import";
import type { RenderFactory, PreviewParams } from "./research";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import type { ResearchSessions } from "./research-navigation";
import type { DocumentContent, DocumentPreviewDefinition } from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";
import type { InsertTypstQuote } from "./TypstFilePane";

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

export interface ClientContext {
  effect(register: () => (() => void) | void, label: string): void;
  inject<K extends keyof ClientServices>(names: K[], apply: (scope: ClientContext & Pick<ClientServices, K>) => void): void;
  get?<T>(name: string): T | undefined;
  uiConversation: {
    userText: { register(rule: { id: string; order: number; match: UserTextMatch<unknown> }): void };
  };
  sidebarRight: {
    mounted: ObservableSnapshot<string | undefined>;
    openTabIn(session: string, kind: string, options?: { params: PreviewParams }): void;
    openResourceIn(sessionId: string, address: string, options?: { params: { line: number } }): void;
  };
  slots: {
    inject(name: string, register: () => () => void): void;
    register<P>(definition: SlotDefinition, component: ComponentType<P>): () => void;
  };
}

interface SlotDefinition {
  name: string;
  key?: string;
  id?: string;
  order?: number;
  priority?: number;
}

export function registerSlot<P>(ctx: ClientContext, slot: SlotDefinition, component: ComponentType<P>) {
  ctx.slots.inject(slot.name, () => ctx.slots.register(slot, component));
}

type UserTextMatch<T> = (text: string, from: number) => { id: string; start: number; end: number; data: T } | undefined;

export function registerUserText<T>(
  ctx: ClientContext, id: string, match: UserTextMatch<T>,
  component: ComponentType<{ node: { data: T }; sessionId: string; interactive: boolean; renderFactorySlot: RenderFactory }>,
) {
  // Exact Science references take precedence over DSH's generic blockquote rule.
  ctx.uiConversation.userText.register({ id, order: -11, match });
  registerSlot(ctx, { name: "conversation.user.text.node", key: id }, component);
}

export function codeLabels(codeLabel: string, wrapLabel = "Wrap lines", unwrapLabel = "Unwrap lines") {
  return { copyLabel: "Copy", copiedLabel: "Copied", toolbarLabels: { codeLabel, wrapLabel, unwrapLabel } };
}

export function registerStyles(ctx: ClientContext, css: string, label: string) {
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, label);
}
