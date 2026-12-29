import { alignmentExtensions, trackExtensions, artifactExtension, artifactSeries, artifactNumber, imageMime, latestArtifacts, scriptName, textExtensions, uuidPattern } from "./artifact-reference.js";
import { optionalFile, workspaceRelative } from "./workspace.js";
import { buffer } from "node:stream/consumers";
import { locks } from "node:worker_threads";
import * as fs from "node:fs/promises";
import { zipSync } from "fflate";
import { checksum as sha, tarGzip, type ArchiveEntry } from "./capsule.js";
import { producingMessages, type ReviewEvent } from "./reviewer.js";
import type { ClaudeImage } from "./claude-images.js";
import { assessmentFinding, micropublications, type Assessment, type AssessmentEvidence, type AssessmentInput } from "./assessments.js";
import { claimSchema, reviewClaim, type Claim, type ClaimResult, type ClaimAsset } from "./claim-review.js";
import { claudeBundle, maxClaudeManifestBytes, importMarker, versionMessages, type ClaudeBundle, type ClaudeMessage, type ClaudeOrigin } from "./claude-import.js";
import { homedir } from "node:os";
import { basename, isAbsolute, join, parse, resolve } from "node:path";

import { openResearchDatabase, missingRecord } from "./research-db.js";
import { saveBlob, verifiedBlob } from "./research-blobs.js";
import type { DatabaseSync } from "node:sqlite";

export const sessionToken = /^[A-Za-z0-9_-]{1,160}$/u;
const maxAsset = 16 * 1024 * 1024;
const maxCode = 1024 * 1024;
const maxInputs = 16;
const utf8 = new TextDecoder("utf-8", { fatal: true });
const prettyJson = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2));
const downloadMime: Record<string, string> = {
  ...imageMime, pdf:"application/pdf", csv:"text/csv", tsv:"text/tab-separated-values",
  json:"application/json", ipynb:"application/x-ipynb+json", md:"text/markdown", txt:"text/plain",
  py:"text/x-python", r:"text/x-r", jl:"text/x-julia",
  tex:"application/x-tex", pdb:"chemical/x-pdb", cif:"chemical/x-cif",
  mol:"chemical/x-mdl-molfile", mol2:"chemical/x-mol2", sdf:"chemical/x-mdl-sdfile",
};
const allowed = new Set([
  ...Object.keys(downloadMime), ...alignmentExtensions, ...trackExtensions,
  "svg", "html", "typ", "mmcif", "xyz", "nwk", "newick",
]);

export type Language = "python" | "r";
export type Source = { path: string; sha256: string; bytes: number };
export type RecordCell = { id: string; group: string; language: Language; label: string; code: string;
  cwd: string; time: string; notebook?:string; cellId?:string; count?:number; state: "running" | "success" | "error"; output?: string; error?: string;
  versions: string[]; environment: Source[]; runtime?:{name:string;version:string;packages:[string,string][]} };
export type ReviewFinding = { level: "pass" | "warning"; message: string };
export type ClaimReview = { id: string; created: string; state: "queued" | "complete";
  claims: Claim[]; results?: ClaimResult[] };
type Series = { id: string; number: number; parent?: string };
export type Version = { id: string; series?: Series; workspaceHash?: string; title: string; displayName?: string; starred?: boolean; hidden?: boolean; asset: Source; source?: Source; inputs: Source[];
  cell?: string; language?: Language; environment: Source[]; capturedEnvironment?: Source[]; truncatedHistory?: boolean; origin?: ClaudeOrigin; time: string };
type Evidence = { id: string; code?: string; history: RecordCell[]; messages?: ClaudeMessage[];
  runtime?: { name: string; version: string; packages: [string,string][] } };
export type VersionRecord = Version & Evidence;
export type ResearchIndex = { cells: RecordCell[]; versions: Version[]; moreCells: boolean };
type VersionInput = Pick<VersionRecord, "title" | "code" | "source" | "runtime" | "workspaceHash" | "truncatedHistory"> & {
  path: string; bytes: Uint8Array; cell?: RecordCell; inputs?: Source[]; history?: RecordCell[];
  captured?: { descriptor: Source; data: Buffer }[];
  imported?: { entry: ClaudeBundle["versions"][number]; bundle: ClaudeBundle };
  series?: Omit<Series, "number">;
};

