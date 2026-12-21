import type { ComponentType } from "react";
import type { RenderFactory } from "./research";
import type { TypstClientContext } from "./index";

export interface SlotDefinition {
  name: string;
  key?: string;
  id?: string;
  order?: number;
  priority?: number;
  label?: () => string;
  inject?: (sessionId: string) => unknown;
}

export function registerSlot<P>(ctx: TypstClientContext, slot: SlotDefinition, component: ComponentType<P>, label: string) {
  ctx.effect(() => ctx.slots.inject(slot.name, () => ctx.slots.register(slot, component)), label);
}

export type UserTextMatch<T> = (text: string, from: number) => { id: string; start: number; end: number; data: T } | undefined;

export function registerUserText<T>(
  ctx: TypstClientContext, id: string, match: UserTextMatch<T>, label: string,
  component: ComponentType<{ node: { data: T }; sessionId: string; interactive: boolean; renderFactorySlot: RenderFactory }>,
) {
  // Exact Science references take precedence over DSH's generic blockquote rule.
  ctx.effect(() => ctx.uiConversation.userText.register({ id, order: -11, match }), label + " recognition");
  registerSlot(ctx, { name: "conversation.user.text.node", key: id }, component, label + " display");
}

export function codeLabels(codeLabel: string, wrapLabel = "Wrap lines", unwrapLabel = "Unwrap lines") {
  return { copyLabel: "Copy", copiedLabel: "Copied", toolbarLabels: { codeLabel, wrapLabel, unwrapLabel } };
}

export function registerStyles(ctx: TypstClientContext, css: string, label: string) {
  ctx.effect(() => {
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    return () => style.remove();
  }, label);
}
