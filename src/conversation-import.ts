import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { listClaudeSessions, readClaudeSession, importMarker, type ClaudeSession } from "./claude-import.js";
import { claudePlans } from "./claude-history.js";
import type { ImageStore } from "./kernel-tools.js";
import { archiveClaudeImages, claudeAttachments } from "./claude-images.js";
import { errorJson } from "./errors.js";
import type { ArtifactWorkspace } from "./project-artifacts.js";
import type { ResearchStore } from "./research.js";

type Workspace = ArtifactWorkspace & { id: string; path: string; attachSession(id: string): Promise<void> };
type Meta = { cwd: string; createdAt: number; parentSession?: string; origin?: "subagent"; delegationDepth?: number };
type Plan = { id: string; meta: Meta; seed: readonly unknown[] };
type Handle = { flush(): Promise<void>; close(): Promise<void> };
type Writer = Handle & { append(events: readonly unknown[]): Promise<void> };
export type Backend = {
  stat(id: string): Promise<{eventCount?: number; header: Partial<Meta>} | undefined>;
  create(header: unknown): Promise<Writer>;
  open(id: string, access: "read" | "write"): Promise<Writer & {read(): Promise<{events: readonly unknown[]}>}>;
};
export type ImportHost = {
  attachments?: ImageStore;
  sessions: { prepare(id: string, options: { meta: Meta; seed: readonly unknown[] }): { header: unknown } };
  workspaceRegistry: { list(): Workspace[] };
  sessionData?: { create(id: string, meta: Meta, options: { seed: readonly unknown[] }): Promise<Handle> };
};
const body = z.object({ workspace: z.string().min(1).max(128), sessions: z.array(z.uuid()).min(1).max(50) });

async function writeSession<T extends Handle>(handle: T, write: (handle: T) => unknown) {
  try {
    await write(handle);
    await handle.flush();
  } finally { await handle.close(); }
}

async function createSession(host: ImportHost, storage: Backend, {id, meta, seed}: Plan) {
  if (host.sessionData) {
    const sessions = host.sessions as unknown as { prepare(data: Handle, options: { mode: "create" }): unknown };
    await writeSession(await host.sessionData.create(id, meta, { seed }), data => sessions.prepare(data, { mode: "create" }));
  } else {
    const session = host.sessions.prepare(id, {meta, seed});
    await writeSession(await storage.create(session.header), handle => handle.append(seed));
  }
}

function importPrefix(events:readonly unknown[],seed:readonly unknown[]) {
  const marker = events[seed.length] as {time:number} | undefined;
  const completed = marker && isDeepStrictEqual(events.slice(seed.length),
    [{type:"session/end-seed",data:{},seq:seed.length,time:marker.time}]);
  if (!isDeepStrictEqual(completed ? events.slice(0,-1) : events, seed.slice(0,events.length))) {
    throw new Error("Stored conversation differs from the interrupted import.");
  }
}

async function resumeSession(storage: Backend, id: string, seed: readonly unknown[]) {
  await writeSession(await storage.open(id,"write"),async handle => {
    const {events} = await handle.read();
    importPrefix(events,seed);
    if (events.length < seed.length) await handle.append(seed.slice(events.length));
  });
}

async function completedImport(storage: Backend, id: string, flush = false) {
  const handle = await storage.open(id, flush ? "write" : "read");
  try {
    const {events} = await handle.read();
    const complete = events.some(event => (event as {type:string}).type === importMarker);
    if (complete && flush) await handle.flush();
    return complete;
  } finally { await handle.close(); }
}

