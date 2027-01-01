import { mkdirSync, readFileSync, realpathSync, readdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tempDir } from "./temp-dir";
import { join } from "node:path";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { TinymistPreview, tinymistOffset } from "../src/tinymist-preview.js";
import { parsedImagePath, parsedQuoteEnd } from "../src/typst-quote.js";
import { matchTypstQuote } from "../client/typst-quote-link.js";
import { apply } from "../src/plugin.js";
import { localSubprocess } from "../src/subprocess.js";
import { TypstPreviewRuntime, type TypstProcessRuntime } from "../src/index.js";

const previewConfig = (initialCompileTimeoutMs: number) => ({
  command: "typst", tinymistCommand: "tinymist", graceMs: 200, initialCompileTimeoutMs,
  maxDiagnosticsBytes: 16_384, maxPdfBytes: 2 * 1024 * 1024, maxSourceBytes: 512 * 1024,
});

it("matches saved Typst quote Markdown under the Science namespace", () => {
  const saved = '> [Selected text](./paper.typ#L3-L4 "#L3,2-L4,7 Recheck this")';
  expect(matchTypstQuote(saved, 0)).toMatchObject({
    id: "science.typst-quote",
    data: {
      path: "paper.typ", excerpt: "Selected text", note: "Recheck this",
      range: { line: 3, column: 2, endLine: 4, endColumn: 7 },
    },
  });
});

it("claims the whole numbered Typst quote before the host consumes its first line", () => {
  const sent = '> Annotation 12\n> [Hello scientific preview.](./probe.typ#L4 "#L4,1-L4,26 Locale quote verification")';
  expect(matchTypstQuote(sent, 0)).toMatchObject({
    start: 0, end: sent.length,
    data: { number: "12", excerpt: "Hello scientific preview.", path: "probe.typ", range: { line: 4 } },
  });
  expect(matchTypstQuote("> Annotation 1\n> [ordinary](./probe.typ#L4)", 0)).toBeUndefined();
});

describe("PDF quotes map to Typst source", () => {
  it.each([
    ["one\r\n  two", "one two"],
    ["one two", "one\n two"],
    ["one\t  two", "one\u00a0two"],
    ["论文题目（待填写）", "论文题目\n（待填写）"],
    ["multiword", "multi\u00ad\nword"],
    ["词\u200b句", "词句"],
    ["👩‍🔬 test", "👩‍🔬 test"],
    ["Anchor *bold* _italic_ tail", "Anchor bold italic tail"],
    ["A~word", "A word"],
    [String.raw`A \* and \u{1F4A1}`, "A * and 💡"],
    ["one /* hidden */ two", "one two"],
  ])("projects Typst markup and layout differences to source offsets: %s → %s", async (source, selected) => {
    expect(await parsedQuoteEnd(`first ${source} later ${source}`, 6, selected)).toBe(6 + source.length);
  });

  it("keeps markup outside the selection out of its source range", async () => {
    const text = "#text(size: 18pt)[*bold* _italic_]";
    const start = text.indexOf("bold");
    expect(await parsedQuoteEnd(text, start, "bold")).toBe(start + 4);
    expect(await parsedQuoteEnd(text, start, "bold italic")).toBe(text.indexOf("italic") + 6);
  });

  it.each([
    ["first plain", "plain"],
    ["alphabeta", "alpha beta"],
    ["alpha beta", "alphabeta"],
    ["one\n\n two", "one two"],
    ["#upper[alpha]", "ALPHA"],
    ["one #symbol.oo two", "one two"],
    ["👩🔬 test", "👩‍🔬 test"],
    ["leftright", "left\u202eright"],
  ])("rejects unmatched or evaluated text rather than guessing: %s → %s", async (source, selected) => {
    expect(await parsedQuoteEnd(source, 0, selected)).toBeUndefined();
  });

  it.each([
    { selected: "论文题目（待填写）", raw: "论文题目（待填写）", endTrim: 0 },
    { selected: "one two", raw: "one *two*", endTrim: 1 },
    { selected: "one two tail", raw: "one *two* tail", endTrim: 0 },
    { selected: "one generated tail", raw: "one #my-value tail", endTrim: 0, wrong: true },
  ])("quotes at Tinymist’s single anchor: $raw", async ({ selected, raw, endTrim, wrong }) => {
    const sourceLine = `#text(size: 18pt, weight: "bold")[${raw}]`;
    const offset = sourceLine.indexOf(raw);
    const workspace = tempDir();
    const runtime = new TypstPreviewRuntime({
      async resolveExecutable() { return "/fake/tinymist"; },
      async spawn() {
        return { done: new Promise(() => {}), terminate() {}, async waitForExit() {} } as unknown as Awaited<ReturnType<TypstProcessRuntime["spawn"]>>;
      },
    }, previewConfig(3000));
    const locate = vi.fn(async (_page: number, _x: number, _y: number, _signal?: AbortSignal) =>
      ({ path: realpathSync(join(workspace, "paper.typ")), start: { line: 1, character: offset } }));
    const startPreview = vi.spyOn(TinymistPreview, "start").mockImplementation(
      async () => ({
        stale: false,
        diagnostics: [],
        async exportPdf() { return { data: Buffer.from("%PDF-1.7\n").toString("base64"), accept() {} }; },
        locate,
        close() {},
      }) as unknown as TinymistPreview,
    );
    try {
      writeFileSync(join(workspace, "paper.typ"), `${sourceLine}\n${sourceLine}\n`);
      const request = { workspaceKey: "workspace-a", workspaceRoot: workspace, relativePath: "paper.typ" };
      const preview = await runtime.preview(request);
      expect(preview.status).toBe("ready");
      const [quote] = await runtime.locateQuote({
        ...request, text: selected, pdfRevision: preview.pdfRevision!, page: 1, x: 0.2, y: 0.3,
        geometry: { width: 600, height: 800 },
      });
      expect(locate).toHaveBeenCalledExactlyOnceWith(1, 120, 240, undefined);
      if (wrong) expect(quote).toBeUndefined();
      else expect(quote).toMatchObject({
        line: 2, endLine: 2, column: offset + 1, endColumn: offset + raw.length - endTrim + 1,
      });
    } finally {
      await runtime.close();
      startPreview.mockRestore();
    }
  });

});

