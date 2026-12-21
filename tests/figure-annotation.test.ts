import { renderPrompt } from "@deepseek-ai/dsh-system-prompt";
import { artifactSha256, galleryImageName, isArtifactAttachment, sessionFileTarget } from "../client/artifact-open";
import { artifactAttachments, displayArtifactText, matchArtifactLink, matchArtifactQuote, matchDisplayedArtifactQuote } from "../src/artifact-reference.js";
import { describe, expect, it, vi } from "vitest";
import { figureScriptPath, readFigureSource, stampFigureSource } from "../src/figure-source.js";
import { addImageQuote, figureAttachment, imagePointAt, imageQuoteText } from "../client/image-quote";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=", "base64");
const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10H0z"/></svg>');
const script = "scripts/図 表 (panel--b).R";
const versionId = "fa259fcf-674d-47be-859e-dc4ef382a010";

describe("figure source travels with the exported file", () => {
  it.each([["png", png], ["svg", svg]] as const)("round-trips and replaces the %s origin", (format, bytes) => {
    expect(readFigureSource(bytes, format)).toBeUndefined();
    const stamped = stampFigureSource(bytes, format, script);
    expect(readFigureSource(new Uint8Array(stamped), format)).toBe(script);
    expect(readFigureSource(stampFigureSource(stamped, format, "plots/trend.py"), format)).toBe("plots/trend.py");
    expect(() => stampFigureSource(bytes, format, "../plot.py")).toThrow(/workspace-relative/u);
  });

  it("rejects foreign, incomplete, or ambiguous metadata", () => {
    expect(readFigureSource(png.subarray(0, 9), "png")).toBeUndefined();
    expect(readFigureSource(Buffer.from("<svg/><!-- dsh-plot-source: %ZZ -->"), "svg")).toBeUndefined();
    expect(readFigureSource(Buffer.from("<svg/><!-- dsh-plot-source: a.py --><!-- dsh-plot-source: b.R -->"), "svg")).toBeUndefined();
    expect(figureScriptPath("/tmp/foo.py")).toBeUndefined();
    expect(figureScriptPath("plots/chart.svg")).toBeUndefined();
    expect(figureScriptPath("./plots/chart.R")).toBe("plots/chart.R");
  });
});

describe("figure names", () => {
  it("decodes the file path from the sidebar resource, including literal preview prefixes", () => {
    const name = "图片预览：图 #2.png";
    expect(sessionFileTarget(`dsh-resource://file/session/demo/plots/${encodeURIComponent(name)}?v=1#page`))
      .toEqual({ sessionId: "demo", path: `plots/${name}` });
    expect(sessionFileTarget("dsh-resource://file/session/demo/%zz.png")).toBeUndefined();
  });

  it("selects a chat attachment or local preview by URL without interpreting its name", () => {
    const attachment = { attachmentId: "a", name: "Image preview: chart.png" };
    const preview = { url: "blob:b", name: "画像プレビュー: b.png" };
    const images = [{ attachment }, { preview }];
    const peek = () => "blob:a";
    expect(galleryImageName(images, "blob:a", peek)).toBe(attachment.name);
    expect(galleryImageName(images, "blob:b", peek)).toBe(preview.name);
    expect(galleryImageName([{ attachment }], "blob:a")).toBe(attachment.name);
    expect(galleryImageName(images, "blob:missing", peek)).toBeUndefined();
    expect(galleryImageName([{ attachment }, { attachment: { ...attachment, name: "other.png" } }], "blob:a", peek))
      .toBeUndefined();
  });
});

