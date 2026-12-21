import { isAbsolute } from "node:path";
import { ZodError } from "zod";
import { locateTypstQuoteRequestSchema, MAX_TYPST_PDF_BYTES, MAX_TYPST_SOURCE_BYTES, previewTypstDocumentRequestSchema } from "./contracts.js";
import { errorJson, TypstError } from "./errors.js";
import { handleTypstRequest } from "./http.js";
import { kernelTools, type KernelContext, type Session } from "./kernel-tools.js";
import { notebookRoute, type NotebookHost } from "./notebook.js";
import { reviewRunner, type ReviewHost, type ReviewEvent, type ReviewSession } from "./reviewer.js";
import { defaultReviewer, reviewerBackends, reviewerSettings } from "./reviewer-settings.js";
import { conversationImport, type Backend, type ImportHost } from "./conversation-import.js";
import { attachment, privateJson, ResearchStore, researchResponse, sessionToken } from "./research.js";
import { projectArtifacts, projectArtifactSelection } from "./project-artifacts.js";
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

type SessionRecord = Session & { readEvents?(): Promise<readonly ReviewEvent[]> };
type Route = ReturnType<typeof notebookRoute>;
type ReviewServices = ReviewHost & { llm: { listModels(id: string): Promise<readonly { id: string }[]> } };