it("converts Tinymist Unicode columns to UTF-16 offsets for exact file links", () => {
  const source = "前一行\n稻🌾 hello hello";
  expect(source.slice(tinymistOffset(source, 1, 9), tinymistOffset(source, 1, 14))).toBe("hello");
  expect(tinymistOffset(source, 1, 9)).toBe("前一行\n".length + 10);
  expect(tinymistOffset(source, 1, 15)).toBeUndefined();
});

describe("PDF image targets", () => {
  it.each([
    ['#image("fig 1.png")', "image", "fig 1.png"],
    ['#figure(image("../figs/結果.svg"), caption: [Caption])', "image", "../figs/結果.svg"],
    ['#image("/figs/sample.SVG")', "image", "/figs/sample.SVG"],
    ['#image(name)', "image", undefined],
    ['#image("https://example.com")', "image", undefined],
    ['#link("fig.png")[image]', "image", undefined],
    ['#figure(image("fig.png"), caption: [Caption])', "Caption", undefined],
  ])("uses only the image call hit by Tinymist: %s", async (source, anchor, expected) => {
    expect(await parsedImagePath(source, source.indexOf(anchor))).toBe(expected);
  });
});

const hasTinymist = spawnSync("tinymist", ["--version"]).status === 0;

it.skipIf(!hasTinymist)("exports an unsaved LSP change in memory and locates its second page", async () => {
  const workspace = realpathSync(tempDir());
  const entry = join(workspace, "paper.typ");
  const command = await localSubprocess.resolveExecutable("tinymist");
  const saved = "#set page(width: 360pt, height: 250pt, margin: 40pt)\n#set text(size: 18pt)\nOriginal";
  writeFileSync(entry, saved);
  const process = await localSubprocess.spawn({
    argv: [command, "lsp"], cwd: workspace, env: {}, graceMs: 200,
    stdio: { stdin: "pipe", stdout: "pipe", stderr: { maxBytes: 16_384 } },
  });
  const doc = { relativePath: "paper.typ", title: "paper.typ", source: saved, sourceRevision: "saved" };
  const preview = await TinymistPreview.start(process, workspace, entry, join(workspace, "out"), doc, () => {}, command);
  try {
    const exportPdf = async (source: string) => vi.waitFor(async () => {
      const result = await preview.exportPdf({ ...doc, source, sourceRevision: source });
      if (!result) throw new Error("Waiting for current Tinymist generation.");
      result.accept();
      return Buffer.from(result.data, "base64");
    }, { timeout: 5000 });
    const first = await exportPdf(saved);
    const next = await exportPdf(saved + "\n#pagebreak()\nSecond text");
    expect(next.subarray(0, 5).toString()).toBe("%PDF-");
    expect(next.equals(first)).toBe(false);
    expect(readFileSync(entry, "utf8")).toBe(saved);
    expect(readdirSync(workspace)).toEqual(["paper.typ"]);
    await expect(preview.locate(2, 42, 47)).resolves.toMatchObject({ path: entry, start: { line: 4, character: 0 } });
  } finally {
    preview.close();
    await process.waitForExit();
  }
}, 20_000);