export async function workspaceFile(root: string, path: string, limit = maxAsset) {
  if (typeof path !== "string" || !path || path.includes("\0") || isAbsolute(path)) {
    throw new Error("Use an explicit path relative to this DSH workspace.");
  }
  const base = await fs.realpath(root);
  const candidate = resolve(base, path);
  const name = workspaceRelative(base, candidate);
  if (!name) throw new Error("This file is outside the workspace.");
  const real = await fs.realpath(candidate);
  if (!workspaceRelative(base, real)) throw new Error("This file is outside the workspace.");
  // Reject a replacement symlink and avoid blocking on FIFOs.
  await using f = await fs.open(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  const before = await f.stat();
  if (!before.isFile() || before.size > limit || await fs.realpath(candidate) !== real) {
    throw new Error("Expected a regular, bounded file inside the workspace.");
  }
  // The inclusive end reads at most one extra byte to detect growth.
  const data = await buffer(f.createReadStream({ end: before.size, autoClose: false }));
  const after = await f.stat();
  if (data.length !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
    throw new Error("File changed during capture; retry after it stops changing.");
  }
  return { descriptor: { path: name, bytes: data.length, sha256: sha(data) }, data, base };
}

async function readClaudeArtifact(root: string, folder: string, entry: ClaudeBundle["versions"][number]) {
  if (entry.file.split("/").some(part => !part || part === "." || part === "..") ||
      entry.name === "." || entry.name === ".." || entry.name !== basename(entry.name)) {
    throw new Error("Unsafe Claude artifact path.");
  }
  const {descriptor, data} = await workspaceFile(root, folder ? folder + "/" + entry.file : entry.file, entry.bytes);
  if (descriptor.bytes !== entry.bytes || descriptor.sha256 !== entry.sha256) {
    throw new Error("Artifact checksum mismatch for Claude version " + entry.versionId);
  }
  return data;
}

export async function* readClaudeArtifacts(root: string, bundle: ClaudeBundle, folder = "", missing?: string[]) {
  let total = 0;
  for (const entry of bundle.versions) {
    total += entry.bytes;
    if (!missing && total > 96 * 1024 * 1024) throw new Error("Import bundles are limited to 96 MiB of artifacts.");
    const file = readClaudeArtifact(root, folder, entry);
    const bytes = await (missing ? optionalFile(file) : file);
    if (bytes) yield { entry, bytes };
    else missing?.push(entry.versionId);
  }
}

function exportNotebook(cells: RecordCell[], language: Language, recorded = false) {
  return prettyJson({
    nbformat: 4, nbformat_minor: 5,
    metadata: { kernelspec: language === "python"
      ? { name: "python3", display_name: "Python 3", language: "python" }
      : { name: "ir", display_name: "R", language: "R" } },
    cells: cells.filter(c => c.language === language && c.state !== "running").map((c, i) => ({
      cell_type: "code", id: c.id, source: c.code, execution_count: recorded ? i + 1 : null,
      outputs: recorded ? [c.output, c.error].filter(Boolean).map(value => ({
        output_type: "display_data", data: { "text/plain": value }, metadata: {},
      })) : [],
      metadata: { dsh_science: { cwd: c.cwd, state: c.state, environment: c.environment } },
    })),
  });
}

function notebookResponse(cells: RecordCell[], language?: Language) {
  return language ? attachment(exportNotebook(cells, language), language + ".ipynb", downloadMime.ipynb)
    : new Response(null, { status: 404 });
}

function script(record: VersionRecord) {
  if (!record.cell) return record.code;
  const last = record.history.findIndex(c => c.id === record.cell);
  const producer = record.history[last];
  if (producer?.state !== "success") return;
  return record.history.slice(0, last + 1).filter(c => c.group === producer.group && c.state === "success")
    .map(c => c.code).join("\n\n");
}

export function safeExportFilename(path: string, maxLength = 120) {
  const name = basename(path).replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, maxLength);
  return name && name !== "." && name !== ".." ? name : "artifact";
}

