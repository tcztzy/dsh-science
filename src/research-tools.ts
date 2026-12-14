import { isAbsolute } from "node:path";
import type { KernelContext } from "./kernel-tools.js";
import type { ResearchStore } from "./research.js";

type Scope = Pick<KernelContext, "sandboxPolicy" | "get">;
type Session = Parameters<Scope["sandboxPolicy"]["resolve"]>[0]["session"];
type Call = { agent?: { session: Session }; signal: AbortSignal; host?: unknown };

function localWorkspace(ctx: Scope, call: Call) {
  call.signal.throwIfAborted();
  const session = call.agent?.session;
  const root = session?.header?.cwd;
  if (!session?.id || !root || !isAbsolute(root)) throw new Error("Open a DSH session with a workspace.");
  if (call.host || ctx.get("ssh") || ctx.get("toolExecHosts")?.selectionOf(session)) {
    throw new Error("Publish from the local DSH workspace after bringing the intended remote result into it.");
  }
  const policy = ctx.sandboxPolicy.resolve({ session });
  if (!["read-only", "workspace-write", "danger-full-access"].includes(policy.mode)) throw new Error("Cannot resolve workspace permissions.");
  // Do not read from a different directory than the effective DSH boundary.
  if (policy.workspaceRoot !== root) throw new Error("The current sandbox root differs from the session workspace.");
  return { id: session.id, root };
}

export function researchTools(ctx: Scope, store: ResearchStore) {
  return [{
    name: "publish_artifact",
    description: "Archive a workspace output as a versioned scientific artifact. Exact bytes are saved. Optional source and input files are captured or hashed, but not claimed as execution evidence.",
    parameters: { type: "object", properties: {
      path: { type: "string", description: "Existing output path relative to the DSH workspace." },
      title: { type: "string", description: "Optional human-readable title." },
      version_of: { type: "string", description: "Artifact or version ID to build on." },
      source: { type: "string", description: "Optional explicitly selected source script path, relative to the workspace." },
      inputs: { type: "array", items: { type: "string" }, maxItems: 16, description: "Optional declared workspace data inputs." },
    }, required: ["path"], additionalProperties: false },
    output: {
      schema: { type: "object", required: ["id", "title", "path", "sha256", "artifact_id", "version_number"], properties: {
        id: { type: "string" }, title: { type: "string" }, path: { type: "string" }, sha256: { type: "string" }, artifact_id: { type: "string" }, version_number: { type: "integer" },
      }},
      render: (_: unknown, a: { id: string; title: string; path: string; sha256: string; artifact_id: string; version_number: number }) => [{
        type: "text" as const,
        text: `Published ${a.title} (${a.path}) as {{artifact:${a.id}}} (artifact ${a.artifact_id}, v${a.version_number}). SHA-256: ${a.sha256}`,
      }],
      presentationMeta: (_: unknown, a: { id: string }) => ({ versions: [a.id] }),
    },
    async execute(args: { path: string; title?: string; source?: string; inputs?: string[]; version_of?: string }, call: Call) {
      const { id, root } = localWorkspace(ctx, call);
      const record = await store.fileVersion(id, root, args);
      store.scheduleReview(id, record.id);
      return { id: record.id, title: record.title, path: record.asset.path, sha256: record.asset.sha256, artifact_id: record.series.id, version_number: record.series.number };
    },
  }, {
    name: "inspect_artifact",
    description: "Inspect a DSH science artifact version from the current session, including source, data fingerprints, execution history and integrity findings. Does not rerun code.",
    parameters: { type: "object", properties: { version_id: { type: "string" } }, required: ["version_id"], additionalProperties: false },
    output: { schema: { type: "object", required: ["text"], properties: { text: { type: "string" } } },
      render: (_: unknown, value: { text: string }) => [{ type: "text" as const, text: value.text }] },
    async execute(args: { version_id: string }, call: Call) {
      call.signal.throwIfAborted();
      const id = call.agent?.session.id;
      if (!id) throw new Error("Open the DSH session that owns the artifact.");
      const { history, code, ...record } = await store.get(id, args.version_id);
      return { text: JSON.stringify({ ...record, ...(code ? { code: code.slice(0, 24 * 1024) } : {}),
        history: history.map(({ id, language, cwd, state, label }) => ({ id, language, cwd, state, label })),
        review: await store.review(id, record.id), claims: (await store.claimReviews(id, record.id)).map(({ claims, ...summary }) => summary) }, null, 2) };
    },
  }, {
    name: "import_claude_science",
    description: "Import a selected local Claude Science migration bundle into this DSH session. Verify each original version checksum and preserve the exact IDs and read-only user/assistant messages.",
    parameters: { type: "object", properties: { path: { type: "string", description: "Workspace-relative path to the prepared migration manifest." } },
      required: ["path"], additionalProperties: false },
    output: { schema: { type: "object", required: ["text"], properties: { text: { type: "string" } } },
      render: (_: unknown, value: { text: string }) => [{ type: "text" as const, text: value.text }] },
    async execute(args: { path: string }, call: Call) {
      const { id, root } = localWorkspace(ctx, call);
      const result = await store.importClaude(id, root, args.path);
      return { text: `Imported ${result.ids.length} version(s) and ${result.messageCount} read-only message(s) into Notebook → Imported.\n`
        + result.ids.map(v => `{{artifact:${v}}}`).join("\n") };
    },
  }, {
    name: "review_claims",
    description: "Queue an independent, model-free review of explicit numeric statements in a published text report against archived JSON, CSV/TSV, or the recorded output of an exact artifact’s producing cell in this session. It extracts the reported number from the archive, never from an agent-supplied expected value. Use inspect_artifact or Notebook → Artifacts → Review to read the findings.",
    parameters: { type: "object", properties: {
      report_version: { type: "string", description: "Exact published .md, .txt, .typ or .tex artifact version." },
      claims: { type: "array", maxItems: 16, minItems: 1, items: { type: "object", properties: {
        label: { type: "string" }, evidence_version: { type: "string" },
        before: { type: "string", description: "Exact text immediately before the number in the archived report." },
        after: { type: "string", description: "Exact text immediately after the number in the archived report." },
        tolerance: { type: "number", description: "Absolute rounding tolerance; defaults to zero." },
        measure: { type: "object", properties: {
          type: { enum: ["json_value","json_percent","table_rows","cell_output"] }, pointer: { type: "string" },
          before: { type: "string", description: "For cell_output only: literal text before the number in the producing cell log." },
          after: { type: "string", description: "For cell_output only: literal text after the number in the producing cell log." },
          numerator: { type: "string" }, denominator: { type: "string" }, where: { type: "object", additionalProperties: { type: "string" } },
        }, required: ["type"], additionalProperties: false },
      }, required: ["label","evidence_version","before","after","measure"], additionalProperties: false } },
    }, required: ["report_version","claims"], additionalProperties: false },
    output: { schema: { type: "object", required: ["text"], properties: { text: { type: "string" } } },
      render: (_: unknown, value: { text: string }) => [{ type: "text" as const, text: value.text }] },
    async execute(args: { report_version: string; claims: unknown[] }, call: Call) {
      call.signal.throwIfAborted();
      const id = call.agent?.session.id;
      if (!id) throw new Error("Open the DSH session that owns the artifact.");
      const check = await store.queueClaimReview(id,args.report_version,args.claims);
      return { text: `Numeric claims queued: ${check}. Read the report’s Review tab or inspect_artifact for the result.` };
    },
  }] as const;
}
