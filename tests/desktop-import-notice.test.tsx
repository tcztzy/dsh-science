import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { Toast } from "@deepseek-ai/dsh-client-ui-primitives";
import { DesktopImportNotice, ImportDialog } from "../client/Import";

const hooks = vi.hoisted(() => ({
  effect: vi.fn<(run: () => void | (() => void)) => void>(),
  setPhase: vi.fn(),
  phase: "idle",
}));
vi.mock("react", async (load) => ({
  ...await load<typeof import("react")>(),
  useEffect: hooks.effect,
  useState: () => [hooks.phase,hooks.setPhase],
  useSyncExternalStore: (_: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));

const fetcher = vi.fn<typeof fetch>();
const form = { subscribe: () => () => {}, getSnapshot: vi.fn() };
const open = vi.fn<() => Promise<void>>();
const seen = new Map<string,string>();
let inert = false;
beforeEach(() => {
  vi.resetAllMocks();
  hooks.phase = "idle";
  seen.clear();
  inert = false;
  vi.stubGlobal("document", {
    baseURI:"http://localhost/",
    documentElement:{lang:"en"},
    getElementById: () => ({ hasAttribute: () => inert }),
  });
  vi.stubGlobal("localStorage", { getItem: (key: string) => seen.get(key), setItem: (key: string, value: string) => seen.set(key,value) });
  vi.stubGlobal("fetch", fetcher);
  form.getSnapshot.mockReturnValue({status:"ready",value:{step:"done"}});
});
afterEach(() => vi.unstubAllGlobals());

async function probe() {
  hooks.effect.mockClear();
  DesktopImportNotice({form,open});
  const dispose = hooks.effect.mock.calls[0][0]();
  await new Promise<void>(resolve => setImmediate(resolve));
  return dispose;
}

it("does not probe while native setup or its overlay is active", async () => {
  form.getSnapshot.mockReturnValueOnce({status:"ready",value:{step:"welcome"}});
  await probe();
  inert = true;
  await probe();
  expect(fetcher).not.toHaveBeenCalled();
});

it("does not show or mark a notification when nothing can be imported", async () => {
  fetcher.mockResolvedValueOnce(Response.json({available:false}));
  await probe();
  expect(hooks.setPhase).not.toHaveBeenCalled();
  expect(seen.size).toBe(0);
});

it("offers the existing dialog once and only after the user chooses Import", async () => {
  fetcher.mockResolvedValueOnce(Response.json({available:true}));
  await probe();
  expect(fetcher).toHaveBeenCalledWith(new URL("http://localhost/api/dsh-science/import?availability=true"), expect.objectContaining({credentials:"same-origin"}));
  expect(hooks.setPhase).toHaveBeenCalledWith("notice");
  hooks.phase = "notice";
  const notice = DesktopImportNotice({form,open}) as ReactElement<Parameters<typeof Toast>[0]>;
  expect(notice.type).toBe(Toast);
  const [importAction, declineAction] = notice.props.actions!;
  declineAction.onClick();
  expect(hooks.setPhase).toHaveBeenLastCalledWith("idle");
  expect(open).not.toHaveBeenCalled();
  importAction.onClick();
  expect(hooks.setPhase).toHaveBeenLastCalledWith("import");
  hooks.phase = "import";
  expect(DesktopImportNotice({form,open})?.type).toBe(ImportDialog);
  hooks.phase = "idle";
  await probe();
  expect(fetcher).toHaveBeenCalledOnce();
});
