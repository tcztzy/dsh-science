// @vitest-environment happy-dom
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render, button } from "./render";
import { Reviewer } from "../client/Reviewer";

const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal("fetch", fetcher);
});

it("tracks model directory changes while Reviewer is open and unsubscribes on close", async () => {
  const store = createSnapshotStore({
    groups: [{ id: "provider", name: "Provider", models: [{ id: "model", name: "Sample model" }] }], failures: [],
  });
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((notify: () => void) => {
    const stop = store.subscribe(notify);
    return () => { stop(); unsubscribe(); };
  });
  const native = { store: { ...store, subscribe }, load: vi.fn().mockResolvedValue(store.getSnapshot()) };
  const directoryFor = vi.fn(() => native);
  fetcher.mockResolvedValueOnce(Response.json({
    backends: [{ id: "spawn", label: "DSH", status: "ready", modelOverride: true }],
    settings: { backend: "spawn", every: 0, model: { provider: "provider", model: "model" } },
  }));
  const unmount = await render(<Reviewer session="session" close={vi.fn()} source={{directoryFor}} />);
  expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Reviewer settings");
  expect(directoryFor).toHaveBeenCalledWith("session");
  const selected = () => document.querySelector('[aria-label="Reviewer model"]')?.textContent;
  expect(selected()).toContain("Sample model");
  expect(subscribe).toHaveBeenCalledWith(expect.any(Function));
  act(() => store.update(draft => { draft.groups[0].models[0].name = "Renamed model"; }));
  expect(selected()).toContain("Renamed model");
  expect(native.load).toHaveBeenCalledOnce();
  expect(unsubscribe).not.toHaveBeenCalled();
  unmount();
  expect(unsubscribe).toHaveBeenCalledOnce();
});

it("allows opening without a model directory and only reads settings while loading", async () => {
  const pending = Promise.withResolvers<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  const close = vi.fn();
  await render(<Reviewer session="session" close={close} />);
  expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Reviewer settings");
  expect(button("Request review").disabled).toBe(true);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith(new URL("/api/dsh-science/reviewer?sessionId=session", document.baseURI).href, { signal: expect.any(AbortSignal) });
  await act(async () => pending.resolve(Response.json({
    backends: [{ id: "spawn", label:"DSH", status:"ready", modelOverride:true }],
    settings: { backend:"spawn", every:0 },
  })));
  expect(document.body.textContent).toContain("DSH’s model directory is unavailable.");
  expect(document.querySelector('[aria-label="Reviewer model"]')?.textContent).toContain("Use the session model");
  act(() => button("Close").click());
  expect(close).toHaveBeenCalledOnce();
});
