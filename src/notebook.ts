import { randomUUID } from "node:crypto";
import { z } from "zod";
import { errorJson } from "./errors.js";
import { sessionToken } from "./research.js";

const cell = z.strictObject({ language: z.enum(["python", "r"]), code: z.string().max(65536).regex(/\S/u),
  environment: z.string().min(1).max(64).optional() });
type Agent = { runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> };
type RequestFacts = { headers: Headers };
export type NotebookHost = {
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
  return { path: "/api/dsh-science/notebook", methods: ["POST"], requestBody: "buffered" as const,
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
      if (headers.get("content-type") !== "application/json") return errorJson(415, "JSON required.");
      const text = await request.text();
      if (Buffer.byteLength(text) > 70_000) return errorJson(413, "Cell request too large.");
      let input: z.infer<typeof cell>;
      try { input = cell.parse(JSON.parse(text)); }
      catch { return errorJson(400, "Provide Python or R code and an optional environment name."); }
      // Claim the agent's idle phase. DSH queues incoming turns until the cell finishes.
      try {
        return agent.runMaintenance(async signal => {
          const {results} = await host.tools.execute({
            calls: [{type:"tool-call", id:randomUUID(), name:input.language,
              arguments:JSON.stringify({code:input.code, environment:input.environment, human_description:"Manual notebook cell"})}],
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
