import { randomUUID } from "node:crypto";
import { z } from "zod";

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
      const url = new URL(request.url);
      // DSH's exact Fetch registry admits only the authenticated owner. Keep
      // the Host's source fence as a second check; do not assume Electron's
      // trusted loopback forwarder retains the renderer's browser headers.
      const connection = host.connection;
      const rejection = connection.requestRejection
        ? connection.requestRejection(request) // Older DSH couples trust with authentication.
        : connection.isTrustedRequest?.(request) ? undefined : 403;
      if (rejection === 401) return Response.json({ error: "Authentication required." }, { status: 401 });
      const site = request.headers.get("sec-fetch-site");
      if (rejection || (site === null ? request.headers.has("origin") : site !== "same-origin")) {
        return Response.json({ error: "Same-origin request required." }, { status: 403 });
      }
      const id = url.searchParams.get("sessionId");
      const agent = id && /^[A-Za-z0-9_-]{1,160}$/u.test(id) ? host.agents.get(id) : undefined;
      if (!id || !agent) return Response.json({ error: "Open this session before running a cell." }, { status: 404 });
      if (request.headers.get("content-type") !== "application/json") return Response.json({ error: "JSON required." }, { status: 415 });
      const text = await request.text();
      if (Buffer.byteLength(text) > 70_000) return Response.json({ error: "Cell request too large." }, { status: 413 });
      let input: z.infer<typeof cell>;
      try { input = cell.parse(JSON.parse(text)); }
      catch { return Response.json({ error: "Provide Python or R code and an optional environment name." }, { status: 400 }); }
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
            ? Response.json({error:result.content.find(block => block.text)?.text ?? "Cell execution failed."}, {status:422})
            : Response.json({ok:true});
        });
      } catch (error) {
        if (!(error instanceof Error && error.message.endsWith("already has active work"))) throw error;
        return Response.json({ error: "Wait for the current execution to finish." }, { status: 409 });
      }
    },
  };
}
