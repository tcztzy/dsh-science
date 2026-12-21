import { Button, Modal } from "@deepseek-ai/dsh-client-ui-primitives";
import type { ReactElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Reviewer } from "../client/Reviewer";

const hooks = vi.hoisted(() => ({
  effect: vi.fn<(run: () => void | (() => void)) => void>(),
  snapshot: vi.fn(),
  listener: vi.fn(),
}));
vi.mock("react", async load => ({
  ...await load<typeof import("react")>(),
  useEffect: hooks.effect,
  useState: (value: unknown) => [value, vi.fn()],
  useSyncExternalStore: (subscribe: (listener: () => void) => () => void, read: () => unknown) => {
    const snapshot = read();
    hooks.snapshot(snapshot);
    subscribe(hooks.listener)();
    return snapshot;
  },
}));

const fetcher = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("document", {baseURI:"http://localhost/"});
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => vi.unstubAllGlobals());

it("opens Reviewer using the native DSH model directory's nested snapshot store", () => {
  const snapshot = {groups:[{id:"provider",name:"Provider",models:[{id:"model",name:"Model"}]}],failures:[]};
  const unsubscribe = vi.fn();
  const native = {store:{getSnapshot:vi.fn(() => snapshot),subscribe:vi.fn(() => unsubscribe)},
    load:vi.fn().mockResolvedValue(snapshot)};
  const directoryFor = vi.fn(() => native);
  // The installed DSH Desktop returns a controller with .store, not a flattened controller.
  const settings = Reviewer({session:"session",close:vi.fn(),source:{directoryFor}});
  expect(settings.type).toBe(Modal);
  expect(settings.props.title).toBe("Reviewer settings");
  expect(directoryFor).toHaveBeenCalledWith("session");
  expect(hooks.snapshot).toHaveBeenCalledWith(snapshot);
  expect(native.store.subscribe).toHaveBeenCalledWith(hooks.listener);
  expect(unsubscribe).toHaveBeenCalledOnce();
  hooks.effect.mock.calls[0][0]();
  expect(native.load).toHaveBeenCalledOnce();
});

it("allows opening without a model directory and only reads settings while loading", () => {
  fetcher.mockResolvedValueOnce(Response.json({backends:[],settings:{backend:"spawn",every:0}}));
  const close = vi.fn();
  const settings = Reviewer({session:"session",close}) as ReactElement<Parameters<typeof Modal>[0]>;
  expect(settings.type).toBe(Modal);
  expect(hooks.snapshot).toHaveBeenCalledWith({groups:[],failures:[]});
  const footer = settings.props.footer as ReactElement<{children: ReactElement<Parameters<typeof Button>[0]>[]}>;
  const [closeButton, requestButton] = footer.props.children;
  expect(requestButton.props.disabled).toBe(true);
  const dispose = hooks.effect.mock.calls[1][0]();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher).toHaveBeenCalledWith("http://localhost/api/dsh-science/reviewer?sessionId=session",{signal:expect.any(AbortSignal)});
  closeButton.props.onClick?.({} as Parameters<NonNullable<Parameters<typeof Button>[0]["onClick"]>>[0]);
  expect(close).toHaveBeenCalledOnce();
  dispose?.();
});
