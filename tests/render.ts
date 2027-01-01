import { createRequire } from "node:module";
import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, onTestFinished, vi } from "vitest";

import type { LocaleRuntime } from "@deepseek-ai/dsh-client-locale/client";
import { dictionaries, Locale } from "../client/locale";

// Load DSH's browser bundles through their normal module factories.
const require = createRequire(import.meta.url);
const modules = new Map<string, object>();
type Entry = { id: string; chunk?: string; factory: (load: (id: string) => object) => object };
vi.stubGlobal("__ModuleLoader__", {
  load({ id, chunk, factory }: Entry) {
    modules.set(chunk ? "./" + chunk : id, factory(key => modules.get(key) ?? require(key)));
  },
});
await import("@deepseek-ai/dsh-client-ui-primitives/client");
vi.mock("@deepseek-ai/dsh-client-ui-primitives", () => modules.get("@deepseek-ai/dsh-client-ui-primitives")!);
await import("@deepseek-ai/dsh-client-locale/client");
const localePlugin = modules.get("@deepseek-ai/dsh-client-locale") as typeof import("@deepseek-ai/dsh-client-locale/client");
export async function createLocale() {
  let runtime!: LocaleRuntime;
  await localePlugin.apply({
    effect: (install: () => void) => install(), emit() {}, configForms: { get() {} },
    provide: (_: string, service: LocaleRuntime) => { runtime = service; },
    slots: { installLocale() {}, inject() {} },
  } as unknown as Parameters<typeof localePlugin.apply>[0]);
  return runtime;
}

export const locale = await createLocale();
locale.register("science", dictionaries);

beforeEach(() => {
  locale.setLocale("en");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  onTestFinished(() => { vi.unstubAllGlobals(); });
});

export async function render(ui: ReactElement) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const unmount = () => {
    if (host.isConnected) act(() => root.unmount());
    host.remove();
  };
  onTestFinished(unmount);
  await act(async () => root.render(createElement(Locale, { value: locale }, ui)));
  return unmount;
}

export function button(label: string) {
  return Array.from(document.querySelectorAll("button")).find(b => b.textContent === label)!;
}
