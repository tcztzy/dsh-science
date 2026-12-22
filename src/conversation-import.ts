import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { listClaudeSessions, readClaudeSession, type ClaudeSession } from "./claude-import.js";
import { claudePlans } from "./claude-history.js";
import type { ImageStore } from "./kernel-tools.js";
import { archiveClaudeImages, claudeAttachments } from "./claude-images.js";
import { errorJson } from "./errors.js";
import type { ArtifactWorkspace } from "./project-artifacts.js";
import type { ResearchStore } from "./research.js";

type Workspace = ArtifactWorkspace & { id: string; path: string; attachSession(id: string): Promise<void> };
type Meta = { cwd: string; createdAt: number; parentSession?: string; origin?: "subagent"; delegationDepth?: number };
type Plan = { id: string; meta: Meta; seed: readonly unknown[] };
type Journal = { root: readonly unknown[]; children: Plan[] };
type Handle = { flush(): Promise<void>; close(): Promise<void> };
type Writer = Handle & { append(events: readonly unknown[]): Promise<void> };
export type Backend = {
  stat(id: string): Promise<{eventCount?: number; header: Partial<Meta>} | undefined>;
  create(header: unknown): Promise<Writer>;
  open(id: string, access: "write"): Promise<Writer & {read(): Promise<{events: readonly unknown[]}>}>;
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

async function resumeSession(storage: Backend, id: string, seed: readonly unknown[]) {
  await writeSession(await storage.open(id, "write"), async handle => {
    const {events} = await handle.read();
    // Native prepare appends this marker after a complete nonempty seed.
    const marker = events[seed.length] as {time:number} | undefined;
    const completed = marker && isDeepStrictEqual(events.slice(seed.length),
      [{type:"session/end-seed",data:{},seq:seed.length,time:marker.time}]);
    if (!isDeepStrictEqual(completed ? events.slice(0,-1) : events, seed.slice(0, events.length))) {
      throw new Error("Stored conversation differs from the interrupted import.");
    }
    if (events.length < seed.length) await handle.append(seed.slice(events.length));
  });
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
      const pending = new Set(store.pendingImports());
      const isImported = async (id: string) => {
        const saved = attached.has(id) && await storage.stat(id);
        return !!saved && saved.eventCount !== 0 && !pending.has(id);
      };
      if (availability) {
        for (const {id} of entries) if (!await isImported(id)) return Response.json({available:true});
        return Response.json({available:false});
      }
      const conversations = await Promise.all(entries.map(async ({id,title,updatedAt,kind,hidden}) => {
        const imported = await isImported(id);
        pending.delete(id);
        return {id,title:title || "Untitled conversation",updatedAt,imported,kind,hidden};
      }));
      for (const id of pending) {
        if (await storage.stat(id)) {
          conversations.push({id,title:"Resume interrupted import " + id, updatedAt:0, imported:false,kind:"agent",hidden:false});
        }
      }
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
          const pending = saved && store.importJournal<Journal>(id);
          if (!pending) {
            sources ??= new Set(listClaudeSessions(root,true).map(s => s.id));
            if (!sources.has(id)) { results.push({id,error:"Conversation not found."}); continue; }
          }
          if (saved) {
            if (saved.header.cwd !== workspace.path) throw new Error("Select the original workspace to retry this import.");
            const saveChildren = async (children:Plan[]) => {
              for (const child of children) {
                const prior = await storage.stat(child.id);
                if (!prior) await createSession(host, storage, child);
                else {
                  if (prior.header.cwd !== workspace.path || prior.header.origin !== "subagent" ||
                    prior.header.parentSession !== child.meta.parentSession) throw new Error("Stored conversation has a different parent.");
                  await resumeSession(storage, child.id, child.seed);
                }
              }
            };
            if (pending) {
              await resumeSession(storage,id,pending.root);
              await saveChildren(pending.children);
            } else if (saved.eventCount === 0) {
              throw new Error("Stored conversation is empty and has no pending import.");
            }
            const existing = workspace.sessionIds.includes(id);
            if (!existing) await workspace.attachSession(id);
            if (pending) store.clearImportJournal(id);
            results.push({id,existing});
            continue;
          }
          const { bundle, archive, history } = readClaudeSession(root,id,true);
          const missingVersions: string[] = [];
          const {ids} = await store.importClaudeBundle(id,join(root,"artifacts"),bundle,"",missingVersions);
          const images = await archiveClaudeImages(root,store.artifactDirectory,archive.frame_messages,
            bundle.versions.filter(v => ids.includes(v.versionId)));
          store.saveImportArchive(id,{...archive, images, missingVersions},workspace.id);
          const saveImage = claudeAttachments(host.attachments, store, id, images.files);
          const plans = await claudePlans(id, workspace.path, archive.frames, history, saveImage);
          const [parent, ...descendants] = plans;
          for (const child of descendants) if (await storage.stat(child.id)) throw new Error("Stored conversation conflicts with a child session.");
          store.saveImportJournal(id,{ root:parent.seed, children:descendants });
          for (const plan of plans) await createSession(host, storage, plan);
          store.clearImportJournal(id);
          await workspace.attachSession(id);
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
