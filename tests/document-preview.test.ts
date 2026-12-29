// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { observeWord, wordLocations, type OfficeRemote } from "../client/native-word";
import { highlightTypst } from "../client/typst-language";
import type { ClientContext } from "../client/slots";

it("clips Writer selection rectangles against one-based pages, including gaps between pages", () => {
  // Real LibreOffice Kit callback for a DOCX with two paragraphs.
  expect(wordLocations("284, 284, 12240, 15840",
    "1723, 2836, 1726, 275; 1724, 1904, 9360, 275; 1723, 2180, 9361, 455; 1723, 2636, 9361, 199",
  )).toEqual(["Page 1: x=11.8%–88.2%, y=10.2%–17.8%"]);
  const pages = "10,10,100,200; 10,230,100,200";
  expect(wordLocations(pages, "20,190,80,20; 0,230,30,20")).toEqual([
    "Page 1: x=10.0%–90.0%, y=90.0%–100.0%", "Page 2: x=0.0%–20.0%, y=0.0%–10.0%",
  ]);
  expect(wordLocations(pages, "20,214,10,10")).toEqual([]);
  expect(wordLocations(pages, "EMPTY")).toEqual([]);
});

it("quotes only the native Office ID that opened the selected tab and revision", async () => {
  const open = vi.fn(async ({ owner }: { owner: string }) => ({
    documentId: owner === "a" ? "first" : "second", version: "v1", format: "docx",
    info: { documentType: "text", rectangles: "0,0,1000,1000" },
  }));
  const release = vi.fn(async () => {});
  const selection = vi.fn(async (documentId: string) => ({ ok: true as const, value: { documentId, text: "Two" } }));
  const ready = Promise.withResolvers<void>();
  const remote: OfficeRemote = {
    officePreview: { selection, async *events() {
      await ready.promise;
      yield { documentId: "second", event: { kind: "callback", type: 2, payload: "20,40,120,30" } };
    } },
    $stream: options => ({
      async *[Symbol.asyncIterator]() {
        for await (const value of options.open(new AbortController().signal)) yield { value, accept() {} };
      },
      async dispose() {},
    }),
  };
  const bridge = observeWord({ connection: { open, release }, views: { getSnapshot: () => [], subscribe: () => () => {} } }, remote);
  try {
    const doc = { address: "dsh-resource://file/session/S/same.docx", revision: 3, sessionId: "S", path: "same.docx" };
    await bridge.office.connection.open({ ...doc, owner: "a" });
    await bridge.office.connection.open({ ...doc, owner: "b" });
    ready.resolve();
    const key = JSON.stringify([doc.address, "b", 3]);
    await vi.waitFor(() => expect(bridge.get(key)).toMatchObject({ documentId: "second", path: "same.docx" }));
    expect(bridge.get(JSON.stringify([doc.address, "a", 3]))).toBeUndefined();
    expect(bridge.get(JSON.stringify([doc.address, "b", 4]))).toBeUndefined();
    expect(await bridge.text(bridge.get(key)!)).toBe("Two");
    expect(selection).toHaveBeenCalledExactlyOnceWith("second", "text/plain;charset=utf-8");
    expect(open).toHaveBeenCalledTimes(2);
    await bridge.office.connection.release("second");
    expect(bridge.get(key)).toBeUndefined();
    expect(release).toHaveBeenCalledExactlyOnceWith("second");
  } finally {
    bridge.dispose();
  }
});

it("extends only the matching read-only CodeMirror view once and ignores incompatible host chunks", () => {
  const port = document.createElement("div");
  const dispatch = vi.fn();
  const view = { scrollDOM: port, state: { readOnly: true }, dispatch };
  const chunk = { x: { findFromDOM: () => view }, n: { define: vi.fn(() => "typst") }, j: { appendConfig: { of: (value: string) => value } } };
  const loadCache = new Map();
  const ctx = { get: () => ({ loadCache }) } as unknown as ClientContext;
  const name = "@deepseek-ai/dsh-client-ui-code-viewer/client.code-viewer.js";
  loadCache.set(name, { exports: { ...chunk, j: {} } });
  highlightTypst(ctx, port);
  loadCache.set(name, { exports: chunk });
  highlightTypst(ctx, document.createElement("div"));
  expect(dispatch).not.toHaveBeenCalled();
  highlightTypst(ctx, port);
  highlightTypst(ctx, port);
  expect(dispatch).toHaveBeenCalledExactlyOnceWith({ effects: "typst" });
});
