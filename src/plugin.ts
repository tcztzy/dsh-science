import { isAbsolute } from "node:path";
import { ZodError } from "zod";
import { locateTypstQuoteRequestSchema, previewTypstDocumentRequestSchema } from "./contracts.js";
import { TypstError } from "./errors.js";
import { handleTypstRequest } from "./http.js";
import { kernelTools, type KernelContext } from "./kernel-tools.js";
import { notebookRoute, type NotebookHost } from "./notebook.js";
import { reviewRunner, type ReviewHost, type ReviewEvent, type ReviewSession } from "./reviewer.js";
import { defaultReviewer, reviewerBackends, reviewerSettings, type Registry } from "./reviewer-settings.js";
import { conversationImport, type ImportHost } from "./conversation-import.js";
import { ResearchStore, researchResponse } from "./research.js";
import { projectArtifacts, projectArtifactSelection, type ArtifactWorkspace } from "./project-artifacts.js";
import { researchTools } from "./research-tools.js";
import { scienceLookupTool, type ScienceWeb } from "./science-lookup.js";
import { NodeProcessRuntime } from "./process-runner.js";
import { TypstPreviewRuntime } from "./typst-preview.js";

export const name = 'science';
export const inject = ["connection", "sessions", "systemPrompt", "tools"];
const kernelServices = ["sandbox", "sandboxPolicy", "subprocess", "attachments"] as const;

const figureProvenancePrompt = [
  "Record the script and each known input as {path, sha256} in a source manifest alongside the figure. Use a project-relative path for project files and keep the original server path or HTTP URL for remote inputs. Compute SHA-256 from the exact bytes used, not from a URL, filename or previous run.",
  "For PNG exports, also write those records as JSON in the dsh-input-sources text field when possible. Preserve the dsh-plot-source script link in PNG or SVG; use dsh-figure-source when available.",
  "Publish completed workspace outputs with publish_artifact. Persistent Python and R cells are recorded; displayed PNGs are automatically versioned. Copy exact version references ({{artifact:ID}}) from tool output only for internal tool arguments. In replies use titles and version numbers. Never print internal IDs or reference tokens. Use inspect_artifact to recover evidence.",
  "For an annotated archived figure, run the edited plotting code in python or r with version_of set to the annotated version UUID and display one PNG. This records the execution, environment and new version together. Do not publish the same image again.",
  "Mark unknown inputs as Unverified rather than guessing. For an unmodified original photo, record the original file and its SHA-256 without inventing a script. Keep the source manifest outside the document too.",
].join(" ");

const endpoint = "/api/dsh-science/typst";
type Session = { id?: string; header?: { cwd?: string }; readEvents?(): Promise<readonly ReviewEvent[]> };
interface Context {
  tools: { register(tool: ReturnType<typeof kernelTools>["tools"][number] | ReturnType<typeof researchTools>[number] | ReturnType<typeof scienceLookupTool>): () => void };
  inject(services: readonly string[], apply: (ctx: Context & KernelContext) => void): void;
  systemPrompt: { section(section: { name: string; order: number; text: string; interpolate?: boolean }): () => void };
  sessions: { get(id: string): Session | undefined };
  get(service: "sessionPersistence"): { stat(id: string): Promise<Session | undefined> } | undefined;
  get(service: "sessionData"): { open(id: string, options: { mode:"read" }): Promise<Session> } | undefined;
  connection: {
    fetch: { register(route: {
      path: string; methods: string[]; requestBody: "buffered";
      fetch(request: Request): Promise<Response>;
    }): () => void };
  };
  effect(register: () => () => void, label: string): void;
}

