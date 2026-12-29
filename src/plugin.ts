import { isAbsolute } from "node:path";
import { ZodError } from "zod";
import Schema from "@deepseek-ai/schemastery";
import { restrictReviewer } from "./reviewer-tools.js";
import { locateTypstQuoteRequestSchema, MAX_TYPST_PDF_BYTES, MAX_TYPST_SOURCE_BYTES, previewTypstDocumentRequestSchema, type PreviewTypstDocumentRequest } from "./contracts.js";
import { errorJson, TypstError } from "./errors.js";
import { handleTypstRequest } from "./http.js";
import { kernelTools, type KernelContext, type Session } from "./kernel-tools.js";
import { notebookRoute, type NotebookHost } from "./notebook.js";
import { reviewRunner, defaultReviewInstruction, type Agent, type ReviewHost, type ReviewEvent } from "./reviewer.js";
import { reviewerBackends, reviewerSettings, openAssessmentSettings, type AssessmentStorageDomain } from "./reviewer-settings.js";
import { conversationImport, type Backend, type ImportHost } from "./conversation-import.js";
import { attachment, privateJson, ResearchStore, researchResponse, sessionToken } from "./research.js";
import { projectArtifacts, projectArtifactSelection } from "./project-artifacts.js";
import { assessmentTool,researchTools } from "./research-tools.js";
import { scienceLookupTool, type ScienceWeb } from "./science-lookup.js";
import { localSubprocess, type PreviewHost } from "./subprocess.js";
import { TypstPreviewRuntime } from "./typst-preview.js";

export const name = 'science';
export const Config=Schema.object({
  provider:Schema.union(["spawn","fork","acp","codex","claude-code"].map(value=>Schema.const(value)))
    .default("spawn").description("Review backend. Only execution methods with scoped access and restricted writes can run."),
  reviewInstruction:Schema.string().role("textarea").max(12000).default(defaultReviewInstruction)
    .description("Instructions given to the independent reviewer, in addition to the evidence and output contract."),
});
type ScienceConfig={provider:string;reviewInstruction:string};
type Commands={register(definition:{name:string;description:string;input:{hint:string};handler(invocation:{agent:Agent;rawInput:string}):Promise<{kind:"success"|"error";text:string}>}):()=>void};
export const inject = ["connection", "sessions", "systemPrompt", "tools"];
const kernelServices = ["sandbox", "sandboxPolicy", "subprocess", "attachments"] as const;

const figureProvenancePrompt = [
  "Record the script and each known input as {path, sha256} in a source manifest alongside the figure. Use a project-relative path for project files and keep the original server path or HTTP URL for remote inputs. Compute SHA-256 from the exact bytes used, not from a URL, filename or previous run.",
  "For PNG exports, also write those records as JSON in the dsh-input-sources text field when possible. Preserve the dsh-plot-source script link in PNG or SVG; use dsh-figure-source when available.",
  "Publish completed workspace outputs with publish_artifact. Persistent Python and R cells are recorded; displayed PNGs are automatically versioned. Copy exact version references ({{artifact:ID}}) from tool output only for internal tool arguments. In replies use titles and version numbers. Never print internal IDs or reference tokens. Use inspect_artifact to recover evidence.",
  "For an annotated archived figure, run the edited plotting code in python or r with version_of set to the annotated version UUID and display one PNG. This records the execution, environment and new version together. Do not publish the same image again.",
  "Use record_assessment to record a scientific claim, its verdict and concrete evidence after evaluating it. Any task-specific child agent may do this; cite the exact source and distinguish support, challenge and insufficient evidence.",
  "Mark unknown inputs as Unverified rather than guessing. For an unmodified original photo, record the original file and its SHA-256 without inventing a script. Keep the source manifest outside the document too.",
].join(" ");

type SessionRecord = Session & { readEvents?(): Promise<readonly ReviewEvent[]> };
type Route = ReturnType<typeof notebookRoute>;
type Services = Pick<ReviewHost,"subagents"> & {
  attachments: ImportHost["attachments"];
  ssh: unknown;
  llm: { listModels(id: string): Promise<readonly { id: string }[]> };
  sessionPersistence: Backend;
  storageDomain:AssessmentStorageDomain;
  sessionData: ImportHost["sessionData"] & { open(id: string, options: { mode: "read" }): Promise<SessionRecord> };
};

