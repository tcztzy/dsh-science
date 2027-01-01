import { createContext, createElement, useContext, type ComponentType } from "react";
import type { CommonKey, LocaleRuntime } from "@deepseek-ai/dsh-client-locale/client";
import { en } from "./locales/en";
import { zh } from "./locales/zh";
import { ja } from "./locales/ja";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { de } from "./locales/de";
import { ru } from "./locales/ru";
import { pt } from "./locales/pt";

export const dictionaries = { zh, en, ja, es, fr, de, ru, pt };

export type MessageKey = keyof typeof en;
export type Translate = (key: MessageKey | CommonKey, params?: Record<string, unknown>) => string;
export type LocaleService = Pick<LocaleRuntime, "bind" | "register">;

// Keep native slots' own t, store and injection intact when they host Science children.
export const Locale = createContext<LocaleService>(null!);
export function localized<P extends object>(ctx: { locale: LocaleService }, Body: ComponentType<P>) {
  return (props: P) => createElement(Locale, { value: ctx.locale }, createElement(Body, props));
}

export function useT(): Translate;
export function useT(ns: string): (key: string, params?: Record<string, unknown>) => string;
export function useT(ns = "science") {
  return useContext(Locale).bind(ns);
}

// Only Science UI errors carry a key. Runtime diagnostics stay verbatim.
export class LocalizedError extends Error {
  readonly key: MessageKey;
  constructor(key: MessageKey) {
    super(en[key]);
    this.key = key;
  }
}

export type DisplayError = string | Parameters<Translate>;
export function displayError(reason: unknown): DisplayError {
  if (reason instanceof LocalizedError) return [reason.key];
  return reason instanceof Error ? reason.message : String(reason);
}

export function errorText(t: Translate, message: DisplayError) {
  return typeof message === "string" ? message : t(...message);
}