export class ResearchStore {
  private database?: DatabaseSync;
  constructor(readonly home = join(process.env.DSH_HOME || join(homedir(), ".dsh"), "science"),
    private readonly workspaceForSession: (session: string) => string | undefined = () => undefined) {}
  private session(session: string) {
    if (!sessionToken.test(session)) throw new Error("Invalid session ID.");
    return session;
  }
  private get db() { return this.database ??= openResearchDatabase(this.home); }
  close() { this.database?.close(); this.database = undefined; }
  /** Only immutable content-addressed bytes live here. Metadata authorizes access. */
  get artifactDirectory() { return join(this.home,"artifacts"); }
  private execution(row:Record<string,unknown>):RecordCell {
    return {...JSON.parse(String(row.record)),id:String(row.id),time:String(row.created_at),
      ...(typeof row.notebook_path==="string" ? {notebook:row.notebook_path} : {}),
      ...(typeof row.cell_id==="string" ? {cellId:row.cell_id} : {})};
  }
  async cells(session: string, limit = 100, group?:string) {
    const rows = this.db.prepare(`SELECT * FROM execution_log WHERE session_id=? ${group===undefined?"":"AND json_extract(record,'$.group')=?"} ORDER BY created_at DESC,id DESC LIMIT ?`)
      .all(this.session(session),...(group===undefined?[]:[group]), Number.isFinite(limit) ? limit + 1 : -1);
    return {cells:rows.slice(0,limit).reverse().map(row=>this.execution(row)),more:rows.length>limit};
  }
  async start(session: string, cell: Omit<RecordCell, "id" | "time" | "state" | "versions">) {
    const record: RecordCell = { ...cell, id: crypto.randomUUID(), time: new Date().toISOString(), state: "running", versions: [] };
    await this.finish(session,record);
    return record;
  }
  async finish(session: string, record: RecordCell) {
    const {id,time,notebook,cellId,...data} = record;
    if (!uuidPattern.test(id) || !Number.isFinite(Date.parse(time)) || Boolean(notebook)!==Boolean(cellId)) throw new Error("Invalid execution record.");
    if (record.state==="running") {
      this.db.prepare("INSERT INTO execution_log(session_id,id,created_at,notebook_path,cell_id,record) VALUES (?,?,?,?,?,?)")
        .run(this.session(session),id,time,notebook ?? null,cellId ?? null,JSON.stringify(data));
    } else {
      const updated=this.db.prepare(`UPDATE execution_log SET record=? WHERE session_id=? AND id=? AND created_at=?
        AND notebook_path IS ? AND cell_id IS ? AND json_extract(record,'$.state')='running'
        AND json_extract(record,'$.code')=? AND json_extract(record,'$.group')=?`)
        .run(JSON.stringify(data),this.session(session),id,time,notebook ?? null,cellId ?? null,record.code,record.group);
      if (!updated.changes) throw new Error("Execution is missing or already finalized.");
    }
  }
  private executionById(session:string,id:string) {
    const row=this.db.prepare("SELECT * FROM execution_log WHERE session_id=? AND id=?").get(this.session(session),id);
    return row && this.execution(row);
  }
  private version(row: Record<string, unknown>): Version {
    const version: Version = {...JSON.parse(String(row.metadata)),id:String(row.id),time:String(row.created_at)};
    if (row.series_number !== null) version.series = {id:String(row.artifact_id),number:Number(row.series_number),
      ...(typeof row.parent_id === "string" ? {parent:row.parent_id} : {})};
    if (typeof row.display_name === "string" && row.display_name) version.title = version.displayName = row.display_name;
    if (row.flag === "starred" || row.flag === "hidden") version[row.flag] = true;
    return version;
  }
  private lookup(session: string, id: string, evidence = false) {
    if (!uuidPattern.test(id)) throw new Error("Invalid artifact version.");
    return this.db.prepare(`SELECT v.id,v.artifact_id,v.created_at,v.series_number,v.parent_id,v.metadata,a.display_name,a.flag
      ${evidence ? ",v.evidence" : ""} FROM artifact_versions v JOIN artifacts a
      ON a.session_id=v.session_id AND a.id=v.artifact_id WHERE v.session_id=? AND v.id=?`)
      .get(this.session(session),id) ?? missingRecord("Artifact version not found in this session.");
  }
  async summary(session: string, id: string) {
    return this.version(this.lookup(session,id));
  }
  async versions(session: string, artifact?: string) {
    const rows = this.db.prepare(`SELECT v.id,v.artifact_id,v.created_at,v.series_number,v.parent_id,v.metadata,a.display_name,a.flag
      FROM artifact_versions v JOIN artifacts a ON a.session_id=v.session_id AND a.id=v.artifact_id
      WHERE v.session_id=? ${artifact === undefined ? "" : "AND v.artifact_id=?"} ORDER BY v.created_at DESC,v.id`)
      .all(this.session(session),...(artifact === undefined ? [] : [artifact]));
    return rows.map(row => this.version(row));
  }
  async index(session: string): Promise<ResearchIndex> {
    const [log, versions] = await Promise.all([this.cells(session), this.versions(session)]);
    return { cells: log.cells, versions, moreCells: log.more };
  }
  async get(session: string, id: string): Promise<VersionRecord> {
    const row = this.lookup(session,id,true);
    const {history_ids=[], ...evidence} = JSON.parse(String(row.evidence)) as Omit<Evidence,"history"> & {history_ids?:string[]};
    const version=this.version(row);
    const history=history_ids.flatMap(id=>{const entry=this.executionById(session,id);return entry?[entry]:[];});
    const producer=history.find(entry=>entry.id===version.cell);
    return {...evidence,...version,history,...history.length!==history_ids.length && {truncatedHistory:true},...producer && {code:producer.code,runtime:producer.runtime ?? evidence.runtime}};
  }
  private async update(session: string, id: string, field: "name" | "flag", value: string | null) {
    const series = artifactSeries(await this.summary(session,id));
    this.db.prepare(`UPDATE artifacts SET ${field === "name" ? "display_name" : "flag"}=? WHERE session_id=? AND id=?`)
      .run(value,this.session(session),series);
  }
  async setArtifactFlag(session: string, id: string, flag: "starred" | "hidden", value: boolean) {
    if (!["starred", "hidden"].includes(flag) || typeof value !== "boolean") throw new Error("Invalid artifact setting.");
    await this.update(session, id, "flag", value ? flag : null);
  }
  async renameArtifact(session: string, id: string, value: unknown) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name || name.length > 160 || /^[.]+$/u.test(name) || /[\u0000-\u001f\u007f/\\]/u.test(name)) {
      throw new Error("Enter a valid artifact name (up to 160 characters, no slashes).");
    }
    await this.update(session, id, "name", name);
    return name;
  }
  private async assetBytes(session: string, { id }: Version) {
    const {asset} = this.version(this.lookup(session,id));
    return verifiedBlob(this.artifactDirectory,asset.sha256,asset.bytes,"Artifact");
  }
  async bytes(session: string, id: string) {
    const record = await this.summary(session, id);
    return { record, data: await this.assetBytes(session, record) };
  }
  async claudeImage(image: ClaudeImage) {
    return verifiedBlob(this.artifactDirectory,image.sha256,image.bytes,"Image");
  }
  async evidence(session: string, id: string) {
    const record = await this.get(session, id);
    return { record, data: await this.assetBytes(session, record) };
  }
  async writeVersion(session: string, options: VersionInput) {
    const { path, bytes, cell, imported, captured = [], series, workspaceHash } = options;
    // Existing archives may contain formats that cannot be newly published.
    const restored = series?.parent && !workspaceHash && !cell;
    if (!imported && !restored && (!allowed.has(artifactExtension(path)) || !bytes.length || bytes.length > maxAsset)) {
      throw new Error("Unsupported or empty artifact, or larger than 16 MiB.");
    }
    const entry = imported?.entry;
    const id = entry?.versionId ?? crypto.randomUUID();
    const summary: Version = {
      id, title: options.title.replace(/[\x00-\x1f]/gu, " ").trim().slice(0, 160) || basename(path),
      time: new Date(entry?.createdAt ?? Date.now()).toISOString(), asset: { path, bytes: bytes.length, sha256: entry?.sha256 ?? sha(bytes) },
      inputs: options.inputs ?? [], environment: cell?.environment ?? [], workspaceHash,
      origin: imported && { provider: "claude-science", session: imported.bundle.session,
        seriesId: imported.entry.seriesId, versionNumber: imported.entry.versionNumber },
      cell: cell?.id, language: cell?.language, source: options.source,
      truncatedHistory: options.truncatedHistory || undefined,
      capturedEnvironment: captured.length ? captured.map(f => f.descriptor) : undefined,
    };
    const history_ids=(options.history ?? (cell ? [cell] : [])).map(entry=>entry.id);
    if (history_ids.some(id=>!this.executionById(session,id)) || (cell && !history_ids.includes(cell.id))) throw new Error("Missing referenced execution.");
    const details = {id,history_ids,code:cell ? undefined : options.code,runtime:cell ? undefined : options.runtime,
      messages:imported && versionMessages(imported.bundle.messages,imported.entry)};
    this.session(session);
    if (!uuidPattern.test(id)) throw new Error("Invalid artifact version.");
    // Imported objects were already stored during preflight and verified again at commit.
    if (!imported) await saveBlob(this.artifactDirectory,summary.asset.sha256,bytes);
    for (const file of captured) {
      if (file.data.length !== file.descriptor.bytes) throw new Error("Environment evidence changed.");
      await saveBlob(this.artifactDirectory,file.descriptor.sha256,file.data);
    }
    const { id:versionId, time, ...metadata } = summary;
    const { id:_id, ...evidence } = details;
    const artifactId = entry?.seriesId ?? series?.id ?? id;
    const workspaceId = this.workspaceForSession(session) ?? null;
    const db = this.db;
    // Only complete immutable snapshots become visible in the catalog.
    db.exec("BEGIN IMMEDIATE");
    try {
      if (entry) summary.series = { id:artifactId, number:entry.versionNumber };
      else if (series) {
        const last = db.prepare(`SELECT series_number FROM artifact_versions
          WHERE session_id=? AND artifact_id=? ORDER BY series_number DESC LIMIT 1`).get(session,artifactId);
        // An unnumbered original counts as v1 when the first revision is published.
        summary.series = { ...series, number:last ? Number(last.series_number ?? 1) + 1 : 1 };
      }
      db.prepare(`INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,?,?)
        ON CONFLICT(session_id,id) DO UPDATE SET workspace_id=coalesce(artifacts.workspace_id,excluded.workspace_id)`)
        .run(session,artifactId,workspaceId);
      db.prepare(`INSERT INTO artifact_versions(session_id,id,artifact_id,created_at,series_number,parent_id,metadata,evidence)
        VALUES (?,?,?,?,?,?,?,?)`).run(session,versionId,artifactId,time,summary.series?.number ?? null,summary.series?.parent ?? null,
          JSON.stringify(metadata),JSON.stringify(evidence));
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    return summary;
  }
  private saveVersion(session: string, prepare: () => Promise<VersionInput & { parent?: Version; versionOf?: string }>) {
    // Allocate each series number and publish its files under the same session lock.
    return locks.request("dsh-science:" + join(this.home,this.session(session)), async () => {
      const { parent, versionOf: ref, ...input } = await prepare();
      const exact = ref && uuidPattern.test(ref) ? await optionalFile(this.summary(session,ref)) : undefined;
      const base = parent ?? exact ?? (await this.versions(session,ref))
        .filter(v => ref ? artifactSeries(v) === ref
          : v.workspaceHash === input.workspaceHash && v.asset.path === input.path)
        .sort((a,b) => artifactNumber(b) - artifactNumber(a))[0];
      if (ref && !base) throw new Error("Artifact or version not found in this session.");
      const id = base ? artifactSeries(base) : crypto.randomUUID();
      const version = await this.writeVersion(session, { ...input, series: { id, parent: base?.id } });
      return { ...version, series: version.series! };
    });
  }
  reviseKernelArtifact(session: string, parentId: string, options: VersionInput & { cell: RecordCell }) {
    return this.saveVersion(session, async () => ({ ...options, parent: await this.get(session, parentId) }));
  }
  restoreVersion(session: string, id: string) {
    return this.saveVersion(session, async () => {
      const { record, data } = await this.bytes(session, id);
      return { title: record.title, path: record.asset.path, bytes: data, parent: record };
    });
  }
  fileVersion(session: string, root: string, args: { path: string; title?: string; source?: string; inputs?: string[]; version_of?: string }) {
    return this.saveVersion(session, async () => {
      if (args.inputs && (!Array.isArray(args.inputs) || args.inputs.length > maxInputs)) throw new Error("Provide at most 16 workspace inputs.");
      const asset = await workspaceFile(root, args.path);
      const src = args.source ? await workspaceFile(root, args.source, maxCode) : undefined;
      const inputs = [];
      for (const path of new Set(args.inputs ?? [])) inputs.push((await workspaceFile(root, path)).descriptor);
      const { path } = asset.descriptor;
      return { title: args.title ?? basename(path), path, bytes: asset.data, inputs,
        code: src?.data.toString("utf8"), source: src?.descriptor,
        workspaceHash: sha(asset.base), versionOf: args.version_of };
    });
  }
  async importClaude(session: string, root: string, manifestPath: string) {
    const manifest = await workspaceFile(root, manifestPath, maxClaudeManifestBytes);
    const bundle = claudeBundle.parse(JSON.parse(manifest.data.toString("utf8")));
    const folder = manifest.descriptor.path.split("/").slice(0, -1).join("/");
    return {...await this.importClaudeBundle(session,root,bundle,folder),source:{id:bundle.session,messages:bundle.messages}};
  }
  async stageClaudeBundle(session: string, root: string, bundle: ClaudeBundle, folder = "", missing?: string[]) {
    // Verify source files and stage immutable bytes without exposing catalog rows.
    const verified = [];
    for await (const {entry, bytes} of readClaudeArtifacts(root,bundle,folder,missing)) {
      const prior = await optionalFile(this.get(session, entry.versionId));
      if (prior && (!prior.origin || prior.origin.session !== bundle.session)) throw new Error("Claude version ID conflicts with a local artifact.");
      if (prior && prior.asset.sha256 !== entry.sha256) throw new Error("A Claude version already has different bytes.");
      await saveBlob(this.artifactDirectory,entry.sha256,bytes);
      verified.push({entry,exists:!!prior});
    }
    return verified;
  }
  async commitClaudeBundle(session: string, bundle:ClaudeBundle, verified:Awaited<ReturnType<ResearchStore["stageClaudeBundle"]>>) {
    const ids = [];
    for (const {entry,exists} of verified) {
      if (!exists) await this.writeVersion(session,{
        title:entry.name,path:entry.name,code:entry.reconstructedCode,imported:{entry,bundle},
        bytes:await verifiedBlob(this.artifactDirectory,entry.sha256,entry.bytes,"Artifact"),
      });
      ids.push(entry.versionId);
      this.scheduleReview(session,entry.versionId);
    }
    return {ids,messageCount:bundle.messages.length};
  }
  async importClaudeBundle(session: string, root: string, bundle: ClaudeBundle, folder = "", missing?: string[]) {
    return this.commitClaudeBundle(session,bundle,await this.stageClaudeBundle(session,root,bundle,folder,missing));
  }
  importedArtifactWorkspace(session: string) {
    const owners = this.db.prepare("SELECT DISTINCT workspace_id FROM artifacts WHERE session_id=? AND workspace_id IS NOT NULL")
      .all(this.session(session));
    if (owners.length > 1) throw new Error("Imported artifacts belong to different workspaces.");
    return owners[0]?.workspace_id as string | undefined;
  }
  associateImportedArtifacts(session: string, workspaceId: string) {
    const owner = this.importedArtifactWorkspace(session);
    if (owner && owner !== workspaceId) throw new Error("Imported artifacts belong to another workspace.");
    this.db.prepare("UPDATE artifacts SET workspace_id=coalesce(workspace_id,?) WHERE session_id=?").run(workspaceId,this.session(session));
  }
  /** Queue an independent integrity pass; the same deterministic check is available on demand. */
  scheduleReview(session: string, id: string) {
    void this.get(session, id).then(record => this.review(session, record)).catch(() => {});
  }
  private assessment(row:Record<string,unknown>):Assessment {
    return {id:String(row.id),session_id:String(row.session_id),agent_session_id:typeof row.agent_session_id==="string"?row.agent_session_id:null,
      claim:String(row.claim),verdict:row.verdict as Assessment["verdict"],evidence:JSON.parse(String(row.evidence)),
      source_ref:typeof row.source_ref==="string"?JSON.parse(row.source_ref):undefined,created_at:String(row.created_at)};
  }
  assessments(session:string,limit=1000):Assessment[] {
    return this.db.prepare("SELECT * FROM assessments WHERE session_id=? ORDER BY created_at DESC,id LIMIT ?")
      .all(this.session(session),Number.isFinite(limit)?limit:-1).map(row=>this.assessment(row));
  }
  assessmentsByAgent(session:string,agent:string) {
    return this.db.prepare("SELECT * FROM assessments WHERE session_id=? AND agent_session_id=? ORDER BY created_at,id")
      .all(this.session(session),this.session(agent)).map(row=>this.assessment(row));
  }
  hasExecution(session:string,id:string) {return !!this.executionById(session,id);}
  assessArtifact(session:string,version:string,owner=session,agentOnly=false) {
    const rows=this.db.prepare(`SELECT * FROM assessments WHERE session_id IN (?,?) AND ${agentOnly?"agent_session_id IS NOT NULL AND":""}
      ((json_extract(source_ref,'$.artifact_version_id')=? AND coalesce(json_extract(source_ref,'$.session_id'),session_id)=?)
      OR EXISTS(SELECT 1 FROM json_each(evidence) e WHERE json_extract(e.value,'$.source_ref.artifact_version_id')=?
      AND coalesce(json_extract(e.value,'$.source_ref.session_id'),session_id)=?))
      ORDER BY created_at DESC,id`).all(this.session(session),this.session(owner),version,session,version,session);
    return rows.map(row=>this.assessment(row));
  }
  saveAssessments(session:string,agent:string|null,items:readonly (Omit<AssessmentInput,"evidence">&{evidence:AssessmentEvidence[]})[],deduplicate=false) {
    this.session(session);
    if(agent!==null) this.session(agent);
    const created_at=new Date().toISOString(),db=this.db,rows:Assessment[]=[];
    db.exec("BEGIN IMMEDIATE");
    try {
      for(const item of items) {
        const source_ref=item.source_ref?JSON.stringify(item.source_ref):null,evidence=JSON.stringify(item.evidence);
        if(deduplicate) {
          const prior=db.prepare(`SELECT * FROM assessments WHERE session_id=? AND agent_session_id IS ?
            AND claim=? AND verdict=? AND evidence=? AND source_ref IS ? ORDER BY created_at DESC LIMIT 1`)
            .get(session,agent,item.claim,item.verdict,evidence,source_ref);
          if(prior) {rows.push(this.assessment(prior));continue;}
        }
        const row={...item,id:crypto.randomUUID(),session_id:session,agent_session_id:agent,created_at};
        db.prepare("INSERT INTO assessments(id,session_id,agent_session_id,claim,verdict,evidence,source_ref,created_at) VALUES (?,?,?,?,?,?,?,?)")
          .run(row.id,session,agent,row.claim,row.verdict,evidence,source_ref,created_at);
        rows.push(row);
      }
      db.exec("COMMIT");
    } catch(error) {db.exec("ROLLBACK");throw error;}
    return rows;
  }
  async review(session: string, record: VersionRecord) {
    const findings: ReviewFinding[] = [];
    const assessments:AssessmentInput[]=[];
    const target={session_id:session,artifact_version_id:record.id};
    const add = (pass: boolean, good: string, bad: string) => {
      const message=pass?good:bad;
      findings.push({level:pass?"pass":"warning",message});
      assessments.push({claim:good,verdict:pass?"supported":"inconclusive",source_ref:target,
        evidence:[{detail:message,source_ref:target,...pass&&{relation:"supports"}}]});
    };
    const bytes = await this.assetBytes(session, record).then(() => true, () => false);
    add(bytes, "Archived bytes match the version SHA-256.", "Archived bytes are missing or do not match the version SHA-256.");
    const producer = record.history.find(cell => cell.id === record.cell);
    add(!!producer && producer.state === "success" && producer.code === record.code,
      "The saved code matches the successful cell that produced this version.",
      record.cell ? "The producing cell is missing, unsuccessful or differs from the saved code."
        : record.source ? "A script was captured without a recorded run." : "No executed cell or source script was recorded.");
    if (record.source) add(record.code !== undefined && sha(record.code) === record.source.sha256,
      "Captured source text matches the source SHA-256.", "Captured text does not reconstruct the source bytes.");
    add(record.environment.length > 0, "Environment file paths and SHA-256 fingerprints recorded.", "No environment files were recorded for this version.");
    if (record.environment.length) {
      add(record.capturedEnvironment?.length === record.environment.length,
        "Environment manifest and lock file bytes are included in the replay bundle.",
        "One or more environment files could not be archived with the captured SHA-256.");
    }
    if (record.cell) add(!!record.runtime, "Language version and installed packages were captured from the producing kernel.",
      "No installed package inventory was captured for this version.");
    const warn = (claim:string,message: string) => add(false,claim,message);
    if (record.truncatedHistory) warn("The recorded replay history is complete.","Earlier kernel cells were outside the capture limit; replay history is incomplete.");
    warn("Runtime input access was independently traced.",record.inputs.length ? "Declared input hashes were observed at publication, not traced during execution."
      : "No input files were declared. Runtime file, network and database inputs were not traced.");
    warn("Scientific validity has been independently established.","Integrity check only. See separate numeric claim checks where available. Citations, scientific conclusions and clean reproduction were not evaluated.");
    this.saveAssessments(session,null,assessments,true);
    return findings;
  }
  private claimBatches(session:string,report:string) {
    const batches=new Map<string,ClaimReview>();
    for(const record of this.db.prepare(`SELECT * FROM assessments WHERE session_id=? AND agent_session_id IS NULL
      AND json_extract(source_ref,'$.artifact_version_id')=? ORDER BY created_at DESC,id`).all(this.session(session),report)) {
      const row=this.assessment(record);
      for(const e of row.evidence) {
        const m=e.measurement;
        if(!m) continue;
        let batch=batches.get(m.batch_id);
        if(!batch) {batch={id:m.batch_id,created:row.created_at,state:"complete",claims:[],results:[]};batches.set(m.batch_id,batch);}
        batch.claims[m.index]=m.request;
        batch.results![m.index]=m.result;
      }
    }
    return [...batches.values()];
  }
  async queueClaimReview(session: string, version: string, args: unknown[]) {
    if (!Array.isArray(args) || !args.length || args.length > 16) throw new Error("Provide between 1 and 16 explicit claims.");
    const claims = args.map(value => claimSchema.parse(value));
    const report = await this.get(session, version);
    if(this.claimBatches(session,report.id).length>=100) throw new Error("This report has reached its 100 review limit.");
    const assets: Record<string, Promise<ClaimAsset>> = Object.create(null);
    const load = (version: string, cellOutput = false) => {
      const cacheKey = version + (cellOutput ? ":cell" : ":text");
      return assets[cacheKey] ??= this.evidence(session, version).then(({ record, data }) => {
        if (cellOutput) {
          const cell = record.history.find(c => c.id === record.cell && c.state === "success");
          return {...record.asset,text:"",cell};
        }
        if (data.byteLength > 4*1024*1024) throw new Error("Review evidence exceeds the 4 MiB text limit.");
        return {...record.asset,text:utf8.decode(data)};
      });
    };
    const batch_id=crypto.randomUUID();
    const rows:Parameters<ResearchStore["saveAssessments"]>[2][number][]=[];
    for(const [index,request] of claims.entries()) {
      const result=await reviewClaim(report.id,request,load);
      const verdict=result.status==="matched"?"supported":result.status==="mismatch"?"contradicted":"inconclusive";
      const detail=result.detail ?? (result.reported===undefined?"The reported value could not be resolved.":`Reported ${result.reported}; observed ${result.observed ?? "unknown"} (tolerance ${result.tolerance}).`);
      rows.push({claim:result.reported===undefined?`The reported ${request.label} agrees with the measured evidence.`:
        request.before+result.reported+request.after,verdict,
        source_ref:{session_id:session,artifact_version_id:report.id,locator:request.label},
        evidence:[{detail,source_ref:{session_id:session,artifact_version_id:request.evidence_version},
          ...(verdict==="supported"?{relation:"supports"}:verdict==="contradicted"?{relation:"challenges"}:{}),measurement:{batch_id,index,request,result}}]});
    }
    this.saveAssessments(session,null,rows);
    return batch_id;
  }
  async claimReviews(session: string, report: Version) {
    return this.claimBatches(session,report.id).slice(0,20);
  }

  async reviewPacket(session: string, version: string, run: string) {
    if (!uuidPattern.test(run)) throw new Error("Invalid review ID.");
    const report = await this.bytes(session,version);
    const batch=this.claimBatches(session,report.record.id).find(b=>b.id===run) ?? missingRecord("Review not found.");
    if (batch.id !== run || batch.state !== "complete" || !batch.results || batch.results.length !== batch.claims.length) {
      throw new Error("The review must be complete before export.");
    }
    const files: ArchiveEntry[] = [];
    const evidence = [];
    let size = 0;
    const keep = (prefix: string, {record, data}: typeof report) => {
      size += data.byteLength;
      if (size > 24 * 1024 * 1024) throw new Error("Review evidence exceeds the 24 MiB export limit.");
      const entry = prefix + "/" + safeExportFilename(record.asset.path,48);
      files.push([entry, data]);
      return {entry,version:record.id,sha256:record.asset.sha256,bytes:data.byteLength};
    };
    const manuscript = keep("report",report);
    for (const reference of new Set(batch.claims.map(c => c.evidence_version))) {
      const expected = batch.results.filter(r => r.evidenceVersion === reference && r.evidenceHash);
      const file = this.bytes(session, reference);
      const asset = await (expected.length ? file : optionalFile(file));
      if (asset && expected.some(r => r.evidenceHash !== asset.record.asset.sha256)) {
        throw new Error("The reviewed evidence no longer matches its recorded hash.");
      }
      evidence.push(asset ? {reference,...keep("evidence/" + (evidence.length + 1),asset)} : {reference,absent:true});
    }
    if (batch.results.some(r => r.reportHash && r.reportHash !== manuscript.sha256)) throw new Error("The reviewed report no longer matches its recorded hash.");
    files.push(["review.json", prettyJson({schema:"dsh-science.review/1",manuscript,evidence,batch,
      limitation:"Numeric checks only. Captured cell excerpts record what the cell printed, not what its code actually applied."})]);
    return tarGzip(files);
  }

  downloadArtifacts(session: string, ids: readonly string[]) {
    return this.downloadArtifactSelection([...new Set(ids)].map(id => ({session,id})));
  }

  async downloadArtifactSelection(selected: readonly {session: string; id: string}[]) {
    if (!selected.length || selected.length > 50) throw new Error("Select 1–50 artifacts.");
    const catalogs: Record<string, Map<string, Version>> = Object.create(null);
    const entries: Record<string, Uint8Array> = Object.create(null);
    const names = new Set<string>(["renamed_files.txt"]);
    const renamed: string[] = [];
    let total = 0;
    for (const {session,id} of selected) {
      catalogs[session] ??= new Map(
        latestArtifacts(await this.versions(session)).map(v => [v.id, v]),
      );
      const version = catalogs[session].get(id);
      if (!version) throw new Error("A selection is no longer the latest version; reopen the export.");
      total += version.asset.bytes;
      if (total > 64 * 1024 * 1024) throw new Error("Selected artifacts exceed 64 MiB.");
      const original = basename(version.asset.path);
      const cleaned = safeExportFilename(original).replace(/^\.+/u, "_");
      const base = /^(?:CMakeLists\.txt|GNUmakefile|Makefile|package\.json|pyproject\.toml|setup\.py)$/iu.test(cleaned)
        ? "_" + cleaned : cleaned;
      const { name: stem, ext } = parse(base);
      let name = base;
      for (let n = 2; names.has(name.toLowerCase()); n++) name = stem + "-" + n + ext;
      names.add(name.toLowerCase());
      if (name !== original) renamed.push(JSON.stringify(original) + " → " + name);
      entries[name] = await this.assetBytes(session, version);
    }
    if (renamed.length) entries["renamed_files.txt"] = Buffer.from(renamed.join("\n") + "\n");
    return zipSync(entries, { level: 0 });
  }

  async capsule(session: string, version: string) {
    const { record, data } = await this.evidence(session, version);
    const files: ArchiveEntry[] = [
      ["artifact/" + safeExportFilename(record.asset.path, 82), data],
      ["manifest.json", prettyJson(record)],
    ];
    if (record.language) files.push(["replay.ipynb", exportNotebook(record.history, record.language)]);
    const source = script(record);
    if (source) files.push(["source/" + safeExportFilename(scriptName(record), 83), Buffer.from(source)]);
    for (const file of record.capturedEnvironment ?? []) {
      const bytes = await verifiedBlob(this.artifactDirectory,file.sha256,file.bytes,"Environment file");
      files.push(["environment/" + safeExportFilename(file.path, 82), bytes]);
    }
    files.push(["README.txt", Buffer.from([
      "This bundle contains the exact archived artifact and the recorded run evidence.",
      "Use the source and language-specific lockfiles in a disposable environment.",
      "Notebook outputs are cleared. Review every cell before executing.",
      "Declared input hashes do not include their bytes. Retrieve them separately.",
      "A clean replay and scientific validity were not established by export.",
    ].join("\n") + "\n")]);
    return tarGzip(files);
  }

  async notebookArchive(session: string) {
    const { cells, more } = await this.cells(session, 2000);
    if (more) throw new Error("The session exceeds the notebook export limit.");
    const runs = Map.groupBy(cells.filter(c => c.state !== "running"), c => c.group + ":" + c.language);
    if (!runs.size) throw new Error("No execution records to export.");
    return zipSync(Object.fromEntries([...runs.values()].map((run, i) => [
      `${run[0].language}-${i + 1}.ipynb`, exportNotebook(run, run[0].language, true),
    ])));
  }
}

