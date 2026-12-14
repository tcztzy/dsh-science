import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { claudeBundle, claudeUuid, type ClaudeMessage } from "./claude-import.js";
import type { ResearchStore } from "./research.js";

type Source = { id: string; title: string | null; createdAt: number; updatedAt: number; model: string | null };
type Workspace = { id: string; title: string; path: string; attachSession(id: string): Promise<void> };
type Detached = { header: unknown; append(kind: string, data: unknown, intent?: { surfaceOp: "append" }): void; snapshotEvents(): readonly unknown[] };
type Backend = { stat(id: string): Promise<unknown>; create(header: unknown): Promise<{
  append(events: readonly unknown[]): Promise<void>; flush(): Promise<void>; close(): Promise<void>;
}> };
export type ImportHost = {
  sessions: { prepare(id: string, options: { meta: { cwd: string; createdAt: number } }): Detached };
  workspaceRegistry: { list(): Workspace[] };
  sessionData?: {create(id:string,meta:{cwd:string;createdAt:number},options:{seed:readonly unknown[]}):
    Promise<{ flush():Promise<void>; close():Promise<void> }>};
};
const body = z.object({ workspace: z.string().min(1).max(128), sessions: z.array(z.string().regex(claudeUuid)).min(1).max(50) });
const moduleUrl = new URL("../tools/export-claude-science.mjs",import.meta.url).href;
const reader = () => import(moduleUrl) as Promise<{
  listClaudeSessions(root: string): Source[];
  exportClaudeSession(options: { "data-dir": string; session: string; output: string }): { versions: number; messages: number };
}>;

export function seedConversation(session: Pick<Detached,"append">, source: Source, messages: readonly ClaudeMessage[]) {
  session.append("session/title",{title:(source.title || "Claude Science conversation").slice(0,160),messageSeqs:[],source:{kind:"user"}});
  // An imported response is history, not a new provider request. Replay no tool calls or hidden instructions.
  let turn = 0, step = 0, activeStep = false;
  const endStep = () => { if (activeStep) session.append("step/end",{turn,step}); activeStep = false; };
  const endTurn = () => { endStep(); if (turn) session.append("turn/end",{turn,reason:{kind:"completed"}}); };
  for (const entry of [...messages].sort((a,b) => a.index - b.index)) {
    if (!turn || entry.role === "user") {
      endTurn(); session.append("turn/start",{turn:++turn}); step = 0;
    }
    if (!activeStep) { session.append("step/start",{turn,step:++step}); activeStep = true; }
    const content = [{type:"text",text:entry.text}], id = randomUUID();
    if (entry.role === "user") session.append("user/message",{role:"user",id,content,source:{kind:"user"}},{surfaceOp:"append"});
    else {
      session.append("assistant/message",{turn,step,stream:[],
        message:{role:"assistant",id,content,source:{kind:"model",provider:"claude-science-import",model:source.model || "unknown"}}},{surfaceOp:"append"});
      endStep();
    }
  }
  endTurn();

}

export function conversationImport(host: ImportHost, backend: () => Backend | undefined, store: ResearchStore) {
  const root = process.env.DSH_SCIENCE_CLAUDE_DIR || join(homedir(),".claude-science");
  let busy = false;
  return async (request: Request, payload?: unknown): Promise<Response> => {
    const storage = backend();
    if (!storage || typeof host.sessions.prepare !== "function") return Response.json({error:"Native import is not available in this DSH profile."},{status:501});
    const workspaces = host.workspaceRegistry.list();
    if (request.method === "GET") {
      let entries: Source[];
      try { entries = (await reader()).listClaudeSessions(root); }
      catch (error) {
        if ((error as Error).message.includes("unable to open database file")) entries = [];
        else throw error;
      }
      const conversations = await Promise.all(entries.map(async ({id,title,updatedAt}) => ({
        id,title:title || "Untitled conversation",updatedAt, imported:!!(await storage.stat("claude-" + id)),
      })));
      return Response.json({conversations,workspaces:workspaces.map(({id,title}) => ({id,title}))});
    }
    const args = body.safeParse(payload);
    if (!args.success) return Response.json({error:"Select a workspace and up to 50 conversations."},{status:400});
    const workspace = workspaces.find(w => w.id === args.data.workspace);
    if (!workspace) return Response.json({error:"Choose an existing DSH workspace."},{status:400});
    if (busy) return Response.json({error:"An import is already running."},{status:409});
    busy = true;
    try {
      const adapter = await reader();
      const sources = new Map(adapter.listClaudeSessions(root).map(s => [s.id,s]));
      const results = [];
      for (const id of new Set(args.data.sessions)) {
        request.signal.throwIfAborted();
        const source = sources.get(id), sessionId = "claude-" + id;
        if (!source) { results.push({id,error:"Conversation not found."}); continue; }
        const scratch = await mkdtemp(join(tmpdir(),"dsh-import-"));
        try {
          if (await storage.stat(sessionId)) { results.push({id,sessionId,existing:true}); continue; }
          const output = join(scratch,"export");
          adapter.exportClaudeSession({"data-dir":root,session:id,output});
          const bundle = claudeBundle.parse(JSON.parse(await readFile(join(output,"claude-science.json"),"utf8")));
          if (!bundle.messages.length) throw new Error("No visible messages to import.");
          const meta = {cwd:workspace.path,createdAt:source.createdAt};
          if (host.sessionData) {
            const seed: unknown[] = [];
            seedConversation({append(type,data,intent) { seed.push({type,data,seq:seed.length,time:source.createdAt,...intent}); }},source,bundle.messages);
            await store.importClaude(sessionId,output,"claude-science.json");
            const data = await host.sessionData.create(sessionId,meta,{seed});
            try {
              (host.sessions as unknown as {prepare(data:unknown,options:{mode:"create"}):unknown}).prepare(data,{mode:"create"});
              await data.flush();
            } finally { await data.close(); }
          } else {
            const session = host.sessions.prepare(sessionId,{meta});
            seedConversation(session,source,bundle.messages);
            await store.importClaude(sessionId,output,"claude-science.json");
            const handle = await storage.create(session.header);
            try { await handle.append(session.snapshotEvents()); await handle.flush(); }
            finally { await handle.close(); }
          }
          await workspace.attachSession(sessionId);
          results.push({id,sessionId,messages:bundle.messages.length,artifacts:bundle.versions.length});
        } catch (error) {
          // No source paths, raw messages, SQL or stack traces in user-visible errors.
          const message = (error as Error).message;
          results.push({id,error:/^(?:No visible|Unsupported|This session exceeds|Artifact checksum mismatch)/u.test(message)
            ? message : "Could not import this conversation."});
        } finally { await rm(scratch,{recursive:true,force:true}); }
      }
      return Response.json({results});
    } finally { busy = false; }
  };
}
