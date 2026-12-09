import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { TinymistPreview, tinymistOffset } from "../src/tinymist-preview.js";
import { parsedQuoteEnd } from "../src/typst-quote.js";
import { TypstPreviewRuntime, type TypstProcessRuntime } from "../src/index.js";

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
    const workspace = mkdtempSync(join(tmpdir(), "dsh-science-quote-"));
    const runtime = new TypstPreviewRuntime({
      async resolveExecutable() { return "/fake/tinymist"; },
      async spawn() {
        return { done: new Promise(() => {}), terminate() {}, async waitForExit() {} } as unknown as Awaited<ReturnType<TypstProcessRuntime["spawn"]>>;
      },
    }, {
      command: "typst", tinymistCommand: "tinymist", graceMs: 200, initialCompileTimeoutMs: 3000,
      maxDiagnosticsBytes: 16_384, maxPdfBytes: 2 * 1024 * 1024, maxSourceBytes: 512 * 1024,
    });
    const locate = vi.fn(async (_page: number, _x: number, _y: number, _signal?: AbortSignal) =>
      ({ path: realpathSync(join(workspace, "paper.typ")), start: { line: 1, character: offset } }));
    const startPreview = vi.spyOn(TinymistPreview, "start").mockImplementation(
      async (_handle, _root, _path, outputStem) => ({
        generation: 0,
        diagnostics: [],
        async exportPdf() { writeFileSync(outputStem + ".pdf", "%PDF-1.7\n"); },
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
      rmSync(workspace, { recursive: true, force: true });
    }
  });

});

it("converts Tinymist Unicode columns to UTF-16 offsets for exact file links", () => {
  const source = "前一行\n稻🌾 hello hello";
  expect(source.slice(tinymistOffset(source, 1, 9), tinymistOffset(source, 1, 14))).toBe("hello");
  expect(tinymistOffset(source, 1, 9)).toBe("前一行\n".length + 10);
  expect(tinymistOffset(source, 1, 15)).toBeUndefined();
});
