import { optionalFile } from "./workspace.js";
import { isAbsolute } from "node:path";
import type { Call, KernelContext, Session } from "./kernel-tools.js";
import type { ResearchStore } from "./research.js";
import { assessmentInput, type SourceReference } from "./assessments.js";
import type { ReviewEvent } from "./reviewer.js";

type Scope = Pick<KernelContext, "sandboxPolicy" | "get">;

export const policyModes = ["read-only", "workspace-write", "danger-full-access"] as const;

export function isRemote(ctx: Scope, call: Call, session: Session) {
  return !!(call.host || ctx.get("ssh") || ctx.get("toolExecHosts")?.selectionOf(session));
}

export const stringType = { type: "string" } as const;

export function parameters<const T extends Record<string, unknown>, const R extends (keyof T & string)[]>(
  properties: T, required: R,
) {
  return { type: "object", properties, required, additionalProperties: false } as const;
}

export function stringField<D extends string>(description: D) {
  return { ...stringType, description } as const;
}

export const textOutput = {
  schema: { type: "object", required: ["text"] as ["text"], properties: { text: stringType } },
  render: (_: unknown, value: { text: string }) => [{ type: "text" as const, text: value.text }],
} as const;

function artifactSession(call: Call) {
  call.signal.throwIfAborted();
  const id = call.agent?.session.id;
  if (!id) throw new Error("Open the DSH session that owns the artifact.");
  return id;
}

function localWorkspace(ctx: Scope, call: Call) {
  call.signal.throwIfAborted();
  const session = call.agent?.session;
  const root = session?.header?.cwd;
  if (!session?.id || !root || !isAbsolute(root)) throw new Error("Open a DSH session with a workspace.");
  if (isRemote(ctx, call, session)) {
    throw new Error("Publish from the local DSH workspace after bringing the intended remote result into it.");
  }
  const policy = ctx.sandboxPolicy.resolve({ session });
  if (!policyModes.includes(policy.mode)) throw new Error("Cannot resolve workspace permissions.");
  // Do not read from a different directory than the effective DSH boundary.
  if (policy.workspaceRoot !== root) throw new Error("The current sandbox root differs from the session workspace.");
  return { id: session.id, root };
}

export type AssessmentContext={
  owner(id:string):Promise<string>;
  events(id:string):Promise<readonly ReviewEvent[]>;
};
export function assessmentTool(store:ResearchStore,assessmentContext:AssessmentContext) {
  return {
    name:"record_assessment",
    description:"Record one scientific assessment, with a natural-language claim, evidence relationships and verdict. Main and delegated agents can use it. Session ownership and actual executor are resolved by DSH. Do not confuse absence of evidence with contradiction.",
    parameters:parameters({
      claim:stringField("One assessable scientific proposition."),
      verdict:{enum:["supported","contradicted","inconclusive"]},
      source_ref:{type:"object",properties:{session_id:stringType,message_seq:{type:"integer",minimum:0},
        artifact_version_id:stringType,execution_id:stringType,uri:stringType,locator:stringType},additionalProperties:false},
      evidence:{type:"array",minItems:1,maxItems:32,items:parameters({
        relation:{enum:["supports","challenges"]},detail:stringField("Concrete evidence or reason it is insufficient."),
        source_ref:{type:"object",properties:{session_id:stringType,message_seq:{type:"integer",minimum:0},
          artifact_version_id:stringType,execution_id:stringType,uri:stringType,locator:stringType},additionalProperties:false},
      },["detail"])},
    },["claim","verdict","evidence"]),
    output:textOutput,
    async execute(args:unknown,call:Call) {
      const agent=artifactSession(call),root=await assessmentContext.owner(agent);
      const parsed=assessmentInput.parse(args);
      async function resolve(ref:SourceReference|undefined) {
        if(!ref) return;
        let target=ref.session_id ?? agent;
        if(await assessmentContext.owner(target)!==root) throw new Error("Assessment reference is outside this research session.");
        if(ref.artifact_version_id) {
          let found=await optionalFile(store.summary(target,ref.artifact_version_id));
          if(!found && !ref.session_id && target!==root) {target=root;found=await optionalFile(store.summary(target,ref.artifact_version_id));}
          if(!found) throw new Error("Referenced artifact version does not exist in this research session.");
        }
        if(ref.execution_id && !store.hasExecution(target,ref.execution_id)) throw new Error("Referenced execution does not exist.");
        if(ref.message_seq!==undefined && !(await assessmentContext.events(target)).some(e=>e.seq===ref.message_seq)) {
          throw new Error("Referenced session event does not exist.");
        }
        return {...ref,...(ref.artifact_version_id || ref.message_seq!==undefined || ref.execution_id || ref.session_id) && {session_id:target}};
      }
      const evidence=[];
      for(const item of parsed.evidence) {
        if(item.relation && !item.source_ref) throw new Error("Supporting or challenging evidence requires a source reference.");
        evidence.push({...item,source_ref:await resolve(item.source_ref)});
      }
      call.signal.throwIfAborted();
      store.saveAssessments(root,agent,[{...parsed,source_ref:await resolve(parsed.source_ref),evidence}]);
      return {text:"Assessment recorded."};
    },
  } as const;
}

