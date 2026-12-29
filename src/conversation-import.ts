import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { claudePreviewDescription, listClaudeSessions, parseClaudeMessage, projectClaudeFiles, readClaudeSession, importMarker, type ClaudeSession } from "./claude-import.js";
import { claudePlans } from "./claude-history.js";
import type { ImageStore } from "./kernel-tools.js";
import { archiveClaudeImages, claudeAttachments } from "./claude-images.js";
import { errorJson } from "./errors.js";
import type { ArtifactWorkspace } from "./project-artifacts.js";
import type { ResearchStore } from "./research.js";

type Workspace = ArtifactWorkspace & { id: string; defaultEnvironmentId: string; attachSession(id: string): Promise<void> };
type Meta = { cwd: string; createdAt: number; parentSession?: string; origin?: "subagent"; delegationDepth?: number };
type Header = Partial<Meta> & { id: string; isSeeded: boolean };
type AgentHandle = { dispose(): Promise<void> };
type StoredEvent = { type: string; seq: number; data: unknown };
export type Backend = {
  stat(id: string): Promise<{header: Header} | undefined>;
  open(id: string, access: "read"): Promise<{
    read(offset?: number, length?: number): Promise<{events: readonly StoredEvent[]}>;
    close(): Promise<void>;
  }>;
};
export type ImportHost = {
  attachments?: ImageStore;
  workspaceRegistry: { list(): Workspace[]; resolveBySession(id: string): Workspace | undefined; environments: { mainDirectory(id: string): string } };
  sessionData: { create(id: string, meta: Meta, options: { seed: readonly unknown[]; signal: AbortSignal }): Promise<unknown> };
  agents: {
    get(id: string): unknown;
    createFromData(data: unknown, options: { signal: AbortSignal }): Promise<AgentHandle>;
    resume(options: { resumeSessionId: string; signal: AbortSignal }): Promise<AgentHandle>;
  };
  sessionProjections: { getProjectionsFromCache(header: Header, keys: string[]): {values: {title?: string | null}} | undefined };
};
const body = z.object({ workspace: z.string().min(1).max(128), sessions: z.array(z.uuid()).min(1).max(50) });
const importDestination = z.object({ workspaceId: z.string().min(1).optional() });

// The first ordinary boundary closes the imported history. DSH owns everything after it.
async function storedImport(storage: Backend, header: Header, seed?: readonly unknown[]) {
  if (header.isSeeded || (!seed && (header.origin || header.parentSession || header.delegationDepth))) return;
  const handle = await storage.open(header.id, "read");
  try {
    const { events } = await handle.read(0, seed && seed.length + 2);
    const end = events.findIndex(e => e.type === "session/end-seed");
    if (end < 1 || events[end].seq !== end || !isDeepStrictEqual(events[end].data, {})) return;
    if (seed ? !isDeepStrictEqual(events.slice(0, end), seed) : events[end - 1].type !== importMarker) return;
    const destination = !seed && importDestination.safeParse(events[end - 1].data);
    if (destination && !destination.success) return;
    return { onlySeed: events.length === end + 1, workspaceId: destination ? destination.data.workspaceId : undefined };
  } finally { await handle.close(); }
}

// A crash can leave the first batch durable before DSH announces the Session.
async function initializeStored(host: ImportHost, header: Header, signal: AbortSignal) {
  if (host.agents.get(header.id) || host.sessionProjections.getProjectionsFromCache(header, ["title"])?.values.title) return;
  const handle = await host.agents.resume({ resumeSessionId: header.id, signal });
  await handle.dispose();
}

