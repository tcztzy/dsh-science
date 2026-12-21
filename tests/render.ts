import { createRequire } from "node:module";
import { act, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, onTestFinished, vi } from "vitest";

// The package root only exports the host plugin. Load DSH's actual browser components.
vi.mock("@deepseek-ai/dsh-client-ui-primitives", async () => {
  const require = createRequire(import.meta.url);
  const modules = new Map<string, object>();
  type Entry = { id: string; chunk?: string; factory: (load: (id: string) => object) => object };
  vi.stubGlobal("__ModuleLoader__", {
    load({ id, chunk, factory }: Entry) {
      modules.set(chunk ? "./" + chunk : id, factory(key => modules.get(key) ?? require(key)));
    },
  });
  await import("@deepseek-ai/dsh-client-ui-primitives/client");
  return modules.get("@deepseek-ai/dsh-client-ui-primitives")!;
});

beforeEach(() => {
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
  await act(async () => root.render(ui));
  return unmount;
}

export function button(label: string) {
  return Array.from(document.querySelectorAll("button")).find(b => b.textContent === label)!;
}