interface Context {
  on(event:"agent/created", listener:(payload:{agent:Parameters<typeof restrictReviewer>[0]})=>Promise<undefined>):void;
  tools: { register(tool: ReturnType<typeof kernelTools>["tools"][number] | ReturnType<typeof researchTools>[number] | ReturnType<typeof assessmentTool> | ReturnType<typeof scienceLookupTool>): void };
  inject<T>(services: readonly string[], apply: (ctx: Context & T) => void | (() => void) | Promise<void>): void;
  systemPrompt: { section(section: { name: string; order: number; text: string; interpolate?: boolean }): () => void };
  sessions: { get(id: string): SessionRecord | undefined };
  get<K extends keyof Services>(service: K): Services[K] | undefined;
  connection: { fetch: { register(route: Route): void } };
  effect(register: () => () => void | Promise<void>, label: string): void;
}

async function readBody(request: Request, limit: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) throw new TypstError("The quote request is too large.", "INVALID_REQUEST");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

async function readJson(request: Request, limit = 4096) {
  return JSON.parse((await readBody(request, limit)).toString("utf8"));
}

function route(ctx: Context, path: string, fetch: Route["fetch"], methods = ["GET", "POST"]) {
  ctx.connection.fetch.register({
    path: "/api/dsh-science/" + path, methods, requestBody: "buffered", fetch,
  });
}

function findSession(ctx: Context, id: string) {
  return ctx.sessions.get(id) ?? ctx.get("sessionPersistence")?.stat(id);
}

function sessionRoute(
  ctx: Context, path: string, invalid: string | undefined,
  handle: (request: Request, url: URL, id: string, session: SessionRecord) => Promise<Response>,
  methods?: string[],
) {
  route(ctx, path, async request => {
    const url = new URL(request.url);
    const id = url.searchParams.get("sessionId");
    if (id && sessionToken.test(id)) {
      const session = await findSession(ctx, id);
      if (session) return handle(request, url, id, session);
    } else if (invalid) return errorJson(400, invalid);
    return errorJson(404, "DSH session not found.");
  }, methods);
}

async function assessmentOwner(ctx:Context,id:string) {
  const seen=new Set<string>();
  while(!seen.has(id)) {
    seen.add(id);
    const header=ctx.sessions.get(id)?.header ?? (await ctx.get("sessionPersistence")?.stat(id))?.header;
    if(!header) throw new Error("DSH session not found.");
    if(header.origin!=="subagent") return id;
    if(!header.parentSession) throw new Error("Subagent parent is unavailable.");
    id=header.parentSession;
  }
  throw new Error("Invalid DSH session lineage.");
}
async function nativeEvents(ctx:Context,id:string):Promise<readonly ReviewEvent[]> {
  const session=ctx.sessions.get(id);
  if(session?.readEvents) return session.readEvents();
  const storage=ctx.get("sessionPersistence");
  if(!storage || !await storage.stat(id)) return [];
  const source=await ctx.get("sessionData")?.open(id,{mode:"read"});
  if(source?.readEvents) return source.readEvents();
  const handle=await storage.open(id,"read");
  try{return (await handle.read()).events as readonly ReviewEvent[];}finally{await handle.close();}
}