it.skipIf(!hasTinymist)("serves a local PDF without sending the manuscript to a configured SSH host", async () => {
  const cwd = tempDir();
  writeFileSync(join(cwd, "paper.typ"), "Local preview");
  const remote = vi.fn(() => { throw new Error("Unexpected remote command"); });
  const fetch = vi.fn((_route: { path: string; fetch(request: Request): Promise<Response> }) => () => {});
  const host = {
    ssh: {}, subprocess: { resolveExecutable: remote, spawn: remote },
    sessions: { get: () => ({ header: { cwd } }) },
    systemPrompt: { section: () => () => {} },
    tools: { register: vi.fn() },
    on() {},
    connection: { fetch: { register: fetch } },
    get: (name: string) => Reflect.get(host, name),
    inject(names: string[], install: (scope: unknown) => void) {
      if (names.every(name => name in host)) install(host);
    },
    effect(register: () => () => void) { onTestFinished(register()); },
  };
  apply(host as unknown as Parameters<typeof apply>[0]);
  const [route] = fetch.mock.calls.find(([r]) => r.path === "/api/dsh-science/typst")!;
  const response = await route.fetch(new Request("http://localhost" + route.path + "?sessionId=test&typst&path=paper.typ"));
  expect(response.status).toBe(200);
  const preview = await response.json();
  expect(preview.status).toBe("ready");
  expect(Buffer.from(preview.pdfBase64, "base64").subarray(0, 5).toString()).toBe("%PDF-");
  expect(remote).not.toHaveBeenCalled();
}, 20_000);

it.skipIf(!hasTinymist)(
  "jumps from the compiled PDF to the right local image and keeps text quotes working after a miss",
  async () => {
    const workspace = tempDir();
    const runtime = new TypstPreviewRuntime(localSubprocess, previewConfig(10_000));
    try {
      mkdirSync(join(workspace, "a"));
      mkdirSync(join(workspace, "b"));
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="60"><rect width="100" height="60" fill="red"/></svg>';
      writeFileSync(join(workspace, "a", "plot.svg"), svg);
      writeFileSync(join(workspace, "b", "plot.svg"), svg.replace("red", "blue"));
      writeFileSync(join(workspace, "a", "chapter.typ"), '#place(dx: 30pt, dy: 55pt, image("plot.svg", width: 100pt, height: 60pt))');
      writeFileSync(join(workspace, "b", "chapter.typ"), '#place(dx: 160pt, dy: 140pt, image("/b/plot.svg", width: 100pt, height: 60pt))');
      writeFileSync(join(workspace, "paper.typ"), [
        "#set page(width: 300pt, height: 250pt, margin: 0pt)",
        "#place(dx: 20pt, dy: 15pt)[Normal quoted prose.]",
        '#include "a/chapter.typ"',
        '#include "b/chapter.typ"',
      ].join("\n"));
      const request = { workspaceKey: workspace, workspaceRoot: workspace, relativePath: "paper.typ" };
      const pdf = await runtime.preview(request);
      expect(pdf.status).toBe("ready");
      const point = (x: number, y: number) => ({
        ...request, page: 1, pdfRevision: pdf.pdfRevision!,
        x: x / 300, y: y / 250, geometry: { width: 300, height: 250 },
      });
      await expect(runtime.locateImage(point(80, 85))).resolves.toBe("a/plot.svg");
      await expect(runtime.locateImage(point(210, 170))).resolves.toBe("b/plot.svg");
      await expect(runtime.locateImage({ ...point(80, 85), pdfRevision: "sha256:" + "0".repeat(64) })).rejects.toMatchObject({ code: "REVISION_CONFLICT" });
      await expect(runtime.locateImage(point(275, 220))).resolves.toBeNull();
      await expect(runtime.locateQuote({ ...point(23, 19), text: "Normal" }))
        .resolves.toMatchObject([{ path: "paper.typ", line: 2 }]);
    } finally {
      await runtime.close();
    }
  }, 20_000,
);
