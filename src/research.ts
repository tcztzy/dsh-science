import { alignmentExtensions, trackExtensions, artifactExtension, artifactSeries, artifactNumber, imageMime, latestArtifacts, scriptName, textExtensions, uuidPattern } from "./artifact-reference.js";
import { workspaceRelative } from "./workspace.js";
import { buffer } from "node:stream/consumers";
import { locks } from "node:worker_threads";
import * as fs from "node:fs/promises";
import { zipSync } from "fflate";
import { checksum as sha, tarGzip, type ArchiveEntry } from "./capsule.js";
import { producingMessages, type ReviewEvent, type ReviewRun } from "./reviewer.js";
import type { ClaudeImage } from "./claude-images.js";
import { reviewerSettings, defaultReviewer } from "./reviewer-settings.js";
import { claimSchema, reviewClaim, type Claim, type ClaimResult, type ClaimAsset } from "./claim-review.js";
import { claudeBundle, maxClaudeManifestBytes, parseClaudeMessage, versionMessages, type ClaudeBundle, type ClaudeMessage, type ClaudeOrigin } from "./claude-import.js";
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
  cwd: string; time: string; state: "running" | "success" | "error"; output?: string; error?: string;
  versions: string[]; environment: Source[] };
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
  series?: Series;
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
  if (entry.file.split("/").some(part => !part || part === "." || part === "..") || entry.name !== basename(entry.name)) {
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

export function optionalFile<T>(operation: Promise<T>) {
  return operation.catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}

export class ResearchStore {
  private activeReviews = new Set<string>();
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
  async cells(session: string, limit = 100) {
    const rows = this.db.prepare("SELECT id,created_at,record FROM cells WHERE session_id=? ORDER BY created_at DESC,id DESC LIMIT ?")
      .all(this.session(session), Number.isFinite(limit) ? limit + 1 : -1);
    return {cells:rows.slice(0,limit).reverse().map(row => ({...JSON.parse(String(row.record)),id:row.id,time:row.created_at}) as RecordCell),
      more:rows.length > limit};
  }
  async start(session: string, cell: Omit<RecordCell, "id" | "time" | "state" | "versions">) {
    const record: RecordCell = { ...cell, id: crypto.randomUUID(), time: new Date().toISOString(), state: "running", versions: [] };
    await this.finish(session, record);
    return record;
  }
  async finish(session: string, record: RecordCell) {
    const {id,time,...data} = record;
    if (!uuidPattern.test(id) || !Number.isFinite(Date.parse(time))) throw new Error("Invalid cell record.");
    this.db.prepare(`INSERT INTO cells(session_id,id,created_at,record) VALUES (?,?,?,?)
      ON CONFLICT(session_id,id) DO UPDATE SET created_at=excluded.created_at,record=excluded.record`)
      .run(this.session(session),id,time,JSON.stringify(data));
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
    return {...JSON.parse(String(row.evidence)),...this.version(row)};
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
  async claudeImage(session: string, digest: string) {
    const archive = this.importArchive<{images:{files:ClaudeImage[]}}>(session);
    const image = archive.images.files.find(file => file.sha256 === digest && !file.versionId);
    if (!image) return missingRecord("Imported image not found.");
    return verifiedBlob(this.artifactDirectory,digest,image.bytes,"Image");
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
      time: entry?.createdAt ?? new Date().toISOString(), asset: { path, bytes: bytes.length, sha256: entry?.sha256 ?? sha(bytes) },
      inputs: options.inputs ?? [], environment: cell?.environment ?? [], series, workspaceHash,
      origin: imported && { provider: "claude-science", session: imported.bundle.session,
        seriesId: imported.entry.seriesId, versionNumber: imported.entry.versionNumber },
      cell: cell?.id, language: cell?.language, source: options.source,
      truncatedHistory: options.truncatedHistory || undefined,
      capturedEnvironment: captured.length ? captured.map(f => f.descriptor) : undefined,
    };
    const details: Evidence = { id, history: options.history ?? [], code: options.code, runtime: options.runtime,
      messages: imported && versionMessages(imported.bundle.messages, id) };
    this.session(session);
    if (!uuidPattern.test(id)) throw new Error("Invalid artifact version.");
    await saveBlob(this.artifactDirectory,summary.asset.sha256,bytes);
    for (const file of captured) {
      if (file.data.length !== file.descriptor.bytes) throw new Error("Environment evidence changed.");
      await saveBlob(this.artifactDirectory,file.descriptor.sha256,file.data);
    }
    const { id:versionId, time, series:lineage, ...metadata } = summary;
    const { id:_id, ...evidence } = details;
    const artifactId = artifactSeries(summary);
    const workspaceId = this.workspaceForSession(session) ?? null;
    const db = this.db;
    // Only complete immutable snapshots become visible in the catalog.
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare(`INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,?,?)
        ON CONFLICT(session_id,id) DO UPDATE SET workspace_id=coalesce(artifacts.workspace_id,excluded.workspace_id)`)
        .run(session,artifactId,workspaceId);
      db.prepare(`INSERT INTO artifact_versions(session_id,id,artifact_id,created_at,series_number,parent_id,metadata,evidence)
        VALUES (?,?,?,?,?,?,?,?)`).run(session,versionId,artifactId,time,lineage?.number ?? null,lineage?.parent ?? null,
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
      const number = base ? 1 + Math.max(1, ...(await this.versions(session,id)).map(artifactNumber)) : 1;
      const series = { id, number, parent: base?.id };
      return { ...await this.writeVersion(session, { ...input, series }), series };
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
    return this.importClaudeBundle(session,root,bundle,folder);
  }
  async importClaudeBundle(session: string, root: string, bundle: ClaudeBundle, folder = "", missing?: string[]) {
    // Check every file and existing version before archiving any of them.
    const verified = [];
    for await (const {entry, bytes} of readClaudeArtifacts(root,bundle,folder,missing)) {
      const prior = await optionalFile(this.get(session, entry.versionId));
      if (prior && !prior.origin) throw new Error("Claude version ID conflicts with a local artifact.");
      if (prior && prior.asset.sha256 !== entry.sha256) throw new Error("A Claude version already has different bytes.");
      // Native sessions have no aggregate size limit. Recheck each file at copy time
      // instead of retaining every version in memory during the initial checks.
      verified.push({ entry, bytes: missing ? undefined : bytes, exists: !!prior });
    }
    const ids = [];
    for (const { entry, bytes, exists } of verified) {
      if (!exists) await this.writeVersion(session, {
        title: entry.name, path: entry.name, code: entry.reconstructedCode, imported: { entry, bundle },
        bytes: bytes ?? await readClaudeArtifact(root, folder, entry),
      });
      ids.push(entry.versionId);
      this.scheduleReview(session, entry.versionId);
    }
    this.db.prepare(`INSERT INTO imports(session_id,source_id,messages) VALUES (?,?,?)
      ON CONFLICT(session_id,source_id) DO UPDATE SET messages=excluded.messages`)
      .run(this.session(session),bundle.session,JSON.stringify(bundle.messages));
    return { ids, messageCount: bundle.messages.length };
  }
  saveImportArchive(session: string, archive: unknown, workspaceId?: string) {
    this.db.prepare(`INSERT INTO imports(session_id,source_id,archive) VALUES (?,?,?)
      ON CONFLICT(session_id,source_id) DO UPDATE SET archive=excluded.archive`)
      .run(this.session(session),session,JSON.stringify(archive));
    if (workspaceId) this.db.prepare("UPDATE artifacts SET workspace_id=coalesce(workspace_id,?) WHERE session_id=?").run(workspaceId,session);
  }
  importArchive<T>(session: string): T {
    const row = this.db.prepare("SELECT archive FROM imports WHERE session_id=? AND source_id=?").get(this.session(session),session);
    if (!row?.archive) return missingRecord("Claude import archive not found.");
    return JSON.parse(String(row.archive));
  }
  pendingImports() {
    return this.db.prepare("SELECT session_id FROM import_journals").all().map(row => String(row.session_id));
  }
  importJournal<T>(session: string): T | undefined {
    const row = this.db.prepare("SELECT journal FROM import_journals WHERE session_id=?").get(this.session(session));
    return row && JSON.parse(String(row.journal));
  }
  saveImportJournal(session: string, journal: unknown) {
    this.db.prepare(`INSERT INTO import_journals(session_id,journal) VALUES (?,?)
      ON CONFLICT(session_id) DO UPDATE SET journal=excluded.journal`).run(this.session(session),JSON.stringify(journal));
  }
  clearImportJournal(session: string) {
    this.db.prepare("DELETE FROM import_journals WHERE session_id=?").run(this.session(session));
  }
  async claudeActivity(session: string) {
    const archive = this.importArchive<{
      frame_messages: {frame_id:string; idx:number; msg_json:string}[];
      images: {files: ClaudeImage[]; missing: string[]}; missingVersions: string[];
    }>(session);
    const events = archive.frame_messages.flatMap(({frame_id,idx,msg_json}) => {
      const row = parseClaudeMessage(msg_json);
      if (!row || row.notice) return [];
      const activity = row.blocks.filter(b => b?.type === "tool_use" || b?.type === "tool_result" ||
        (frame_id !== session && b?.type === "text" && typeof b.text === "string" && !b.text.startsWith("[System]")));
      return activity.length ? [{frame:frame_id, index:idx, role:row.role, blocks:activity}] : [];
    });
    return { events, images: archive.images.files.map(({sha256,versionId}) => ({sha256,versionId})),
      missing: archive.images.missing.length + archive.missingVersions.length };
  }
  async imported(session: string) {
    return this.db.prepare("SELECT source_id,messages FROM imports WHERE session_id=? AND messages IS NOT NULL ORDER BY source_id").all(this.session(session))
      .map(row => ({id:String(row.source_id),messages:JSON.parse(String(row.messages)) as ClaudeMessage[]}));
  }
  /** Queue an independent integrity pass; the same deterministic check is available on demand. */
  scheduleReview(session: string, id: string) {
    void this.get(session, id).then(record => this.review(session, record)).catch(() => {});
  }
  async review(session: string, record: VersionRecord) {
    const findings: ReviewFinding[] = [];
    const add = (pass: boolean, good: string, bad: string) => findings.push({ level: pass ? "pass" : "warning", message: pass ? good : bad });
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
    const warn = (message: string) => findings.push({ level: "warning", message });
    if (record.truncatedHistory) warn("Earlier kernel cells were outside the capture limit; replay history is incomplete.");
    warn(record.inputs.length ? "Declared input hashes were observed at publication, not traced during execution."
      : "No input files were declared. Runtime file, network and database inputs were not traced.");
    warn("Integrity check only. See separate numeric claim checks where available. Citations, scientific conclusions and clean reproduction were not evaluated.");
    this.saveReview(session,record.id,"integrity","",new Date().toISOString(),findings);
    return findings;
  }
  async queueClaimReview(session: string, version: string, args: unknown[]) {
    if (!Array.isArray(args) || !args.length || args.length > 16) throw new Error("Provide between 1 and 16 explicit claims.");
    const claims = args.map(value => claimSchema.parse(value));
    const report = await this.get(session, version);
    const count = this.db.prepare("SELECT count(*) AS count FROM reviews WHERE session_id=? AND version_id=? AND kind='claims'")
      .get(this.session(session),report.id);
    if (Number(count?.count) >= 100) throw new Error("This report has reached its 100 review limit.");
    const record: ClaimReview = { id: crypto.randomUUID(), created: new Date().toISOString(), state:"queued", claims };
    this.saveReview(session,report.id,"claims",record.id,record.created,record);
    void this.resumeClaimReview(session,version,record);
    return record.id;
  }
  private saveReview(session: string, version: string, kind: "integrity" | "claims" | "reviewer", id: string, time: string, record: unknown) {
    this.db.prepare(`INSERT INTO reviews(session_id,version_id,kind,id,created_at,record) VALUES (?,?,?,?,?,?)
      ON CONFLICT(session_id,version_id,kind,id) DO UPDATE SET record=excluded.record,created_at=excluded.created_at`)
      .run(this.session(session),version,kind,id,time,JSON.stringify(record));
  }
  private reviewRows<T>(session: string, version: string, kind: "claims" | "reviewer", limit: number): T[] {
    return this.db.prepare("SELECT record FROM reviews WHERE session_id=? AND version_id=? AND kind=? ORDER BY created_at DESC,id LIMIT ?")
      .all(this.session(session),version,kind,Number.isFinite(limit) ? limit : -1).map(row => JSON.parse(String(row.record)) as T);
  }
  private async resumeClaimReview(session: string, report: string, review: ClaimReview) {
    const run = session + ":" + report + ":" + review.id;
    if (review.state !== "queued" || this.activeReviews.has(run) || this.activeReviews.size >= 8) return;
    this.activeReviews.add(run);
    try {
      const assets: Record<string, Promise<ClaimAsset>> = Object.create(null);
      const load = (version: string, cellOutput = false) => {
        const cacheKey = version + (cellOutput ? ":cell" : ":text");
        return assets[cacheKey] ??= this.evidence(session, version).then(({ record, data }) => {
          if (cellOutput) {
            const cell = record.history.find(c => c.id === record.cell && c.state === "success");
            return { ...record.asset, text:"", cell };
          }
          if (data.byteLength > 4 * 1024 * 1024) throw new Error("Review evidence exceeds the 4 MiB text limit.");
          return { ...record.asset, text: utf8.decode(data) };
        });
      };
      const results = [];
      for (const claim of review.claims) results.push(await reviewClaim(report,claim,load));
      this.saveReview(session,report,"claims",review.id,review.created,{ ...review, state:"complete",results } satisfies ClaimReview);
    } catch {
      // Leave the review queued for the next read after a transient I/O failure.
    } finally {
      this.activeReviews.delete(run);
    }
  }
  async claimReviews(session: string, report: Version) {
    const runs = this.reviewRows<ClaimReview>(session,report.id,"claims",100);
    for (const run of runs) void this.resumeClaimReview(session,report.id,run);
    return runs.slice(0, 20);
  }

  async loadReviewerRuns(session: string, limit = 20) {
    return this.reviewRows<ReviewRun>(session,"","reviewer",limit);
  }
  async saveReviewerRun(session: string, run: ReviewRun) {
    this.saveReview(session,"","reviewer",run.id,run.time,run);
  }

  async loadReviewerSettings(session: string) {
    const saved = this.db.prepare("SELECT settings FROM review_settings WHERE session_id=?").get(this.session(session));
    return saved === undefined ? defaultReviewer : reviewerSettings.parse(JSON.parse(String(saved.settings)));
  }
  async saveReviewerSettings(session: string, settings: typeof defaultReviewer) {
    this.db.prepare(`INSERT INTO review_settings(session_id,settings) VALUES (?,?)
      ON CONFLICT(session_id) DO UPDATE SET settings=excluded.settings`).run(this.session(session),JSON.stringify(settings));
  }

  async reviewPacket(session: string, version: string, run: string) {
    if (!uuidPattern.test(run)) throw new Error("Invalid review ID.");
    const report = await this.bytes(session,version);
    const row = this.db.prepare("SELECT record FROM reviews WHERE session_id=? AND version_id=? AND kind='claims' AND id=?")
      .get(this.session(session),report.record.id,run) ?? missingRecord("Review not found.");
    const batch: ClaimReview = JSON.parse(String(row.record));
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

export async function researchResponse(store: ResearchStore, { searchParams: query }: URL, session: string,
  events?: () => Promise<readonly ReviewEvent[]>): Promise<Response> {
  const version = query.get("version");
  const view = query.get("view");
  if (!version) {
    if (view === "notebook") {
      const group = query.get("group");
      if (!group || !uuidPattern.test(group)) throw new Error("Select a kernel run to export.");
      const log = await store.cells(session, 2000);
      if (log.more) throw new Error("The session exceeds the notebook export limit; export a specific artifact run instead.");
      return notebookResponse(log.cells.filter(c => c.group === group), query.get("language") === "r" ? "r" : "python");
    }
    if (view === "claude-activity") return privateJson(await store.claudeActivity(session));
    if (view === "imports") return privateJson(await store.imported(session));
    if (view === "notebooks") return attachment(await store.notebookArchive(session), "notebooks.zip", "application/zip");
    if (view === "download-artifacts") {
      return attachment(await store.downloadArtifacts(session, query.getAll("id")), "artifacts.zip", "application/zip");
    }
    if (view === "claude-image") {
      const digest = query.get("sha256");
      if (!digest || !/^[a-f0-9]{64}$/u.test(digest)) return new Response(null, {status:400});
      const data = await store.claudeImage(session, digest);
      return attachment(data, digest + (data[0] === 0xff ? ".jpg" : ".png"));
    }
    return privateJson(await store.index(session));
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
  const [review, claims, runs] = await Promise.all([
    store.review(session, record), store.claimReviews(session, record), store.loadReviewerRuns(session, Infinity),
  ]);
  const findings = runs.flatMap(run => run.status === "complete"
    ? run.findings?.filter(f => f.evidence === version) ?? [] : []);
  return privateJson({ ...record, review, claims, findings });
}
