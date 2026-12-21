import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { listClaudeSessions, readClaudeSession, type ClaudeSession, type ClaudeMessage } from "./claude-import.js";
import { archiveClaudeImages } from "./claude-images.js";
import type { ResearchStore } from "./research.js";

type Workspace = { id: string; title: string; path: string; sessionIds: readonly string[]; attachSession(id: string): Promise<void> };
type Detached = { header: unknown; append(kind: string, data: unknown, intent?: { surfaceOp: "append" }): void; snapshotEvents(): readonly unknown[] };
type Writer = {
  append(events: readonly unknown[]): Promise<void>; flush(): Promise<void>; close(): Promise<void>;
};
type Backend = {
  stat(id: string): Promise<{eventCount?: number; header: {cwd?: string}} | undefined>;
  create(header: unknown): Promise<Writer>;
  open(id: string, access: "write"): Promise<Writer & {read(): Promise<{events: readonly unknown[]}>}>;
};
export type ImportHost = {
  sessions: { prepare(id: string, options: { meta: { cwd: string; createdAt: number } }): Detached };
  workspaceRegistry: { list(): Workspace[] };
  sessionData?: {create(id:string,meta:{cwd:string;createdAt:number},options:{seed:readonly unknown[]}):
    Promise<{ flush():Promise<void>; close():Promise<void> }>};
};
const body = z.object({ workspace: z.string().min(1).max(128), sessions: z.array(z.uuid()).min(1).max(50) });

function seedConversation(session: Pick<Detached,"append">, source: ClaudeSession, messages: readonly ClaudeMessage[]) {
  session.append("session/title",{title:(source.title || "Claude Science conversation").slice(0,160),messageSeqs:[],source:{kind:"user"}});
  // An imported response is history, not a new provider request. Replay no tool calls or hidden instructions.
  let turn = 0, step = 0, activeStep = false;
  const endStep = () => { if (activeStep) session.append("step/end",{turn,step}); activeStep = false; };
  const endTurn = () => { endStep(); if (turn) session.append("turn/end",{turn,reason:{kind:"completed"}}); };
  for (const entry of messages) {
    if (!turn || entry.role === "user") {
      endTurn(); session.append("turn/start",{turn:++turn}); step = 0;
    }
    if (!activeStep) { session.append("step/start",{turn,step:++step}); activeStep = true; }
    const content = [{type:"text",text:entry.text}], id = entry.uuid ?? randomUUID();
    if (entry.role === "user") session.append("user/message",{role:"user",id,content,source:{kind:"user"}},{surfaceOp:"append"});
    else {
      session.append("assistant/message",{turn,step,stream:[],
        message:{role:"assistant",id,content,source:{kind:"model",provider:"claude-science-import",model:source.model || "unknown"}}},{surfaceOp:"append"});
      endStep();
    }
  }
  endTurn();
  // Only a turn started under the recorded DSH preset should lock the selection.
  session.append("agent-preset/selected", {agentPreset:"science"});
}

export function conversationImport(host: ImportHost, backend: () => Backend | undefined, store: ResearchStore) {
  const root = process.env.DSH_SCIENCE_CLAUDE_DIR || join(homedir(),".claude-science");
  let busy = false;
  return async (request: Request, payload?: unknown): Promise<Response> => {
    const storage = backend();
    if (!storage || typeof host.sessions.prepare !== "function") return Response.json({error:"Native import is not available in this DSH profile."},{status:501});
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
      const pending = await store.pendingImports();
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
    if (!args.success) return Response.json({error:"Select a workspace and up to 50 conversations."},{status:400});
    const workspace = workspaces.find(w => w.id === args.data.workspace);
    if (!workspace) return Response.json({error:"Choose an existing DSH workspace."},{status:400});
    if (busy) return Response.json({error:"An import is already running."},{status:409});
    busy = true;
    try {
      let sources: Map<string,ClaudeSession> | undefined;
      const results = [];
      for (const id of new Set(args.data.sessions)) {
        request.signal.throwIfAborted();
        try {
          const saved = await storage.stat(id);
          const pending = saved && await store.pendingImport(id);
          if (!pending) {
            sources ??= new Map(listClaudeSessions(root,true).map(s => [s.id,s]));
            if (!sources.has(id)) { results.push({id,error:"Conversation not found."}); continue; }
          }
          if (saved) {
            if (saved.header.cwd !== workspace.path) throw new Error("Select the original workspace to retry this import.");
            if (pending) {
              // A failed append can leave any contiguous prefix, including just the header.
              const handle = await storage.open(id, "write");
              try {
                const {events} = await handle.read();
                if (!isDeepStrictEqual(events, pending.slice(0, events.length))) {
                  throw new Error("Stored conversation differs from the interrupted import.");
                }
                if (events.length < pending.length) await handle.append(pending.slice(events.length));
                await handle.flush();
              } finally { await handle.close(); }
            } else if (saved.eventCount === 0) {
              throw new Error("Stored conversation is empty and has no pending import.");
            }
            const existing = workspace.sessionIds.includes(id);
            if (!existing) await workspace.attachSession(id);
            if (pending) await store.clearPendingImport(id);
            results.push({id,existing});
            continue;
          }
          const source = sources!.get(id)!;
          const { bundle, archive } = readClaudeSession(root,id,true);
          const meta = {cwd:workspace.path,createdAt:source.createdAt};
          const missingVersions: string[] = [];
          const {ids} = await store.importClaudeBundle(id,join(root,"artifacts"),bundle,"",missingVersions);
          const images = await archiveClaudeImages(root,join(store.root(id),"images"),archive.frame_messages,
            bundle.versions.filter(v => ids.includes(v.versionId)));
          await store.saveClaudeHistory(id, {...archive, images, missingVersions});
          if (host.sessionData) {
            const seed: unknown[] = [];
            seedConversation({append(type,data,intent) { seed.push({type,data,seq:seed.length,time:source.createdAt,...intent}); }},source,bundle.messages);
            await store.savePendingImport(id,seed);
            const data = await host.sessionData.create(id,meta,{seed});
            try {
              (host.sessions as unknown as {prepare(data:unknown,options:{mode:"create"}):unknown}).prepare(data,{mode:"create"});
              await data.flush();
            } finally { await data.close(); }
          } else {
            const session = host.sessions.prepare(id,{meta});
            seedConversation(session,source,bundle.messages);
            const seed = session.snapshotEvents();
            await store.savePendingImport(id,seed);
            const handle = await storage.create(session.header);
            try { await handle.append(seed); await handle.flush(); }
            finally { await handle.close(); }
          }
          await store.clearPendingImport(id);
          await workspace.attachSession(id);
          const missing = missingVersions.length + images.missing.length;
          results.push({id, messages:bundle.messages.length, archived:archive.frame_messages.length,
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