export function apply(ctx: Context, config: ScienceConfig = {provider:"spawn",reviewInstruction:defaultReviewInstruction}): void {
  let workspaceRegistry: ImportHost["workspaceRegistry"] | undefined;
  const research = new ResearchStore(undefined, session => workspaceRegistry?.list().find(w => w.sessionIds.includes(session))?.id);
  ctx.effect(() => () => research.close(), "science: metadata catalog");
  ctx.tools.register(assessmentTool(research,{owner:id=>assessmentOwner(ctx,id),events:id=>nativeEvents(ctx,id)}));
  ctx.inject<NotebookHost>(["agents", ...kernelServices], scope => {
    scope.connection.fetch.register(notebookRoute(scope));
  });
  ctx.inject<{ web: ScienceWeb }>(["web"], scope => {
    scope.tools.register(scienceLookupTool(scope.web));
  });
  ctx.inject<KernelContext>(kernelServices, scope => {
    const kernels = kernelTools(scope, research);
    for (const tool of [...researchTools(scope,research), ...kernels.tools]) {
      scope.tools.register(tool);
    }
    return kernels.close;
  });

  ctx.effect(() => ctx.systemPrompt.section({
    name: "science:figure-provenance",
    order: 9010,
    text: figureProvenancePrompt,
    interpolate: false,
  }), "science: scientific figure guidance");

  ctx.inject<Pick<ImportHost, "workspaceRegistry">>(["workspaceRegistry"], scope => {
    workspaceRegistry = scope.workspaceRegistry;
    sessionRoute(scope, "project-artifacts", "Choose a DSH session.", async (_, url, id) => {
      const workspaces = scope.workspaceRegistry.list();
      if (url.searchParams.get("view") !== "download") return privateJson(await projectArtifacts(research, id, workspaces));
      try {
        const selected = projectArtifactSelection(id, workspaces, url.searchParams.getAll("entry"));
        return attachment(await research.downloadArtifactSelection(selected), "workspace-artifacts.zip", "application/zip");
      } catch (error) {
        return errorJson(400, (error as Error).message);
      }
    }, ["GET"]);
  });

  sessionRoute(ctx, "research", "A valid DSH session is required.",
    async (request, url, id, session) => {
      try {
        if (request.method === "POST") {
          const version = url.searchParams.get("version");
          if (!version || request.headers.get("content-type") !== "application/json") {
            return errorJson(400, "Select an artifact to rename.");
          }
          const { name, flag, value, restore } = await readJson(request);
          if (restore === true) return Response.json(await research.restoreVersion(id, version));
          if (flag === "starred" || flag === "hidden") {
            await research.setArtifactFlag(id, version, flag, value);
            return Response.json({ flag, value });
          }
          return Response.json({ name: await research.renameArtifact(id, version, name) });
        }
        return await researchResponse(research, url, id, async (child = id) => {
          if (child !== id) {
            const storage = ctx.get("sessionPersistence");
            let ancestor = child;
            const seen = new Set<string>();
            while (ancestor !== id) {
              if (seen.has(ancestor)) return [];
              seen.add(ancestor);
              const header = (await storage?.stat(ancestor))?.header;
              if (header?.origin !== "subagent" || !header.parentSession) return [];
              ancestor = header.parentSession;
            }
          }
          const target = child === id ? session : ctx.sessions.get(child);
          const source = target?.readEvents ? target : await ctx.get("sessionData")?.open(child,{mode:"read"});
          if (source?.readEvents) return source.readEvents();
          const handle = await ctx.get("sessionPersistence")?.open(child,"read");
          if (!handle) return [];
          try { return (await handle.read()).events as readonly ReviewEvent[]; } finally { await handle.close(); }
        },()=>assessmentOwner(ctx,id));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return errorJson(404, "Artifact version not found in this session.");
        if (request.method !== "POST") return errorJson(400, "Could not read the requested science record.");
        const message = (error as Error).message;
        return errorJson(400, message.startsWith("Enter a valid artifact name") ? message : "Could not update this artifact.");
      }
    });

  ctx.inject<ReviewHost & {storageDomain:AssessmentStorageDomain}>(["agents","sessionQuery","userQuestions","workspaceRegistry","storageDomain"], async scope => {
    const settingsStore=await openAssessmentSettings(scope.storageDomain,{backend:config.provider});
    scope.effect(()=>settingsStore.close,"science: native session assessment settings");
    scope.on("agent/created",async ({agent})=>{
      const binding=settingsStore.getReview(agent.id);
      if(binding) restrictReviewer(agent,binding,research,scope);
      return undefined;
    });
    const reviewer=reviewRunner({agents:scope.agents,sessionQuery:scope.sessionQuery,workspaceRegistry:scope.workspaceRegistry,userQuestions:scope.userQuestions,subagents:scope.get("subagents"),get:name=>scope.get(name)},research,settingsStore,config.reviewInstruction);
    scope.effect(() => reviewer.close, "science: reviewer lifetime");
    scope.inject<{commands:Commands}>(["commands"], commandScope => {
      commandScope.commands.register({
        name:"review",description:"Independently review the conversation and recorded evidence",
        input:{hint:"[optional review focus]"},
        async handler({agent,rawInput}) {
          try {
            const run=await reviewer.start(agent.id,rawInput);
            return {kind:"success",text:run?"Review started. Open the Review Session from Reviewer.":"Review cancelled."};
          } catch(error) {
            return {kind:"error",text:(error as Error).message};
          }
        },
      });
    });
    sessionRoute(scope, "reviewer", undefined, async (request, url, id) => {
      const backends = reviewerBackends(scope.get("subagents"),scope.agents);
      try {
        if (request.method === "GET") return Response.json({
          backends, settings:settingsStore.load(id),
          runs: await reviewer.runs(id),
        });
        if (url.searchParams.get("action") === "run") {
          try { return Response.json({ run: await reviewer.start(id) }); }
          catch (error) { return errorJson(409, (error as Error).message); }
        }
        const settings = reviewerSettings.parse(await readJson(request));
        const option = backends.find(item => item.id === settings.backend && item.status === "ready");
        if (!option) return errorJson(409, "The selected reviewer backend is unavailable.");
        if (settings.model) {
          if (!option.modelOverride) return errorJson(409, "This adapter uses its own model configuration.");
          const { provider, model } = settings.model;
          const models = await scope.get("llm")?.listModels(provider).catch(() => undefined);
          if (!models?.some(item => item.id === model)) {
            return errorJson(409, "The selected provider does not currently advertise that model.");
          }
        }
        await settingsStore.save(id, settings);
        return Response.json({ backends, settings });
      } catch { return errorJson(400, "Could not save reviewer settings."); }
    });
  });

  ctx.inject<ImportHost & { sessionPersistence: Backend }>(["workspaceRegistry", "sessionPersistence", "sessionData", "agents", "sessionProjections"], scope => {
    const { agents, sessionProjections, workspaceRegistry, sessionData } = scope;
    const runImport = conversationImport({
      agents, sessionProjections, workspaceRegistry, sessionData,
      get attachments() { return scope.get("attachments"); },
    }, scope.sessionPersistence, research);
    route(scope, "import", async request => {
      try {
        return await runImport(request, request.method === "POST" ? await readJson(request, 8192) : undefined);
      } catch { return errorJson(400, "Claude Science history is not available."); }
    });
  });

  ctx.inject(["subprocess"], registerTypst);
}

