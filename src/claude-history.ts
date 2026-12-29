import { createHash } from "node:crypto";
import type { ImageRef } from "./kernel-tools.js";
import type { ClaudeFrame, ClaudeRow, ClaudePart } from "./claude-import.js";
import type { claudeAttachments } from "./claude-images.js";

type SaveImage = ReturnType<typeof claudeAttachments>;
type Part = { type:"text"; text:string } | { type:"image"; attachment:ImageRef };
type Call = { type:"tool-call"; id:string; name:string; arguments:string };
type Result = { id:string; callId:string; content:Part[]; isError:boolean; time?:number };
type Entry = { role:"assistant" | "user"; id:string; time?:number; content:(Part | Call)[]; results:Result[] };

const provider = "claude-science-import";

// A retry must reproduce each message ID, including the empty native system head.
function stableId(frame: string, index: number, part: number) {
  const h = createHash("sha256").update(frame + ":" + index + ":" + part).digest("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-5"+h.slice(13,16)+"-8"+h.slice(17,20)+"-"+h.slice(20,32);
}

async function history(frame: string, rows: ClaudeRow[], saveImage: SaveImage) {
  const entries: Entry[] = [];
  const pending = new Set<string>();
  async function part(block: ClaudePart, images: boolean): Promise<Part | undefined> {
    if (block.type === "text") return block.text ? block : undefined;
    if (images) {
      const attachment = await saveImage(frame, block.source);
      if (attachment) return { type:"image", attachment };
    }
  }
  for (const { role, uuid, time, blocks, index } of rows) {
    const content: Entry["content"] = [];
    const previous = entries.at(-1);
    const results: Result[] = [];
    if (role === "assistant") pending.clear();
    for (const block of blocks) {
      if (block.type === "tool_use") {
        if (role === "assistant" && !pending.has(block.id)) {
          pending.add(block.id);
          content.push({ type:"tool-call", id:block.id, name:block.name, arguments:JSON.stringify(block.input) });
        }
      } else if (block.type === "tool_result") {
        if (role !== "user" || !pending.delete(block.tool_use_id)) continue;
        const output: Part[] = [];
        for (const item of block.content ?? []) {
          const value = await part(item, true);
          if (value) output.push(value);
        }
        results.push({ callId:block.tool_use_id, content:output, isError:block.is_error === true, id:stableId(frame,index,results.length + 1), time });
      } else {
        const value = await part(block, role === "user");
        if (value) content.push(value);
      }
    }
    if (results.length) {
      if (uuid && !content.length) results[0].id = uuid;
      previous!.results.push(...results);
    }
    if (content.length) {
      if (role === "user") pending.clear();
      entries.push({ role, id:uuid ?? stableId(frame,index,0), content, time, results:[] });
    }
  }
  // Incomplete calls stay in the archive. Never leave work for DSH's interruption recovery.
  for (const entry of entries) {
    entry.content = entry.content.filter(b => b.type !== "tool-call" || entry.results.some(r => r.callId === b.id));
  }
  return entries.filter(entry => entry.content.length);
}

function label(frame: ClaudeFrame) {
  return (frame.name || frame.delegate_name || "Claude Science conversation").slice(0,160);
}

export async function claudeHistory(frame: ClaudeFrame, children: ClaudeFrame[], rows: ClaudeRow[], saveImage: SaveImage) {
  const messages = await history(frame.id, rows, saveImage);
  const events: { type:string; data:unknown; time:number; seq:number; surfaceOp?:"append"; sourceEventSeqs?:number[] }[] = [];
  let time = frame.created_at, turn = 0, step = 0;
  function append(type: string, data: unknown, surface = false) {
    events.push({ type, data, time, seq:events.length, ...surface && { surfaceOp:"append" as const } });
  }
  const title = label(frame);
  append("session/title", { title, messageSeqs:[], source:{ kind:"user" } });
  // Historical one-shot children have no live Claude agent or resumable provider.
  if (frame.parent_frame_id) append("subagent/descriptor", { version:3, mode:"one-shot", provider, label:title });
  for (const child of children) {
    append("subagent/catalog", { version:0, mode:"one-shot", childId:child.id, childCreatedAt:child.created_at,
      label:label(child) });
  }
  for (const [i, entry] of messages.entries()) {
    const { role, id, content } = entry;
    time = entry.time ?? time;
    const user = role === "user";
    if (!turn || user) {
      append("turn/start", { turn:++turn });
      step = 0;
    }
    if (user || messages[i-1]?.role !== "user") append("step/start", { turn, step:++step });
    if (i === 0) {
      // Like DSH's own importer, reserve the first surface node for the prompt on resume.
      const head = { id:stableId(frame.id,-1,0), role:"system", content:[], source:{kind:"system-prompt"} };
      append("system/message", {turn, step, message:head}, true);
    }
    const source = user ? { kind:"user" } : { kind:"model", provider, model:frame.model || "unknown" };
    const message = { role, id, content, source };
    append(`${role}/message`, user ? message : { turn, step, stream:[], message }, true);
    const calls = new Map<string, number>();
    for (const block of content) if (block.type === "tool-call") {
      calls.set(block.id, events.length);
      append("tool/call", { turn, step, callId:block.id, name:block.name, arguments:block.arguments });
    }
    for (const result of entry.results) {
      time = result.time ?? time;
      const { id, callId, content, isError } = result;
      append("tool/result", { turn, step, message:{ role:"tool", id, toolCallId:callId, content, isError,
        source:{ kind:"tool", callId } } }, true);
      events.at(-1)!.sourceEventSeqs = [calls.get(callId)!];
    }
    const endTurn = messages[i+1]?.role !== "assistant";
    if (!user || endTurn) append("step/end", { turn, step });
    if (endTurn) append("turn/end", { turn, reason:{ kind:"completed" } });
  }
  if (!frame.parent_frame_id) append("agent-preset/selected", { agentPreset:"science" });
  return events;
}

export async function claudePlans(id:string, cwd:string, frames:ClaudeFrame[], rows:Map<string, ClaudeRow[]>, saveImage:SaveImage) {
  const children = Map.groupBy(frames.filter(f => f.id !== id), f => f.parent_frame_id);
  const plans = [];
  const queue = [{frame:frames.find(f => f.id === id)!, depth:0}];
  for (const {frame, depth} of queue) {
    const direct = children.get(frame.id) ?? [];
    for (const child of direct) queue.push({frame:child, depth:depth+1});
    const meta = {cwd, createdAt:frame.created_at, ...depth && {
      parentSession:frame.parent_frame_id!, origin:"subagent" as const, delegationDepth:depth,
    }};
    const seed = await claudeHistory(frame, direct, rows.get(frame.id) ?? [], saveImage);
    plans.push({id:frame.id, meta, seed});
  }
  if (plans.length !== frames.length) throw new Error("Stored conversation has a disconnected child frame.");
  return plans;
}