async function readBody(request: Request, limit: number): Promise<Buffer> {
  const reader = request.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return Buffer.concat(chunks, size);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new TypstError("The quote request is too large.", "INVALID_REQUEST");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export function apply(ctx: Context): void {
  const research = new ResearchStore();
  ctx.inject(["agents", ...kernelServices], scope => {
    scope.effect(() => scope.connection.fetch.register(notebookRoute(scope as unknown as NotebookHost)), "science: manual notebook cells");
  });
  ctx.inject(["web"], scope => {
    const { web } = scope as unknown as { web: ScienceWeb };
    scope.effect(() => scope.tools.register(scienceLookupTool(web)), "science: public scientific source lookup");
  });
  ctx.inject(kernelServices, scope => {
    const kernels = kernelTools(scope, research);
    for (const tool of researchTools(scope, research)) {
      scope.effect(() => scope.tools.register(tool), `science: ${tool.name} tool`);
    }
    for (const tool of kernels.tools) scope.effect(() => scope.tools.register(tool), `science: ${tool.name} tool`);
    scope.effect(() => kernels.close, "science: close kernels");
  });

  ctx.effect(() => ctx.systemPrompt.section({
    name: "science:figure-provenance",
    order: 9010,
    text: figureProvenancePrompt,
    interpolate: false,
  }), "science: scientific figure guidance");

  ctx.inject(["workspaceRegistry"], scope => {
    const registry = (scope as unknown as {workspaceRegistry: {list(): ArtifactWorkspace[]}}).workspaceRegistry;
    scope.effect(() => scope.connection.fetch.register({
      path:"/api/dsh-science/project-artifacts", methods:["GET"], requestBody:"buffered",
      async fetch(request) {
        const query = new URL(request.url).searchParams;
        const session = query.get("sessionId");
        if (!session || !/^[A-Za-z0-9_-]{1,160}$/u.test(session)) return Response.json({error:"Choose a DSH session."},{status:400});
        if (!scope.sessions.get(session) && !await scope.get("sessionPersistence")?.stat(session)) {
          return Response.json({error:"DSH session not found."},{status:404});
        }
        const workspaces = registry.list();
        if (query.get("view") === "download") {
          try {
            const selected = projectArtifactSelection(session,workspaces,query.getAll("entry"));
            const zip = await research.downloadArtifactSelection(selected);
            return new Response(Buffer.from(zip),{headers:{
              "content-type":"application/zip","content-disposition":'attachment; filename="workspace-artifacts.zip"',
              "x-content-type-options":"nosniff","cache-control":"private, no-store",
            }});
          } catch (error) {
            return Response.json({error:(error as Error).message},{status:400});
          }
        }
        return Response.json(await projectArtifacts(research,session,workspaces),{headers:{"cache-control":"private, no-store"}});
      },
    }), "science: project artifact library");
  });

  ctx.effect(() => ctx.connection.fetch.register({
    path: "/api/dsh-science/research", methods: ["GET", "POST"], requestBody: "buffered",
    async fetch(request) {
      const url = new URL(request.url);
      const id = url.searchParams.get("sessionId");
      if (!id || !/^[A-Za-z0-9_-]{1,160}$/u.test(id)) return Response.json({ error: "A valid DSH session is required." }, { status: 400 });
      const session = ctx.sessions.get(id) ?? await ctx.get("sessionPersistence")?.stat(id);
      if (!session) return Response.json({ error: "DSH session not found." }, { status: 404 });
      try {
        if (request.method === "POST") {
          const version = url.searchParams.get("version");
          if (!version || request.headers.get("content-type") !== "application/json") {
            return Response.json({ error: "Select an artifact to rename." }, { status: 400 });
          }
          const { name, flag, value, restore } = JSON.parse((await readBody(request, 4096)).toString("utf8"));
          if (restore === true) return Response.json(await research.restoreVersion(id, version));
          if (flag === "starred" || flag === "hidden") {
            await research.setArtifactFlag(id, version, flag, value);
            return Response.json({ flag, value });
          }
          return Response.json({ name: await research.renameArtifact(id, version, name) });
        }
        return await researchResponse(research, url, id, async () => {
          const source = session.readEvents ? session : await ctx.get("sessionData")?.open(id,{mode:"read"});
          return source?.readEvents?.() ?? [];
        });
      }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return Response.json({ error: "Artifact version not found in this session." }, { status: 404 });
        const message = (error as Error).message;
        return Response.json({ error: request.method === "POST"
          ? message.startsWith("Enter a valid artifact name") ? message : "Could not update this artifact."
          : "Could not read the requested science record." }, { status: 400 });
      }
    },
  }), "science: notebook and provenance API");

  const reviewCtx = ctx as unknown as {
    get<K extends keyof ReviewHost>(key:K):ReviewHost[K];
    on?(name:"session/event",listener:(session:ReviewSession,event:ReviewEvent)=>void):unknown;
  };
  const reviewer = reviewRunner(() => ({agents:reviewCtx.get("agents"),subagents:reviewCtx.get("subagents")}),research);
  ctx.effect(() => reviewer.close,"science: reviewer lifetime");
  reviewCtx.on?.("session/event",(session,event) => {
    if (event.type === "turn/end") queueMicrotask(() => { void reviewer.turn(session,event).catch(() => {}); });
  });
  ctx.effect(() => ctx.connection.fetch.register({
    path: "/api/dsh-science/reviewer", methods: ["GET", "POST"], requestBody: "buffered",
    async fetch(request) {
      const id = new URL(request.url).searchParams.get("sessionId");
      if (!id || !/^[A-Za-z0-9_-]{1,160}$/u.test(id) || !(ctx.sessions.get(id) ?? await ctx.get("sessionPersistence")?.stat(id))) {
        return Response.json({error:"DSH session not found."},{status:404});
      }
      const backends = reviewerBackends((ctx as unknown as {get(key:string):Registry|undefined}).get("subagents"));
      try {
        if (request.method === "GET") return Response.json({backends,settings:await research.loadReviewerSettings(id) ?? defaultReviewer,
          runs:await research.loadReviewerRuns(id)});
        if (new URL(request.url).searchParams.get("action") === "run") {
          try { return Response.json({run:await reviewer.start(id)}); }
          catch (error) { return Response.json({error:(error as Error).message},{status:409}); }
        }
        const settings = reviewerSettings.parse(JSON.parse((await readBody(request,4096)).toString("utf8")));
        const option = backends.find(item => item.id === settings.backend && item.status === "ready");
        if (!option) {
          return Response.json({error:"The selected reviewer backend is unavailable."},{status:409});
        }
        if (settings.model) {
          if (!option.modelOverride) return Response.json({error:"This adapter uses its own model configuration."},{status:409});
          const llm = (ctx as unknown as {get(key:string): {listModels(id:string):Promise<readonly {id:string}[]>}|undefined}).get("llm");
          const models = await llm?.listModels(settings.model.provider).catch(() => undefined);
          if (!models?.some(model => model.id === settings.model!.model)) {
            return Response.json({error:"The selected provider does not currently advertise that model."},{status:409});
          }
        }
        await research.saveReviewerSettings(id,settings);
        reviewer.reset(id);
        return Response.json({backends,settings});
      } catch { return Response.json({error:"Could not save reviewer settings."},{status:400}); }
    },
  }), "science: reviewer settings");
  ctx.inject(["workspaceRegistry", "sessionPersistence"], scope => {
    const host = scope as unknown as ImportHost & { sessionPersistence: Parameters<typeof conversationImport>[1] extends () => infer B ? B : never };
    const fetchService = scope as unknown as {get(key:string):ImportHost["sessionData"]};
    const runImport = conversationImport({sessions:host.sessions,workspaceRegistry:host.workspaceRegistry,
      sessionData:fetchService.get("sessionData")}, () => host.sessionPersistence, research);
    scope.effect(() => scope.connection.fetch.register({
      path: "/api/dsh-science/import", methods: ["GET", "POST"], requestBody: "buffered",
      async fetch(request) {
        try {
          const input = request.method === "POST" ? JSON.parse((await readBody(request,8192)).toString("utf8")) : undefined;
          return await runImport(request,input);
        } catch { return Response.json({error:"Claude Science history is not available."},{status:400}); }
      },
    }), "science: native conversation import");
  });
  const lifetime = new AbortController();
  const preview = new TypstPreviewRuntime(new NodeProcessRuntime(), {
    command: "typst", graceMs: 2000, initialCompileTimeoutMs: 15000,
    maxDiagnosticsBytes: 64 * 1024, maxPdfBytes: 32 * 1024 * 1024, maxSourceBytes: 1024 * 1024,
  });
  ctx.effect(() => () => {
    lifetime.abort();
    void preview.close();
  }, "science: close Typst previews");

  ctx.effect(() => ctx.connection.fetch.register({
    path: endpoint, methods: ["GET", "POST"], requestBody: "buffered",
    async fetch(request) {
      const url = new URL(request.url);
      const sessionId = url.searchParams.get("sessionId");
      if (!sessionId) return Response.json({ error: "sessionId is required." }, { status: 400 });
      try {
        const result = await handleTypstRequest(request, url, sessionId, {
          readBody, json: (value, status) => Response.json(value, { status }), lifetime: lifetime.signal,
          async workspace(id) {
            const session = ctx.sessions.get(id) ?? await ctx.get("sessionPersistence")?.stat(id);
            const cwd = session?.header?.cwd;
            if (!cwd || !isAbsolute(cwd)) throw new TypstError("Select a DSH session with a workspace.", "INVALID_REQUEST");
            const workspace = { workspaceKey: cwd, workspaceRoot: cwd };
            return {
              cwd,
              science: {
                previewTypstDocument: (_, req, signal) => preview.preview({
                  ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
                }),
                watchTypstDocument: (_, req, changed, closed, signal) => preview.watchChanges({
                  ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
                }, changed, closed),
                locateTypstImage: (_, req, signal) => preview.locateImage({ ...workspace, ...req, signal }),
                locateTypstQuote: async (_, req, signal) => preview.locateQuote({
                  ...workspace, ...locateTypstQuoteRequestSchema.parse(req), signal,
                }),
              },
            };
          },
        });
        return result ?? Response.json({ error: "Unsupported Typst request." }, { status: 400 });
      } catch (error) {
        const status = error instanceof TypstError ? (error.code === "REVISION_CONFLICT" ? 409 : 400)
          : error instanceof ZodError || error instanceof SyntaxError ? 400 : 500;
        return Response.json({
          error: error instanceof Error ? error.message : "Typst preview failed.",
        }, { status });
      }
    },
  }), "science: Typst preview API");
}