function registerTypst(ctx: Context & { subprocess: PreviewHost }) {
  const lifetime = new AbortController();
  const preview = new TypstPreviewRuntime(ctx.get("ssh") ? localSubprocess : ctx.subprocess, {
    command: "typst", graceMs: 2000, initialCompileTimeoutMs: 15000,
    maxDiagnosticsBytes: 64 * 1024, maxPdfBytes: MAX_TYPST_PDF_BYTES, maxSourceBytes: MAX_TYPST_SOURCE_BYTES,
  });
  ctx.effect(() => () => {
    lifetime.abort();
    return preview.close();
  }, "science: close Typst previews");

  route(ctx, "typst", async request => {
    const url = new URL(request.url);
    const sessionId = url.searchParams.get("sessionId");
    if (!sessionId) return errorJson(400, "sessionId is required.");
    try {
      const result = await handleTypstRequest(request, url, sessionId, {
        readBody, json: (value, status) => Response.json(value, { status }), lifetime: lifetime.signal,
        async workspace(id) {
          const cwd = (await findSession(ctx, id))?.header?.cwd;
          if (!cwd || !isAbsolute(cwd)) throw new TypstError("Select a DSH session with a workspace.", "INVALID_REQUEST");
          const workspace = { workspaceKey: cwd, workspaceRoot: cwd };
          const document = (req: PreviewTypstDocumentRequest, signal: AbortSignal) =>
            ({ ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal });
          return { cwd, science: {
            previewTypstDocument: (_, req, signal) => preview.preview(document(req, signal)),
            watchTypstDocument: (_, req, changed, closed, signal) => preview.watchChanges(document(req, signal), changed, closed),
            locateTypstImage: (_, req, signal) => preview.locateImage({ ...workspace, ...req, signal }),
            locateTypstQuote: (_, req, signal) => preview.locateQuote({ ...workspace, ...locateTypstQuoteRequestSchema.parse(req), signal }),
          } };
        },
      });
      return result ?? errorJson(400, "Unsupported Typst request.");
    } catch (error) {
      const status = error instanceof TypstError ? (error.code === "REVISION_CONFLICT" ? 409 : 400)
        : error instanceof ZodError || error instanceof SyntaxError ? 400 : 500;
      return errorJson(status, error instanceof Error ? error.message : "Typst preview failed.");
    }
  });
}
