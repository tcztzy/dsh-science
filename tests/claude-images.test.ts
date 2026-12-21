import { mkdir, writeFile, readFile } from "node:fs/promises";
import { tempDir } from "./temp-dir";
import { join } from "node:path";
import { expect, test } from "vitest";
import { archiveClaudeImages } from "../src/claude-images.js";

test("archives nested image references only from their own frame", async () => {
  const root = tempDir();
  const folder = join(root, "tool-results/frame/images");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, "plot.png"), "image");
  const result = await archiveClaudeImages(root, join(root, "archive"), [{ frame_id: "frame",
    msg_json: JSON.stringify({ content: [{ type: "tool_result", content: [
      { type: "image", source: { type: "_disk_ref", path: "plot.png" } },
      { type: "_disk_ref", path: join(folder, "plot.png") }, { type: "_disk_ref", path: "missing.png" },
      { type: "_disk_ref", path: "../other.png" }, { type: "_disk_ref", path: "tool-results/other/images/plot.png" },
    ] }] }) }], []);
  expect(result.files).toHaveLength(2);
  expect(result.missing).toEqual(["missing.png", "../other.png", "tool-results/other/images/plot.png"]);
  expect(await readFile(join(root, "archive", result.files[0]!.sha256 + ".image"), "utf8")).toBe("image");
  expect(result.files[0]!.bytes).toBe(5);
});