export function conversationImport(host: ImportHost, backend: () => Backend | undefined, store: ResearchStore) {
  const root = process.env.DSH_SCIENCE_CLAUDE_DIR || join(homedir(),".claude-science");
  let busy = false;
  return async (request: Request, payload?: unknown): Promise<Response> => {
    const storage = backend();
    if (!storage || typeof host.sessions.prepare !== "function") return errorJson(501, "Native import is not available in this DSH profile.");
    const workspaces = host.workspaceRegistry.list();
    if (request.method === "GET") {
      const query = new URL(request.url).searchParams;
      const availability = query.get("availability") === "true";
      let entries: ClaudeSession[];
      try { entries = listClaudeSessions(root, !availability && query.get("includeHidden") === "true"); }
      catch (error) {
        if ((error as Error).message.includes("unable to open database file")) entries = [];
        else throw error;
      }
      const attached = new Set(workspaces.flatMap(w => w.sessionIds));
      const isImported = async (id: string) => attached.has(id) && !!await storage.stat(id)
        && await completedImport(storage, id);
      if (availability) {
        for (const {id} of entries) if (!await isImported(id)) return Response.json({available:true});
        return Response.json({available:false});
      }
      const conversations = await Promise.all(entries.map(async ({id,title,updatedAt,kind,hidden}) => {
        const imported = await isImported(id);
        return {id,title:title || "Untitled conversation",updatedAt,imported,kind,hidden};
      }));
      return Response.json({conversations,workspaces:workspaces.map(({id,title}) => ({id,title}))});
    }
    const args = body.safeParse(payload);
    if (!args.success) return errorJson(400, "Select a workspace and up to 50 conversations.");
    const workspace = workspaces.find(w => w.id === args.data.workspace);
    if (!workspace) return errorJson(400, "Choose an existing DSH workspace.");
    if (busy) return errorJson(409, "An import is already running.");
    busy = true;
    try {
      let sources: Set<string> | undefined;
      const results = [];
      for (const id of new Set(args.data.sessions)) {
        request.signal.throwIfAborted();
        try {
          const saved = await storage.stat(id);
          if (saved && saved.header.cwd !== workspace.path) throw new Error("Select the original workspace to retry this import.");
          if (saved && await completedImport(storage,id,!workspace.sessionIds.includes(id))) {
            const existing = workspace.sessionIds.includes(id);
            if (!existing) await workspace.attachSession(id);
            store.associateImportedArtifacts(id, workspace.id);
            results.push({id,existing});
            continue;
          }
          sources ??= new Set(listClaudeSessions(root,true).map(s => s.id));
          if (!sources.has(id)) { results.push({id,error:"Conversation not found."}); continue; }
          const { bundle, archive, history } = readClaudeSession(root,id,true);
          const missingVersions: string[] = [];
          const verified = await store.stageClaudeBundle(id,join(root,"artifacts"),bundle,"",missingVersions);
          const ids = verified.map(v=>v.entry.versionId);
          const images = await archiveClaudeImages(root,store.artifactDirectory,archive.frame_messages,
            bundle.versions.filter(v => ids.includes(v.versionId)));
          const saveImage = claudeAttachments(host.attachments, store, images.files);
          const plans = await claudePlans(id, workspace.path, archive.frames, history, saveImage);
          const [parent, ...descendants] = plans;
          // Retain only source-specific context not represented by the projected conversation.
          const {frame_messages: rawMessages, frames, ...sourceEvidence} = archive;
          const completedCalls = new Map(plans.map(plan=>[plan.id,new Set(plan.seed.flatMap(event=>event.type === "tool/call"
            ? [(event.data as {callId:string}).callId] : []))]));
          const metadata = {images, missingVersions, sourceEvidence,
            sourceFrames:frames.map(frame=>Object.fromEntries(Object.entries(frame).filter(([key])=>
              !["root_frame_id","parent_frame_id","name","model","created_at","updated_at","is_hidden"].includes(key)))),
            unprojected:rawMessages.flatMap(row => {
              const parsed = JSON.parse(row.msg_json);
              if (parsed._harness_notice || parsed._harness_prompt || parsed._rolling_summary || parsed._task_boundary) {
                return [{frame_id:row.frame_id,idx:row.idx,content:parsed.content}];
              }
              const content = Array.isArray(parsed.content) ? parsed.content.filter((b:{type:string;id?:string;tool_use_id?:string;_harness_notice?:boolean;text?:string})=>
                b._harness_notice || (b.type === "text" && b.text?.startsWith("[System]")) ||
                (!["text","tool_use","tool_result","image"].includes(b.type)) ||
                (b.type === "tool_use" && !completedCalls.get(row.frame_id)?.has(b.id ?? "")) ||
                (b.type === "tool_result" && !completedCalls.get(row.frame_id)?.has(b.tool_use_id ?? ""))) : [];
              return content.length ? [{frame_id:row.frame_id,idx:row.idx,content}] : [];
            })};
          const last = parent.seed.at(-1) as {time:number};
          const rootPlan = {...parent,seed:[...parent.seed,{type:importMarker,ignorable:true,seq:parent.seed.length,time:last.time,data:JSON.parse(JSON.stringify(metadata))}]};
          // Children have their own native logs, but are not top-level sessions.
          // Complete them before the root becomes visible. A retry reconstructs
          // the same seed from CS, not from a second durable transcript.
          const ordered = [...descendants.reverse(),rootPlan];
          const existing = new Set<string>();
          for (const plan of ordered) {
            const prior = await storage.stat(plan.id);
            if (!prior) continue;
            if (prior.header.cwd !== workspace.path || (prior.header.createdAt !== undefined && prior.header.createdAt !== plan.meta.createdAt) || (prior.header.origin !== plan.meta.origin ||
                prior.header.parentSession !== plan.meta.parentSession)) throw new Error("Stored conversation has a different parent.");
            const handle = await storage.open(plan.id,"read");
            try { importPrefix((await handle.read()).events,plan.seed); } finally { await handle.close(); }
            existing.add(plan.id);
          }
          await store.commitClaudeBundle(id,bundle,verified);
          for (const plan of ordered) {
            request.signal.throwIfAborted();
            if (existing.has(plan.id)) await resumeSession(storage,plan.id,plan.seed);
            else await createSession(host,storage,plan);
          }
          await workspace.attachSession(id);
          store.associateImportedArtifacts(id,workspace.id);
          const missing = missingVersions.length + images.missing.length;
          results.push({id, messages:parent.seed.filter(e => e.surfaceOp).length, archived:archive.frame_messages.length,
            artifacts:ids.length, missing});
        } catch (error) {
          // No source paths, raw messages, SQL or stack traces in user-visible errors.
          const message = (error as Error).message;
          results.push({id,error:/^(?:No visible|Unsupported|This session exceeds|Artifact checksum mismatch|Select the original workspace|Stored conversation)/u.test(message)
            ? message : "Could not import this conversation."});
        }
      }
      return Response.json({results});
    } finally { busy = false; }
  };
}