interface Context {
  tools: { register(tool: ReturnType<typeof kernelTools>["tools"][number] | ReturnType<typeof researchTools>[number] | ReturnType<typeof scienceLookupTool>): () => void };
  inject(services: readonly string[], apply: (ctx: Context & KernelContext) => void): void;
  systemPrompt: { section(section: { name: string; order: number; text: string; interpolate?: boolean }): () => void };
  sessions: { get(id: string): SessionRecord | undefined };
  get(service: "sessionPersistence"): { stat(id: string): Promise<SessionRecord | undefined> } | undefined;
  get(service: "sessionData"): { open(id: string, options: { mode: "read" }): Promise<SessionRecord> } | undefined;
  connection: { fetch: { register(route: Route): () => void } };
  effect(register: () => () => void, label: string): void;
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

function route(ctx: Context, path: string, label: string, fetch: Route["fetch"], methods = ["GET", "POST"]) {
  ctx.effect(() => ctx.connection.fetch.register({
    path: "/api/dsh-science/" + path, methods, requestBody: "buffered", fetch,
  }), "science: " + label);
}

function findSession(ctx: Context, id: string) {
  return ctx.sessions.get(id) ?? ctx.get("sessionPersistence")?.stat(id);
}

function sessionRoute(
  ctx: Context, path: string, label: string, invalid: string | undefined,
  handle: (request: Request, url: URL, id: string, session: SessionRecord) => Promise<Response>,
  methods?: string[],
) {
  route(ctx, path, label, async request => {
    const url = new URL(request.url);
    const id = url.searchParams.get("sessionId");
    if (id && sessionToken.test(id)) {
      const session = await findSession(ctx, id);
      if (session) return handle(request, url, id, session);
    } else if (invalid) return errorJson(400, invalid);
    return errorJson(404, "DSH session not found.");
  }, methods);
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
    for (const tool of [...researchTools(scope, research), ...kernels.tools]) {
      scope.effect(() => scope.tools.register(tool), `science: ${tool.name} tool`);
    }
    scope.effect(() => kernels.close, "science: close kernels");
  });

  ctx.effect(() => ctx.systemPrompt.section({
    name: "science:figure-provenance",
    order: 9010,
    text: figureProvenancePrompt,
    interpolate: false,
  }), "science: scientific figure guidance");

  ctx.inject(["workspaceRegistry"], scope => {
    const { workspaceRegistry } = scope as unknown as Pick<ImportHost, "workspaceRegistry">;
    sessionRoute(scope, "project-artifacts", "project artifact library", "Choose a DSH session.", async (_, url, id) => {
      const workspaces = workspaceRegistry.list();
      if (url.searchParams.get("view") !== "download") return privateJson(await projectArtifacts(research, id, workspaces));
      try {
        const selected = projectArtifactSelection(id, workspaces, url.searchParams.getAll("entry"));
        return attachment(await research.downloadArtifactSelection(selected), "workspace-artifacts.zip", "application/zip");
      } catch (error) {
        return errorJson(400, (error as Error).message);
      }
    }, ["GET"]);
  });

  sessionRoute(ctx, "research", "notebook and provenance API", "A valid DSH session is required.",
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
        return await researchResponse(research, url, id, async () => {
          const source = session.readEvents ? session : await ctx.get("sessionData")?.open(id,{mode:"read"});
          return source?.readEvents?.() ?? [];
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return errorJson(404, "Artifact version not found in this session.");
        if (request.method !== "POST") return errorJson(400, "Could not read the requested science record.");
        const message = (error as Error).message;
        return errorJson(400, message.startsWith("Enter a valid artifact name") ? message : "Could not update this artifact.");
      }
    });

  const review = ctx as unknown as {
    get<K extends keyof ReviewServices>(service: K): ReviewServices[K] | undefined;
    on?(name: "session/event", listener: (session: ReviewSession, event: ReviewEvent) => void): unknown;
  };
  const reviewer = reviewRunner(() => ({ agents: review.get("agents"), subagents: review.get("subagents") }), research);
  ctx.effect(() => reviewer.close, "science: reviewer lifetime");
  review.on?.("session/event", (session, event) => {
    if (event.type === "turn/end") queueMicrotask(() => { void reviewer.turn(session, event).catch(() => {}); });
  });
  sessionRoute(ctx, "reviewer", "reviewer settings", undefined, async (request, url, id) => {
    const backends = reviewerBackends(review.get("subagents"));
    try {
      if (request.method === "GET") return Response.json({
        backends, settings: await research.loadReviewerSettings(id) ?? defaultReviewer,
        runs: await research.loadReviewerRuns(id),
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
        const models = await review.get("llm")?.listModels(provider).catch(() => undefined);
        if (!models?.some(item => item.id === model)) {
          return errorJson(409, "The selected provider does not currently advertise that model.");
        }
      }
      await research.saveReviewerSettings(id, settings);
      reviewer.reset(id);
      return Response.json({ backends, settings });
    } catch { return errorJson(400, "Could not save reviewer settings."); }
  });

  ctx.inject(["workspaceRegistry", "sessionPersistence"], scope => {
    const host = scope as unknown as ImportHost & { sessionPersistence: Backend; get(key: "sessionData"): ImportHost["sessionData"] };
    const { sessions, workspaceRegistry } = host;
    const runImport = conversationImport({ sessions, workspaceRegistry, sessionData: host.get("sessionData") },
      () => host.sessionPersistence, research);
    route(scope, "import", "native conversation import", async request => {
      try {
        return await runImport(request, request.method === "POST" ? await readJson(request, 8192) : undefined);
      } catch { return errorJson(400, "Claude Science history is not available."); }
    });
  });

  const lifetime = new AbortController();
  const preview = new TypstPreviewRuntime(new NodeProcessRuntime(), {
    command: "typst", graceMs: 2000, initialCompileTimeoutMs: 15000,
    maxDiagnosticsBytes: 64 * 1024, maxPdfBytes: MAX_TYPST_PDF_BYTES, maxSourceBytes: MAX_TYPST_SOURCE_BYTES,
  });
  ctx.effect(() => () => {
    lifetime.abort();
    void preview.close();
  }, "science: close Typst previews");

  route(ctx, "typst", "Typst preview API", async request => {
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
          return { cwd, science: {
            previewTypstDocument: (_, req, signal) => preview.preview({
              ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
            }),
            watchTypstDocument: (_, req, changed, closed, signal) => preview.watchChanges({
              ...workspace, ...previewTypstDocumentRequestSchema.parse(req), signal,
            }, changed, closed),
            locateTypstImage: (_, req, signal) => preview.locateImage({ ...workspace, ...req, signal }),
            locateTypstQuote: (_, req, signal) => preview.locateQuote({
              ...workspace, ...locateTypstQuoteRequestSchema.parse(req), signal,
            }),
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