describe("figure quote draft", () => {
  const point = { x: .625, y: .31 };
  const figure = "chart.svg";
  it("normalizes the point against image bounds, not the panel", () => {
    const bounds = { left: 20, top: 100, width: 200, height: 100 };
    expect(imagePointAt(145, 131, bounds)).toEqual(point);
    expect(imagePointAt(145, 99, bounds)).toBeUndefined();
  });

  it("links to the plotting script and includes the normalized point and note", () => {
    const digest = "sha256:" + "a".repeat(64);
    const markdown = imageQuoteText(script, point, "move the label", figure, digest);
    expect(matchArtifactQuote(markdown, 0)?.data.versionId).toBe(digest);
    expect(matchArtifactLink(markdown, 0)?.data.versionId).toBe(digest);
    expect(markdown).toContain("at (62.5%, 31.0%)");
    expect(markdown).toContain("./scripts/%E5%9B%B3%20%E8%A1%A8%20%28panel--b%29.R");
    expect(markdown).toContain('— "move the label"');
    expect(markdown).toContain("chart.svg (version_id:");
    expect(markdown).not.toContain("./chart.svg");
  });

  it("does not guess a plotting script for a chat image with no provenance", () => {
    const markdown = imageQuoteText(undefined, point, "inspect this", "image.png");
    expect(markdown).toContain("Plot source not recorded.");
    expect(markdown).toContain('— "inspect this"');
    expect(markdown).not.toContain("](./");
  });

  it("keeps internal references out of the rendered text without redacting ordinary data", () => {
    expect(displayArtifactText(`Panel {{artifact:${versionId}}}, evidence ${versionId}, slope 4.000`))
      .toBe("Panel Figure, evidence Figure, slope 4.000");
  });

  it("identifies saved kernel code separately from an embedded source path", () => {
    const quote = imageQuoteText(undefined, point, "larger labels", "plot.png", versionId, "image/png", true);
    expect(quote).toContain("Plot source: recorded kernel cell.");
    const sent = quote.split("\n").map(line => "> " + line).join("\n");
    expect(matchDisplayedArtifactQuote(sent, 0)?.end).toBe(sent.length);
  });

  it("stages exactly one image and keeps the comment in the quote", () => {
    const file = new File([png], "chart.png", { type: "image/png" });
    const conversation = { createDrafts: vi.fn(() => [{ id: "original" }]), releaseDraftAttachment: vi.fn() };
    const input = { addAttachments: vi.fn(() => true), removeAttachment: vi.fn(() => true), insertQuote: vi.fn(() => true) };
    const stage = () => addImageQuote(conversation, input, "session", file, script, point, "move the label", figure);
    stage();
    expect(conversation.createDrafts).toHaveBeenCalledExactlyOnceWith("session", [file]);
    expect(input.addAttachments).toHaveBeenCalledWith(["original"]);
    expect(input.insertQuote).toHaveBeenCalledWith(imageQuoteText(script, point, "move the label", file.name), expect.objectContaining({ detail: "move the label" }));
    input.insertQuote.mockReturnValue(false);
    expect(stage).toThrow(/could not add the figure quote/u);
    expect(input.removeAttachment.mock.calls).toEqual([["original"]]);
    expect(conversation.releaseDraftAttachment.mock.calls).toEqual([["original"]]);
    input.addAttachments.mockReturnValue(false);
    expect(stage).toThrow(/input is busy/u);
    expect(conversation.releaseDraftAttachment.mock.calls).toEqual([["original"], ["original"]]);
  });

  it("keeps the artifact title in the composer and the attachment filename in the reference", () => {
    const file = new File([png], "chart.png", { type: "image/png" });
    const conversation = { createDrafts: () => [{ id: "draft" }], releaseDraftAttachment: vi.fn() };
    const input = { addAttachments: () => true, removeAttachment: vi.fn(), insertQuote: vi.fn(() => true) };
    addImageQuote(conversation, input, "session", file, undefined, point, "", "图片预览：实验结果", versionId);
    expect(input.insertQuote).toHaveBeenCalledWith(
      expect.stringContaining(`chart.png (version_id: ${versionId}) — image/png`),
      expect.objectContaining({ label: "Figure pin 1 · 图片预览：实验结果" }),
    );
  });

  it("preserves the original PNG bytes", async () => {
    const file = await figureAttachment(new Blob([png], { type: "image/png" }), "chart.png", {} as HTMLImageElement);
    expect([file.name, file.type]).toEqual(["chart.png", "image/png"]);
    expect(Buffer.from(await file.arrayBuffer())).toEqual(png);
  });

  it("converts SVG to one clean PNG without drawing annotations", async () => {
    const drawImage = vi.fn();
    const canvas = {
      width: 0, height: 0, getContext: () => ({ drawImage }),
      toBlob: (write: (blob: Blob) => void) => write(new Blob([png])),
    };
    vi.stubGlobal("document", { createElement: () => canvas });
    try {
      const image = { naturalWidth: 640, naturalHeight: 384 } as HTMLImageElement;
      const file = await figureAttachment(new Blob([svg], { type: "image/svg+xml" }), figure, image);
      expect([file.name, file.type]).toEqual(["chart.png", "image/png"]);
      expect(drawImage).toHaveBeenCalledExactlyOnceWith(image, 0, 0, 640, 384);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("shared artifact references", () => {
  const overlayId = "9b9a24a6-1f37-48e9-84da-407a438964b6";
  const fixture = [
    { type: "text", text: [
      "Open artifacts:", "",
      `figure.png (version_id: ${versionId}) — image/png · env: python`,
      `  Annotated overlay: annotated_figure.png (version_id: ${overlayId})`,
      "Annotations:",
      '  ① at (67.9%, 31.1%) — "What color is this?"',
    ].join("\n") },
    { type: "text", text: "[System] Attached file: figure.png" },
    { type: "image" },
    { type: "text", text: "[System] Attached file: annotated_figure.png" },
    { type: "image" },
  ];
  it("skips invalid UUID variants without hiding a later valid reference", () => {
    const invalid = "11111111-1111-4111-1111-111111111111";
    const text = `{{artifact:${invalid}}} {{artifact:${versionId}}}`;
    expect(matchArtifactLink(text, 0)?.data.versionId).toBe(versionId);
    expect(matchArtifactQuote(fixture[0].text!.replace(versionId, invalid), 0)).toBeUndefined();
    expect(matchArtifactQuote(fixture[0].text!.replace(overlayId, invalid), 0)).toBeUndefined();
  });

  it("recognizes captured text, preserving the original and overlay as different versions", () => {
    const ref = matchArtifactQuote(fixture[0].text!, 0)!.data;
    expect(ref).toMatchObject({ name: "figure.png", versionId, environment: "python",
      pins: [{ number: 1, x: .679, y: .311, note: "What color is this?" }],
      overlay: { name: "annotated_figure.png", versionId: overlayId } });
    expect(artifactAttachments(fixture).candidateFor(ref)).toBe(2);
    expect(artifactAttachments(fixture).candidateFor(ref.overlay!)).toBe(4);
    const checksum = "a".repeat(64);
    expect(artifactAttachments(fixture).verifiedImageFor(ref, checksum, () => "b".repeat(64))).toBeUndefined();
    expect(artifactAttachments(fixture).verifiedImageFor(ref, checksum, i => i === 2 ? checksum : undefined)).toBe(2);

    expect(artifactAttachments(fixture.slice(0, 2)).candidateFor(ref)).toBeUndefined();
    expect(artifactAttachments([...fixture, ...fixture.slice(1, 3)]).candidateFor(ref)).toBeUndefined();
    expect(artifactAttachments([...fixture, { type: "text", text: fixture[0].text!.replace(versionId, overlayId) }]).candidateFor(ref)).toBeUndefined();
  });

  it("reads new DSH quotes through the same parser, including quoted multiline comments", () => {
    const note = 'First line "quoted"\nsecond line';
    const native = imageQuoteText(undefined, { x: 1, y: 0 }, note, "figure.png", versionId);
    const inChat = "My review\n\n" + native.split("\n").map(line => "> " + line).join("\n") + "\n\nNext";
    const match = matchArtifactQuote(inChat, 0)!;
    expect(match.data).toMatchObject({ versionId, pins: [{ number: 1, x: 1, y: 0, note }] });
    expect(inChat.slice(match.end)).toContain("Plot source not recorded.");
    const link = matchArtifactLink(inChat, match.end)!;
    expect(link.data.versionId).toBe(versionId);
    const displayed = matchDisplayedArtifactQuote(inChat, 0)!;
    expect(displayed.data).toEqual(match.data);
    expect(inChat.slice(displayed.end)).toBe("\n\nNext");
    expect(matchDisplayedArtifactQuote(inChat.replace(`{{artifact:${versionId}}}`, `{{artifact:${overlayId}}}`), 0)?.end).toBe(match.end);
    expect(inChat.slice(link.start, link.end)).toBe(`{{artifact:${versionId}}}`);
    expect(matchArtifactLink("{{artifact:<version_id>}}", 0)).toBeUndefined();
    expect(matchArtifactLink(`{{artifact:${versionId.replaceAll("-", "")}}}`, 0)).toBeUndefined();

    expect(matchArtifactQuote(inChat.replace("100.0%", "101.0%"), 0)).toBeUndefined();
    expect(matchArtifactQuote("Open artifacts:\nordinary discussion", 0)).toBeUndefined();
  });
});

it("opens by the actual attachment digest, not a name or a foreign UUID", async () => {
  const version = `sha256:${await artifactSha256(new Uint8Array(png))}`;
  expect(isArtifactAttachment(version, version)).toBe(true);
  expect(isArtifactAttachment(version, `sha256:${"0".repeat(64)}`)).toBe(false);
  expect(isArtifactAttachment("123e4567-e89b-12d3-a456-426614174000", version)).toBe(false);
});

describe("scientific figure guidance", () => {
  it("registers figure provenance in DSH's model prompt and disposes it with the plugin", async () => {
    const { apply, inject } = await import("../src/plugin.js");
    expect(inject).toContain("systemPrompt");
    const remove = vi.fn();
    const section = vi.fn((_entry: { name: string; order: number; text: string; interpolate?: boolean }) => remove);
    const effects: Array<() => void> = [];
    apply({
      tools: { register: () => () => {} },
      inject: () => {},
      sessions: { get: () => undefined },
      get: () => undefined,
      connection: { fetch: { register: () => () => {} } },
      systemPrompt: { section },
      effect(register) { effects.push(register()); },
    });
    expect(section).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      name: "science:figure-provenance",
      interpolate: false,
      text: expect.stringMatching(/SHA-256/u),
    }));
    const [[guidance]] = section.mock.calls;
    const { text } = guidance;
    const sibling = { name: "fixture-model", order: 0, text: "Model: {{model}}" };
    const render = (candidate: typeof guidance) => renderPrompt({
      sections: [candidate, sibling], contexts: [], tools: [], variables: { model: "test-model" }, systemUpdates: () => [],
    });
    const assertContract = (candidate: typeof guidance) => {
      const output = render(candidate);
      expect(output).toContain("{{artifact:ID}}");
      expect(output).toContain("Model: test-model");
    };
    assertContract(guidance);
    expect(() => assertContract({ ...guidance, interpolate: true })).toThrow(/malformed prompt variable reference/u);
    expect(() => assertContract({ ...guidance, text: text.replace(" ({{artifact:ID}})", "") })).toThrow("{{artifact:ID}}");
    expect(text).toContain("dsh-input-sources");
    expect(text).toContain("Copy exact version references ({{artifact:ID}}) from tool output");
    expect(text).toContain("Unverified");
    expect(text).not.toMatch(/use plot/);
    for (const dispose of effects.reverse()) dispose();
    expect(remove).toHaveBeenCalledOnce();
  });
});
