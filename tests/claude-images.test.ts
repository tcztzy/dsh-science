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
  expect(await readFile(join(root, "archive", result.files[0]!.sha256), "utf8")).toBe("image");
  expect(result.files[0]!.bytes).toBe(5);
});

test("resolves explicit saved versions without guessing filenames or thumbnail MIME", async () => {
  const root = tempDir();
  const id = "d77983bb-b661-4210-b540-46af041c48f5";
  const result = await archiveClaudeImages(root, join(root, "archive"), [{frame_id:"frame",msg_json:JSON.stringify({content:[
    {type:"image",source:{type:"_disk_ref",path:"thumbnail.png",media_type:"image/png"},_saved_artifact:{vid:id}},
    {type:"image",source:{type:"_disk_ref",path:"original.jpg"},_saved_artifact:{vid:"9f2ae3e6-d6d3-414e-b604-bbcd4120a181"}},
  ]})}], [{versionId:id,sha256:"a".repeat(64),bytes:12,name:"original.jpg"}]);
  expect(result.files).toEqual([{frame:"frame",source:"thumbnail.png",versionId:id,sha256:"a".repeat(64),bytes:12,name:"original.jpg"}]);
  expect(result.missing).toEqual(["original.jpg"]);
});
