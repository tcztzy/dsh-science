// @vitest-environment happy-dom
import { createSnapshotStore } from "@deepseek-ai/dsh-client-store";
import { act } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { render, button } from "./render";
import { DesktopImportNotice } from "../client/Import";

const fetcher = vi.fn<typeof fetch>();
const open = vi.fn<() => Promise<void>>();
function notice(step = "done") {
  const form = createSnapshotStore({ status: "ready" as const, value: { step } });
  return render(<DesktopImportNotice form={form} open={open} />);
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.stubGlobal("fetch", fetcher);
});

it("does not probe while native setup or its overlay is active", async () => {
  const unmount = await notice("welcome");
  unmount();
  const root = document.body.appendChild(document.createElement("div"));
  root.id = "root";
  root.setAttribute("inert", "");
  await notice();
  expect(fetcher).not.toHaveBeenCalled();
  root.remove();
});

it("does not show or mark a notification when nothing can be imported", async () => {
  fetcher.mockResolvedValueOnce(Response.json({available:false}));
  await notice();
  expect(fetcher).toHaveBeenCalledOnce();
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(localStorage.length).toBe(0);
});

it.each([
  ["Not now", undefined],
  ["Import conversations", "Import conversations"],
])("offers the dialog only once and waits for a choice: %s", async (choice, title) => {
  fetcher.mockResolvedValueOnce(Response.json({available:true}))
    .mockResolvedValueOnce(Response.json({conversations:[],workspaces:[]}));
  const unmount = await notice();
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(new URL("/api/dsh-science/import?availability=true", document.baseURI),
    expect.objectContaining({ credentials:"same-origin" }));
  expect(document.querySelector('[role="alert"]')?.textContent).toContain("Claude Science conversations are available");
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  await act(async () => button(choice).click());
  expect(document.querySelector('[role="alert"]')).toBeNull();
  expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe(title);
  expect(open).not.toHaveBeenCalled();
  unmount();
  fetcher.mockClear();
  await notice();
  expect(fetcher).not.toHaveBeenCalled();
});
