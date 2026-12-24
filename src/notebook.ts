import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorJson } from "./errors.js";
import { sessionToken } from "./research.js";
import { inspectNotebook } from "./notebook-file.js";
import { realpath } from "node:fs/promises";
import { isRemote,policyModes } from "./research-tools.js";
import type { KernelContext,Session } from "./kernel-tools.js";

const cell = z.strictObject({ language: z.enum(["python", "r"]), code: z.string().max(65536).regex(/\S/u),
  notebook:z.string().min(1).max(1024),cell_index:z.int().nonnegative().optional(),expected_source:z.string().optional(),
  environment: z.string().min(1).max(64).optional() });
type Agent = { session?:Session; runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> };
type RequestFacts = { headers: Headers };
export type NotebookHost = {
  get?:KernelContext["get"]; sandboxPolicy?:KernelContext["sandboxPolicy"];
  connection: {
    isTrustedRequest?(request: RequestFacts): boolean;
    requestRejection?(request: RequestFacts): 401 | 403 | undefined;
  };
  agents: { get(id: string): Agent | undefined };
  tools: { execute(input: { calls: {type:"tool-call"; id:string; name:string; arguments:string}[]; agent: Agent; signal: AbortSignal }):
    Promise<{results: {result: {isError?: boolean; content: {text?: string}[]}}[]}> };
};

/** Dispatch through DSH policy hooks, never directly through kernel.execute. */
export function notebookRoute(host: NotebookHost) {
  return { path: "/api/dsh-science/notebook", methods: ["GET","POST"], requestBody: "buffered" as const,
    async fetch(request: Request): Promise<Response> {
      const { headers } = request;
      // DSH's exact Fetch registry admits only the authenticated owner. Keep
      // the Host's source fence as a second check; do not assume Electron's
      // trusted loopback forwarder retains the renderer's browser headers.
      const connection = host.connection;
      const rejection = connection.requestRejection
        ? connection.requestRejection(request) // Older DSH couples trust with authentication.
        : connection.isTrustedRequest?.(request) ? undefined : 403;
      if (rejection === 401) return errorJson(401, "Authentication required.");
      const site = headers.get("sec-fetch-site");
      if (rejection || (site === null ? headers.has("origin") : site !== "same-origin")) {
        return errorJson(403, "Same-origin request required.");
      }
      const id = new URL(request.url).searchParams.get("sessionId");
      const agent = id && sessionToken.test(id) ? host.agents.get(id) : undefined;
      if (!agent) return errorJson(404, "Open this session before running a cell.");
      if (request.method==="GET") {
        const root=agent.session?.header?.cwd;
        const path=new URL(request.url).searchParams.get("path");
        if (!root || !path || !agent.session) return errorJson(400,"Choose a workspace-relative notebook path.");
        try {
          if(!host.get || !host.sandboxPolicy || isRemote({get:host.get.bind(host),sandboxPolicy:host.sandboxPolicy},{agent:{session:agent.session},signal:request.signal},agent.session)) {
            return errorJson(403,"Choose a local workspace notebook.");
          }
          const policy=host.sandboxPolicy.resolve({session:agent.session});
          if(!policyModes.includes(policy.mode) || await realpath(policy.workspaceRoot)!==await realpath(root)) return errorJson(403,"Notebook is outside the permitted workspace.");
          return Response.json(await inspectNotebook(root,path));
        }
        catch(error) {return errorJson(400,error instanceof Error ? error.message : "Could not open notebook.");}
      }
      if (headers.get("content-type") !== "application/json") return errorJson(415, "JSON required.");
      const text = await request.text();
      if (Buffer.byteLength(text) > 140_000) return errorJson(413, "Cell request too large.");
      let input: z.infer<typeof cell>;
      try { input = cell.parse(JSON.parse(text)); }
      catch { return errorJson(400, "Provide a workspace-relative notebook, Python or R code and optional existing cell selection."); }
      // Claim the agent's idle phase. DSH queues incoming turns until the cell finishes.
      try {
        return agent.runMaintenance(async signal => {
          const {results} = await host.tools.execute({
            calls: [{type:"tool-call", id:randomUUID(), name:input.language,
              arguments:JSON.stringify({code:input.code, notebook:input.notebook,cell_index:input.cell_index,expected_source:input.expected_source,environment:input.environment, human_description:"Manual notebook cell"})}],
            agent, signal:AbortSignal.any([signal,request.signal]),
          });
          const {result} = results[0];
          return result.isError
            ? errorJson(422, result.content.find(block => block.text)?.text ?? "Cell execution failed.")
            : Response.json({ok:true});
        });
      } catch (error) {
        if (!(error instanceof Error && error.message.endsWith("already has active work"))) throw error;
        return errorJson(409, "Wait for the current execution to finish.");
      }
    },
  };
}
