import { localized, type LocaleService, type Translate } from "./locale";
import type { ComponentType, ReactNode } from "react";
import type { OnboardingForm, ImportRemote } from "./Import";
import type { RenderFactory, PreviewParams } from "./research";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import type { ResearchSessions } from "./research-navigation";
import type { DocumentContent, DocumentPreviewDefinition } from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";

export type DocumentRenderer = Extract<DocumentContent, { kind: "renderer" }>;

export interface DocumentBodyProps {
  resourceAddress: string;
  content: DocumentContent;
  wrap: boolean;
  scrollportRef: (node: HTMLElement | null, navigation?: {revealLine(line:number):void;restoreScroll(top:number):void}) => void;
  renderFactorySlot: (name:string, props:object, options?:{fallback:ReactNode})=>ReactNode;
  useTabInfo: () => { tab: {
    id: string; signal: AbortSignal; visible: boolean;
    navigation: { revision: number; params?: { line?: number } };
    actions: { openResource(address: string, options: { params: { line: number } }): void };
  } };
}

export interface ClientServices {
  remote: import("./native-word").OfficeRemote & ImportRemote;
  "remote:officePreview": unknown;
  "remote:workspace": unknown;
  documentPreviews: { register(definition: DocumentPreviewDefinition): () => void };
  sidebarRightTabs: { register(definition: object): () => void };
  sessions: ResearchSessions & { refresh(): Promise<void> };
  uiWorkspace: { openSession(id: string): void };
  configForms: { get(namespace: string): OnboardingForm | undefined };
}

export interface ClientContext {
  locale: LocaleService;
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
    inject(name: string, register: () => () => void): () => void;
    entries(name: string): readonly SlotEntry[];
    entriesOfSlot(name: string): readonly SlotEntry[];
    subscribe(name: string, listener: () => void): () => void;
    register<P>(definition: SlotDefinition, component: ComponentType<P>): () => void;
  };
}

interface SlotDefinition {
  name: string;
  key?: string;
  id?: string;
  order?: number;
  priority?: number;
  store?: unknown;
  inject?: () => unknown;
  locale?: string;
}

export interface SlotEntry extends Pick<SlotDefinition, "store" | "inject" | "locale"> {
  module?: string;
  options: Pick<SlotDefinition, "key" | "priority">;
  component: ComponentType<DocumentBodyProps>;
}

/** A slot can be declared before the host installs its implementation. */
export function delegateSlot(ctx: ClientContext, name: string, find: () => SlotEntry | undefined,
  register: (entry: SlotEntry) => (() => void) | undefined) {
  ctx.effect(() => ctx.slots.inject(name, () => {
    let current: SlotEntry | undefined;
    let release: (() => void) | undefined;
    const sync = () => {
      const next = find();
      if (current === next) return;
      current = next;
      release?.();
      release = next && register(next);
    };
    sync();
    const unsubscribe = ctx.slots.subscribe(name, sync);
    return () => { unsubscribe(); release?.(); };
  }), "science: delegate " + name);
}

export function registerSlot<P extends object>(ctx: ClientContext, slot: SlotDefinition, component: ComponentType<P>) {
  ctx.slots.inject(slot.name, () => ctx.slots.register({ locale: "science", ...slot }, localized(ctx, component)));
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

export function codeLabels(t: Translate, codeLabel: string) {
  return { copyLabel: t("copy"), copiedLabel: t("copied"), toolbarLabels: {
    codeLabel, wrapLabel: t("codeBlock.wrap"), unwrapLabel: t("codeBlock.unwrap"),
  } };
}

export function registerStyles(ctx: ClientContext, css: string, label: string) {
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, label);
}
