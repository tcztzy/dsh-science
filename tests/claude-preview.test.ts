import { expect, test } from "vitest";
import { claudeMessages, claudePreviewDescription } from "../src/claude-import.js";

const notice = {type:"text",text:"[System] Attached file: plot.png (preview — not an artifact)"};
const image = {type:"image",source:{type:"_disk_ref",path:"plot.png"}};
const description = {type:"text",text:'[image: plot.png — saved as artifact; call read_file(version_id="d77983bb-b661-4210-b540-46af041c48f5") to view]'};
const result = {type:"tool_result",tool_use_id:"call",content:"done"};
const rows = (content:unknown[]) => [{frame_id:"d77983bb-b661-4210-b540-46af041c48f5",idx:1,msg_json:JSON.stringify({role:"user",content})}];

test("moves explicitly marked previews into the sole result and removes instruction descriptions", () => {
  expect(claudePreviewDescription(notice,description.text)).toBe(true);
  expect(claudePreviewDescription(undefined,description.text)).toBe(false);
  const projected = claudeMessages(rows([result,notice,image,notice,description]));
  expect(projected[0]?.blocks).toEqual([{...result,content:[{type:"text",text:"done"},image]}]);
});

test("preserves actual user text, unmarked images and ambiguous result ownership", () => {
  const text = {type:"text",text:"Please inspect this image"};
  expect(claudeMessages(rows([result,text,image]))[0]?.blocks).toEqual([{...result,content:[{type:"text",text:"done"}]},text,image]);
  expect(claudeMessages(rows([result,{...result,tool_use_id:"other"},notice,image]))[0]?.blocks).toEqual([
    {...result,content:[{type:"text",text:"done"}]},{...result,tool_use_id:"other",content:[{type:"text",text:"done"}]},image,
  ]);
});
