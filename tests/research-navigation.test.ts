import { createSnapshotStore as store } from "@deepseek-ai/dsh-client-store";
import { expect, it } from "vitest";
import { followKernelCalls, turnVersions, type Chat } from "../client/research-navigation";

it("only opens Notebook on a live Python or R call in the foreground Science session", () => {
  const call = (name: string, kind = "append") => ({ change: {kind, entries: [
    {type:"event", event:{type:"tool/call", data:{name}}},
  ]} });
  const mounted = store("a");
  const a = store(call("python")), b = store(call("r"));
  const byId = { a:{projectionValues:{agentPreset:"science"}}, b:{projectionValues:{agentPreset:"standard"}} };
  const opened: string[] = [];
  const stop = followKernelCalls(mounted, {
    list: store({byId}),
    binding: id => ({eventSource:id === "a" ? a : b}),
  }, id => opened.push(id));
  a.set(call("python", "replace"));
  a.set(call("r", "prepend"));
  a.set(call("bash"));
  a.set(call("python"));
  mounted.set("b");
  a.set(call("r"));
  b.set(call("r"));
  expect(opened).toEqual(["a"]);
  byId.b.projectionValues.agentPreset = "science";
  b.set(call("r"));
  stop();
  b.set(call("python"));
  expect(opened).toEqual(["a","b"]);
});

it("links each exact result once, including assistant references in imported chats", () => {
  const first = "11111111-1111-4111-8111-111111111111", second = "22222222-2222-4222-8222-222222222222";
  const nodes = new Map<string, ReturnType<Chat["nodes"]["get"]>>([
    ["plot", {kind:"tool-call", data:{root:{name:"python", meta:{versions:[first]}}}}],
    ["reply", {kind:"assistant-step", data:{blocks:[{kind:"text",text:"See {{artifact:" + first + "}} and {{artifact:" + second + "}}"}]}}],
  ]);
  const chat = {locations:{getTurn:(turn:number) => turn === 1 ? ["plot","reply"] : []}, nodes};
  expect(turnVersions(chat,1)).toBe(first + " " + second);
  expect(turnVersions(chat,2)).toBe("");
  const path = `/home/science/artifact-versions/${second}/plot.png`;
  nodes.set("reply", {kind:"assistant-step",data:{blocks:[
    {kind:"text",text:`![plot](${path}) [file](${path})`},
  ]}});
  expect(turnVersions(chat,1)).toBe(first + " " + second);
  nodes.set("reply", {kind:"assistant-step",data:{blocks:[
    {kind:"text",text:`[file](https://example.org${path}) [ordinary](plot.png)`},
  ]}});
  expect(turnVersions(chat,1)).toBe(first);
  nodes.set("reply",{kind:"tool-call",data:{root:{name:"review_publish",meta:{versions:[second]}}}});
  expect(turnVersions(chat,1)).toBe(first + " " + second);
});