export function conversationImport(host: ImportHost, storage: Backend, store: ResearchStore) {
  const root = process.env.DSH_SCIENCE_CLAUDE_DIR || join(homedir(),".claude-science");
  let busy = false;
  return async (request: Request, payload?: unknown): Promise<Response> => {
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
      const isImported = async (id: string) => {
        const record = host.workspaceRegistry.resolveBySession(id) && await storage.stat(id);
        return !!record && !!await storedImport(storage, record.header);
      };
      if (availability) {
        for (const {id} of entries) if (!await isImported(id)) return Response.json({available:true});
        return Response.json({available:false});
      }
      const conversations = await Promise.all(entries.map(async ({id,title,updatedAt,kind,hidden,projectId,projectName}) => {
        const imported = await isImported(id);
        return {id,title:title || "Untitled conversation",updatedAt,imported,kind,hidden,projectId,projectName};
      }));
      return Response.json({conversations,workspaces:workspaces.map(({id,title,defaultEnvironmentId}) =>
        ({id,title,directory:host.workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)}))});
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
          const owner = host.workspaceRegistry.resolveBySession(id);
          if (owner && owner.id !== workspace.id) throw new Error("Conversation belongs to another workspace.");
          const artifactOwner = store.importedArtifactWorkspace(id);
          if (artifactOwner && artifactOwner !== workspace.id) throw new Error("Imported artifacts belong to another workspace.");
          if (saved) {
            const complete = await storedImport(storage, saved.header);
            if (!complete) throw new Error("Stored conversation is incomplete or belongs to another import.");
            const existing = owner?.id === workspace.id;
            if (!existing) {
              const destination = complete.workspaceId ?? artifactOwner;
              if (!destination) throw new Error("Stored conversation has no confirmed destination workspace.");
              if (destination !== workspace.id) throw new Error("Select the original workspace to retry this import.");
            }
            store.associateImportedArtifacts(id, workspace.id);
            if (!existing) {
              if (complete.onlySeed) await initializeStored(host, saved.header, request.signal);
              await workspace.attachSession(id);
            }
            results.push({id,existing});
            continue;
          }
          sources ??= new Set(listClaudeSessions(root,true).map(s => s.id));
          if (!sources.has(id)) { results.push({id,error:"Conversation not found."}); continue; }
          const { bundle, archive, history } = readClaudeSession(root,id,true);
          const missingVersions: string[] = [];
          const verified = await store.stageClaudeBundle(id,join(root,"artifacts"),bundle,"",missingVersions);
          const versions = verified.map(v => v.entry);
          const images = await archiveClaudeImages(root,store.artifactDirectory,archive.frame_messages,versions);
          await projectClaudeFiles(store.home, history.get(id) ?? [], versions);
          const saveImage = claudeAttachments(host.attachments, store, images.files);
          const plans = await claudePlans(id, host.workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId), archive.frames, history, saveImage);
          const [parent, ...descendants] = plans;
          // Retain only source-specific context not represented by the projected conversation.
          const {frame_messages: rawMessages, frames, ...sourceEvidence} = archive;
          const completedCalls = new Map(plans.map(plan=>[plan.id,new Set(plan.seed.flatMap(event=>event.type === "tool/call"
            ? [(event.data as {callId:string}).callId] : []))]));
          const metadata = {workspaceId:workspace.id, images, missingVersions, sourceEvidence,
            sourceFrames:frames.map(frame=>Object.fromEntries(Object.entries(frame).filter(([key])=>
              !["root_frame_id","parent_frame_id","name","model","created_at","updated_at","is_hidden"].includes(key)))),
            unprojected:rawMessages.flatMap(row => {
              const parsed = parseClaudeMessage(row.msg_json);
              const content = parsed.notice ? parsed.blocks : parsed.blocks.filter((b,i) =>
                b._harness_notice || b._saved_artifact || (b.type === "text" && (b.text?.startsWith("[System]") ||
                  claudePreviewDescription(parsed.blocks[i-1], b.text))) ||
                (!["text","tool_use","tool_result","image"].includes(b.type)) ||
                (b.type === "tool_use" && !completedCalls.get(row.frame_id)?.has(b.id ?? "")) ||
                (b.type === "tool_result" && !completedCalls.get(row.frame_id)?.has(b.tool_use_id ?? "")));
              return content.length ? [{frame_id:row.frame_id,idx:row.idx,content}] : [];
            })};
          const last = parent.seed.at(-1) as {time:number};
          const rootPlan = {...parent,seed:[...parent.seed,{type:importMarker,ignorable:true,seq:parent.seed.length,time:last.time,data:JSON.parse(JSON.stringify(metadata))}]};
          // Verify existing children before publishing anything. Only the root joins the workspace.
          const pending = [];
          for (const plan of descendants.reverse()) {
            const prior = await storage.stat(plan.id);
            if (!prior) {
              pending.push(plan);
              continue;
            }
            const { header } = prior;
            const { meta } = plan;
            if (header.cwd !== meta.cwd || header.createdAt !== meta.createdAt || header.origin !== meta.origin ||
                header.parentSession !== meta.parentSession || header.delegationDepth !== meta.delegationDepth) {
              throw new Error("Stored conversation has a different parent or origin.");
            }
            const complete = await storedImport(storage, header, plan.seed);
            if (!complete) throw new Error("Stored conversation differs from the interrupted import.");
            if (complete.onlySeed) pending.push(header);
          }
          await store.commitClaudeBundle(id,bundle,verified);
          const { signal } = request;
          for (const plan of [...pending, rootPlan]) {
            signal.throwIfAborted();
            if ("seed" in plan) {
              const data = await host.sessionData.create(plan.id, plan.meta, { seed: plan.seed, signal });
              const handle = await host.agents.createFromData(data, { signal });
              await handle.dispose();
            } else await initializeStored(host, plan, signal);
          }
          store.associateImportedArtifacts(id,workspace.id);
          await workspace.attachSession(id);
          results.push({id, messages:parent.seed.filter(e => e.surfaceOp && e.type !== "system/message").length, archived:archive.frame_messages.length,
            artifacts:versions.length, missing:missingVersions.length, ...images.missing.length && {missingPreviews:images.missing.length}});
        } catch (error) {
          // No source paths, raw messages, SQL or stack traces in user-visible errors.
          const message = (error as Error).message;
          results.push({id,error:/^(?:No visible|Unsupported|This session exceeds|Artifact checksum mismatch|Select the original workspace|Stored conversation|Conversation belongs|Imported artifacts)/u.test(message)
            ? message : "Could not import this conversation."});
        }
      }
      return Response.json({results});
    } finally { busy = false; }
  };
}