const privateHeaders = { "cache-control": "private, no-store" };

export function privateJson(value: unknown) {
  return Response.json(value, { headers: privateHeaders });
}

export function attachment(body: Uint8Array | string, filename: string, type = "application/octet-stream", inline = false, exactName = false) {
  return new Response(typeof body === "string" ? body : Uint8Array.from(body), { headers: {
    "content-type": type, "content-disposition": (inline ? "inline" : "attachment") + '; filename="' + safeExportFilename(filename) + '"'
      + (exactName ? "; filename*=UTF-8''" + encodeURIComponent(filename.toWellFormed()).replace(/['()*]/gu, c => "%" + c.charCodeAt(0).toString(16)) : ""),
    "x-content-type-options": "nosniff", ...privateHeaders,
  } });
}

type ImportMetadata = { images:{files:ClaudeImage[];missing:string[]}; missingVersions:string[] };
type ImportHistory = {id:string;messages:ClaudeMessage[]};
type EventReader = (session?:string) => Promise<readonly ReviewEvent[]>;
function importMetadata(events:readonly ReviewEvent[]) {
  const record = events.find(e => e.type === importMarker);
  return record?.data as ImportMetadata | undefined;
}
function importedHistory(session:string, events:readonly ReviewEvent[]) {
  const history:ImportHistory[] = [];
  const marker = events.findIndex(e => e.type === importMarker);
  if (marker >= 0) {
    const messages:ClaudeMessage[] = [];
    for (const event of events.slice(0,marker)) {
      const role = event.type === "user/message" ? "user" : event.type === "assistant/message" ? "assistant" : undefined;
      if (!role) continue;
      const data = role === "user" ? event.data : event.data?.message;
      const text = data?.content?.filter(b => b.type === "text").map(b => b.text).join("\n\n") ?? "";
      if (text.trim()) messages.push({role,text,index:event.seq});
    }
    history.push({id:session,messages});
  }
  // Portable bundles are read-only source transcripts, not additional chat messages.
  const sources = new Map<string,ImportHistory>();
  for (const event of events) {
    if (event.type !== "tool/result") continue;
    const record = (event.data?.meta as {imported?:ImportHistory}|undefined)?.imported;
    if (record && typeof record.id === "string" && Array.isArray(record.messages)) sources.set(record.id,record);
  }
  history.push(...sources.values());
  return history;
}
async function importedActivity(session:string, events:EventReader) {
  const root = await events();
  const metadata = importMetadata(root);
  const activity:{frame:string;index:number;role:string;blocks:unknown[]}[] = [];
  const seen = new Set<string>();
  async function visit(frame:string, log:readonly ReviewEvent[]) {
    if (seen.has(frame)) return;
    seen.add(frame);
    for (const event of log) {
      if (event.type === "subagent/catalog") {
        const child = (event.data as {childId?:string}|undefined)?.childId;
        if (child && sessionToken.test(child)) await visit(child,await events(child));
      }
      if (event.type === "tool/call") {
        activity.push({frame,index:event.seq,role:"assistant",blocks:[{type:"tool_use",name:event.data?.name,input:JSON.parse(event.data?.arguments ?? "{}")}]});
      } else if (event.type === "tool/result") {
        activity.push({frame,index:event.seq,role:"user",blocks:[{type:"tool_result",content:event.data?.message?.content,is_error:event.data?.message?.isError}]});
      } else if (frame !== session && event.type === "assistant/message") {
        const blocks = event.data?.message?.content?.filter(b => b.type === "text") ?? [];
        if (blocks.length) activity.push({frame,index:event.seq,role:"assistant",blocks});
      }
    }
  }
  if (metadata) await visit(session,root.slice(0,root.findIndex(e => e.type === importMarker)));
  return {events:activity,images:metadata?.images.files.map(({sha256,versionId}) => ({sha256,versionId})) ?? [],
    missing:metadata?.missingVersions.length ?? 0, missingPreviews:metadata?.images.missing.length ?? 0};
}
export type ImportedHistory = ReturnType<typeof importedHistory>;
export type ImportedActivity = Awaited<ReturnType<typeof importedActivity>>;

export async function researchResponse(store: ResearchStore, { searchParams: query }: URL, session: string,
  events?: EventReader, assessmentOwner?: () => Promise<string>): Promise<Response> {
  const version = query.get("version");
  const view = query.get("view");
  if (!version) {
    if (view === "assessments") {
      const rows=store.assessments(session,Infinity);
      return query.get("format")==="micropublications"?attachment(prettyJson(micropublications(rows)),"assessments.jsonld","application/ld+json"):privateJson(rows);
    }
    if (view === "notebook") {
      const group = query.get("group");
      if (!group || !uuidPattern.test(group)) throw new Error("Select a kernel run to export.");
      const log = await store.cells(session, 2000);
      if (log.more) throw new Error("The session exceeds the notebook export limit; export a specific artifact run instead.");
      return notebookResponse(log.cells.filter(c => c.group === group), query.get("language") === "r" ? "r" : "python");
    }
    if (view === "claude-activity") return privateJson(events ? await importedActivity(session,events) : {events:[],images:[],missing:0});
    if (view === "imports") return privateJson(importedHistory(session,await events?.() ?? []));
    if (view === "notebooks") return attachment(await store.notebookArchive(session), "notebooks.zip", "application/zip");
    if (view === "download-artifacts") {
      return attachment(await store.downloadArtifacts(session, query.getAll("id")), "artifacts.zip", "application/zip");
    }
    if (view === "claude-image") {
      const digest = query.get("sha256");
      if (!digest || !/^[a-f0-9]{64}$/u.test(digest)) return new Response(null, {status:400});
      const image = importMetadata(await events?.() ?? [])?.images.files.find(v => v.sha256 === digest && !v.versionId);
      if (!image) return missingRecord("Imported image not found.");
      const data = await store.claudeImage(image);
      return attachment(data, digest + (data[0] === 0xff ? ".jpg" : ".png"));
    }
    return privateJson(await store.index(session));
  }
  if (view === "assessments") {
    const rows=store.assessArtifact(session,version,await assessmentOwner?.());
    return query.get("format")==="micropublications"?attachment(prettyJson(micropublications(rows)),"assessments.jsonld","application/ld+json"):privateJson(rows);
  }
  if (view === "review-packet") {
    const run = query.get("run");
    if (!run) return new Response(null,{status:400});
    return attachment(await store.reviewPacket(session, version, run), run + ".tar.gz", "application/gzip");
  }
  if (view === "bundle") return attachment(await store.capsule(session, version), "replay.tar.gz", "application/gzip");
  if (view === "file" || view === "image" || view === "text") {
    const { data, record } = await store.bytes(session, version);
    const ext = artifactExtension(record.asset.path);
    if (view === "text") {
      if (data.byteLength > 256 * 1024 || !textExtensions.has(ext)) {
        return new Response(null, { status: 415 });
      }
      return attachment(utf8.decode(data), record.asset.path, "text/plain; charset=utf-8", true);
    }
    const image = view === "image";
    const type = (image ? imageMime : downloadMime)[ext];
    if (image && !type) return new Response(null, { status: 415 });
    return attachment(data, record.displayName ?? record.asset.path, type, image, !!record.displayName);
  }
  if (view === "summary") return privateJson(await store.summary(session, version));
  const record = await store.get(session, version);
  if (view === "notebook") return notebookResponse(record.history, record.language);
  if (view === "claims") return privateJson(await store.claimReviews(session, record));
  if (view === "messages") {
    return privateJson(record.messages ? { messages: record.messages, pending: false }
      : producingMessages(await events?.() ?? [], record));
  }
  if (view === "script") {
    const source = script(record);
    const name = scriptName(record);
    return source ? attachment(source, name, downloadMime[artifactExtension(name)] ?? "text/plain") : new Response(null, { status: 404 });
  }
  if (view === "metadata") return attachment(prettyJson(record), "metadata.json", downloadMime.json);
  const [review,claims]=await Promise.all([store.review(session,record),store.claimReviews(session,record)]);
  const findings=store.assessArtifact(session,version,await assessmentOwner?.(),true).map(assessmentFinding);
  return privateJson({ ...record, review, claims, findings });
}
