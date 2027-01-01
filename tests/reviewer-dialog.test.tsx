// @vitest-environment happy-dom
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render, button, locale } from "./render";
import { Reviewer } from "../client/Reviewer";
import { reviewerBackends } from "../src/reviewer-settings";

const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  fetcher.mockReset();
  vi.stubGlobal("fetch", fetcher);
});

it("localizes the backend explanation but preserves identical text from a review run", async () => {
  locale.setLocale("zh");
  const error = "Native Review Sessions require the DSH agents.create service.";
  fetcher.mockResolvedValueOnce(Response.json({
    backends: reviewerBackends(), settings: { backend: "spawn" },
    runs: [{ id: "run", time: "2026-01-01T00:00:00Z", backend: "spawn", status: "error", error }],
  }));
  await render(<Reviewer session="session" close={vi.fn()} />);
  expect(document.body.textContent).toContain("原生评阅会话需要 DSH agents.create 服务。");
  expect(document.querySelector('details [role="alert"]')?.textContent).toBe(error);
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
    settings: { backend: "spawn", model: { provider: "provider", model: "model" } },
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
    settings: { backend:"spawn" },
  })));
  expect(document.body.textContent).toContain("DSH's model directory is unavailable.");
  expect(document.querySelector('[aria-label="Reviewer model"]')?.textContent).toContain("Use the session model");
  expect(document.body.textContent).not.toContain("Automatic review interval");
  expect(button("Request review").disabled).toBe(false);
  act(() => button("Close").click());
  expect(close).toHaveBeenCalledOnce();
});

it("leaves native questions unobscured and opens the actual Review Session", async () => {
  fetcher.mockResolvedValueOnce(Response.json({
    backends:[{id:"spawn",label:"DSH",status:"ready"}],settings:{backend:"spawn"},
  }));
  const pending=Promise.withResolvers<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  const close=vi.fn();const openSession=vi.fn().mockResolvedValue(undefined);
  await render(<Reviewer session="session" close={close} openSession={openSession} />);
  await act(async()=>button("Request review").click());
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await act(async()=>pending.resolve(Response.json({run:{id:"run",childId:"native-review-session"}})));
  expect(openSession).toHaveBeenCalledWith("native-review-session");
  expect(close).toHaveBeenCalledOnce();
});

it("closes a cancelled native selection without opening a session", async () => {
  fetcher.mockResolvedValueOnce(Response.json({backends:[{id:"spawn",label:"DSH",status:"ready"}],settings:{backend:"spawn"}}));
  fetcher.mockResolvedValueOnce(Response.json({run:null}));
  const close=vi.fn();const openSession=vi.fn();
  await render(<Reviewer session="session" close={close} openSession={openSession} />);
  await act(async()=>button("Request review").click());
  expect(openSession).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledOnce();
});