export function researchTools(ctx: Scope, store: ResearchStore) {
  return [{
    name: "publish_artifact",
    description: "Archive a workspace output as a versioned scientific artifact. Exact bytes are saved. Optional source and input files are captured or hashed, but not claimed as execution evidence.",
    parameters: parameters({
      path: stringField("Existing output path relative to the DSH workspace."),
      title: stringField("Optional human-readable title."),
      version_of: stringField("Artifact or version ID to build on."),
      source: stringField("Optional explicitly selected source script path, relative to the workspace."),
      inputs: { type: "array", items: stringType, maxItems: 16, description: "Optional declared workspace data inputs." },
    }, ["path"]),
    output: {
      schema: { type: "object", required: ["id", "title", "path", "sha256", "artifact_id", "version_number"], properties: {
        id: stringType, title: stringType, path: stringType, sha256: stringType, artifact_id: stringType, version_number: { type: "integer" },
      }},
      render: (_: unknown, a: { id: string; title: string; path: string; sha256: string; artifact_id: string; version_number: number }) => [{
        type: "text" as const,
        text: `Published ${a.title} (${a.path}) as {{artifact:${a.id}}} (artifact ${a.artifact_id}, v${a.version_number}). SHA-256: ${a.sha256}`,
      }],
      presentationMeta: (_: unknown, a: { id: string }) => ({ versions: [a.id] }),
    },
    async execute(args: Parameters<ResearchStore["fileVersion"]>[2], call: Call) {
      const { id, root } = localWorkspace(ctx, call);
      const record = await store.fileVersion(id, root, args);
      store.scheduleReview(id, record.id);
      return { id: record.id, title: record.title, path: record.asset.path, sha256: record.asset.sha256, artifact_id: record.series.id, version_number: record.series.number };
    },
  }, {
    name: "inspect_artifact",
    description: "Inspect a DSH science artifact version from the current session, including source, data fingerprints, execution history and integrity findings. Does not rerun code.",
    parameters: parameters({ version_id: stringType }, ["version_id"]),
    output: textOutput,
    async execute(args: { version_id: string }, call: Call) {
      const id = artifactSession(call);
      const version = await store.get(id, args.version_id);
      const { history, code, ...record } = version;
      return { text: JSON.stringify({ ...record, ...(code ? { code: code.slice(0, 24 * 1024) } : {}),
        history: history.map(({ id, language, cwd, state, label }) => ({ id, language, cwd, state, label })),
        review: await store.review(id, version), claims: (await store.claimReviews(id, version)).map(({ claims, ...summary }) => summary) }, null, 2) };
    },
  }, {
    name: "import_claude_science",
    description: "Import a selected local Claude Science migration bundle into this DSH session. Verify each original version checksum and preserve the exact IDs and read-only user/assistant messages.",
    parameters: parameters({ path: stringField("Workspace-relative path to the prepared migration manifest.") }, ["path"]),
    output: { ...textOutput, presentationMeta: (_:unknown, value:{source:Awaited<ReturnType<ResearchStore["importClaude"]>>["source"]}) => ({imported:value.source}) },
    async execute(args: { path: string }, call: Call) {
      const { id, root } = localWorkspace(ctx, call);
      const result = await store.importClaude(id, root, args.path);
      return { source:result.source, text: `Imported ${result.ids.length} version(s) and ${result.messageCount} read-only message(s) into Notebook → Imported.\n`
        + result.ids.map(v => `{{artifact:${v}}}`).join("\n") };
    },
  }, {
    name: "review_claims",
    description: "Run an independent, model-free review of explicit numeric statements in a published text report against archived JSON, CSV/TSV, or the recorded output of an exact artifact’s producing cell in this session. It extracts the reported number from the archive, never from an agent-supplied expected value. Use inspect_artifact or Artifacts → Review to read the findings.",
    parameters: parameters({
      report_version: stringField("Exact published .md, .txt, .typ or .tex artifact version."),
      claims: { type: "array", maxItems: 16, minItems: 1, items: parameters({
        label: stringType, evidence_version: stringType,
        before: stringField("Exact text immediately before the number in the archived report."),
        after: stringField("Exact text immediately after the number in the archived report."),
        tolerance: { type: "number", description: "Absolute rounding tolerance; defaults to zero." },
        measure: parameters({
          type: { enum: ["json_value","json_percent","table_rows","cell_output"] }, pointer: stringType,
          before: stringField("For cell_output only: literal text before the number in the producing cell log."),
          after: stringField("For cell_output only: literal text after the number in the producing cell log."),
          numerator: stringType, denominator: stringType, where: { type: "object", additionalProperties: stringType },
        }, ["type"]),
      }, ["label","evidence_version","before","after","measure"]) },
    }, ["report_version","claims"]),
    output: textOutput,
    async execute(args: { report_version: string; claims: unknown[] }, call: Call) {
      const id = artifactSession(call);
      const check = await store.queueClaimReview(id,args.report_version,args.claims);
      return { text: `Numeric claims checked: ${check}. Read the report’s Review tab or inspect_artifact for the result.` };
    },
  }] as const;
}
