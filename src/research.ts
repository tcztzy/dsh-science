import { artifactSeries, artifactNumber, uuidPattern, latestArtifacts, scriptName } from "./artifact-reference.js";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { glob, mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { gzipSync } from "node:zlib";
import { checksum as sha, tar } from "./capsule.js";
import { producingMessages, type ReviewEvent, type ReviewRun } from "./reviewer.js";
import type { ClaudeImage } from "./claude-images.js";
import { reviewerSettings } from "./reviewer-settings.js";
import { claimSchema, reviewClaim, type Claim, type ClaimResult } from "./claim-review.js";
import { claudeBundle, maxClaudeManifestBytes, versionMessages, type ClaudeBundle, type ClaudeMessage, type ClaudeOrigin } from "./claude-import.js";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

const sessionToken = /^[A-Za-z0-9_-]{1,160}$/u;
const maxAsset = 16 * 1024 * 1024;
const maxCode = 1024 * 1024;
const maxInputs = 16;
const allowed = new Set(["png", "jpg", "jpeg", "webp", "svg", "pdf", "csv", "tsv", "json", "md", "txt",
  "ipynb", "html", "tex", "typ", "pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz", "fasta", "fa", "faa",
  "aln", "clustal", "bed", "bedgraph", "gff", "gff3", "gtf", "vcf", "nwk", "newick", "r", "py", "jl"]);
const mime: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const downloadMime: Record<string, string> = {
  ...mime, pdf:"application/pdf", csv:"text/csv", tsv:"text/tab-separated-values",
  json:"application/json", ipynb:"application/x-ipynb+json", md:"text/markdown", txt:"text/plain",
  py:"text/x-python", r:"text/x-r", jl:"text/x-julia",
  tex:"application/x-tex", pdb:"chemical/x-pdb", cif:"chemical/x-cif",
  mol:"chemical/x-mdl-molfile", mol2:"chemical/x-mol2", sdf:"chemical/x-mdl-sdfile",
};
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
export type VersionRecord = Version & { code?: string; history: RecordCell[]; messages?: ClaudeMessage[];
  runtime?: { name: string; version: string; packages: [string,string][] } };
export type ResearchIndex = { cells: RecordCell[]; versions: Version[]; moreCells: boolean };

function inside(base: string, path: string) {
  const rel = relative(base, path);
  return !!rel && !isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep);
}
export async function workspaceFile(root: string, path: string, limit = maxAsset) {
  if (typeof path !== "string" || !path || path.includes("\0") || isAbsolute(path)) {
    throw new Error("Use an explicit path relative to this DSH workspace.");
  }
  const base = await realpath(root);
  const candidate = resolve(base, path);
  if (!inside(base, candidate)) throw new Error("This file is outside the workspace.");
  const real = await realpath(candidate);
  if (!inside(base, real)) throw new Error("This file is outside the workspace.");
  // Reject a replacement symlink and avoid blocking on FIFOs.
  const f = await open(real, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const before = await f.stat();
    if (!before.isFile() || before.size > limit || await realpath(candidate) !== real) {
      throw new Error("Expected a regular, bounded file inside the workspace.");
    }
    const bytes = Buffer.alloc(before.size + 1);
    let position = 0;
    while (position < bytes.length) {
      const { bytesRead } = await f.read(bytes, position, bytes.length - position, position);
      if (!bytesRead) break;
      position += bytesRead;
    }
    const after = await f.stat();
    if (position !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
      throw new Error("File changed during capture; retry after it stops changing.");
    }
    const data = bytes.subarray(0, position);
    return { descriptor: { path: relative(base, candidate).split(sep).join("/"), bytes: position, sha256: sha(data) }, data, base };
  } finally { await f.close(); }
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
    let bytes;
    try { bytes = await readClaudeArtifact(root, folder, entry); }
    catch (error) {
      if (!missing || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      missing.push(entry.versionId);
      continue;
    }
    yield { entry, bytes };
  }
}

function exportNotebook(cells: RecordCell[], language: Language, recorded = false) {
  return {
    nbformat: 4, nbformat_minor: 5,
    metadata: language === "python"
      ? { kernelspec: { name: "python3", display_name: "Python 3", language: "python" } }
      : { kernelspec: { name: "ir", display_name: "R", language: "R" } },
    cells: cells.filter(c => c.language === language && c.state !== "running").map((c, i) => ({
      cell_type: "code", id: c.id, source: c.code, execution_count: null, outputs: [],
      metadata: { dsh_science: { cwd: c.cwd, state: c.state, environment: c.environment } },
      ...(recorded ? { execution_count: i + 1, outputs: [c.output, c.error].filter(Boolean).map(value => ({
        output_type: "display_data", data: { "text/plain": value }, metadata: {},
      })) } : {}),
    })),
  };
}

function asVersion(record: VersionRecord): Version {
  const { code, history, messages, runtime, ...value } = record;
  return value;
}

function script(record: VersionRecord) {
  if (!record.cell) return record.code;
  const last = record.history.findIndex(c => c.id === record.cell);
  const producer = record.history[last];
  if (!producer || producer.state !== "success") return;
  return record.history.slice(0, last + 1).filter(c => c.group === producer.group && c.state === "success")
    .map(c => c.code).join("\n\n");
}

function nextSeries(versions: Version[], parent?: Version): Series {
  if (!parent) return { id: randomUUID(), number: 1 };
  const id = artifactSeries(parent);
  const number = 1 + Math.max(1, ...versions.filter(v => artifactSeries(v) === id).map(artifactNumber));
  return { id, number, parent: parent.id };
}

export function safeExportFilename(path: string, maxLength = 120) {
  const name = basename(path).replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, maxLength);
  return name && name !== "." && name !== ".." ? name : "artifact";
}

export class ResearchStore {
  private activeReviews = new Set<string>();
  private saves = new Map<string, Promise<unknown>>();
  constructor(private readonly home = join(process.env.DSH_HOME || join(homedir(), ".dsh"), "science")) {}
  environmentRoot() { return join(this.home, "environments"); }
  root(session: string) {
    if (!sessionToken.test(session)) throw new Error("Invalid session ID.");
    return join(this.home, session);
  }
  private async json<T>(file: string): Promise<T> {
    return JSON.parse(await readFile(file, "utf8")) as T;
  }
  private async put(path: string, data: unknown) {
    const scratch = path + "." + randomUUID() + ".tmp";
    try {
      await writeFile(scratch, JSON.stringify(data), { mode: 0o600, flag: "wx" });
      await rename(scratch, path);
    } finally { await rm(scratch, { force: true }); }
  }
  async cells(session: string, limit = 100) {
    const dir = join(this.root(session), "cells");
    const files = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    const sorted = files.filter(x => /^\d{13}-/u.test(x) && x.endsWith(".json") && uuidPattern.test(x.slice(14,-5))).sort();
    return { cells: await Promise.all(sorted.slice(-limit).map(file => this.json<RecordCell>(join(dir, file)))),
      more: sorted.length > limit };
  }
  private cellFile(session: string, cell: RecordCell) {
    const time = Date.parse(cell.time);
    if (!uuidPattern.test(cell.id) || !Number.isFinite(time)) throw new Error("Invalid cell record.");
    return join(this.root(session), "cells", time.toString().padStart(13, "0") + "-" + cell.id + ".json");
  }
  async start(session: string, cell: Omit<RecordCell, "id" | "time" | "state" | "versions">) {
    const record: RecordCell = { ...cell, id: randomUUID(), time: new Date().toISOString(), state: "running", versions: [] };
    await mkdir(join(this.root(session), "cells"), { recursive: true, mode: 0o700 });
    await this.put(this.cellFile(session, record), record);
    return record;
  }
  async finish(session: string, record: RecordCell) {
    await this.put(this.cellFile(session, record), record);
  }
  async versions(session: string): Promise<Version[]> {
    const dir = join(this.root(session), "versions");
    const ids = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    const versions = await Promise.all(ids.filter(id => uuidPattern.test(id)).map(async id =>
      this.named(session, await this.json<Version>(join(dir, id, "summary.json")))));
    return versions.sort((a,b) => b.time.localeCompare(a.time));
  }
  async index(session: string): Promise<ResearchIndex> {
    const [log, versions] = await Promise.all([this.cells(session), this.versions(session)]);
    return { cells: log.cells, versions, moreCells: log.more };
  }
  async get(session: string, id: string) {
    if (!uuidPattern.test(id)) throw new Error("Invalid artifact version.");
    const found = await this.json<VersionRecord>(join(this.root(session), "versions", id, "metadata.json"));
    if (found.id !== id) throw new Error("Artifact version ID mismatch.");
    return this.named(session, found);
  }
  private nameFile(session: string, version: Version) {
    return join(this.root(session), "artifact-names", sha(Buffer.from(artifactSeries(version))) + ".json");
  }
  private flagFile(session: string, version: Version) {
    return join(this.root(session), "artifact-flags", sha(Buffer.from(artifactSeries(version))) + ".json");
  }
  private async optionalJson<T>(file: string): Promise<T | undefined> {
    try { return await this.json<T>(file); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  private async named<T extends Version>(session: string, version: T): Promise<T> {
    const [name, flag] = await Promise.all([
      this.optionalJson<string>(this.nameFile(session, version)),
      this.optionalJson<"starred" | "hidden" | null>(this.flagFile(session, version)),
    ]);
    return { ...version, ...(name ? { title: name, displayName: name } : {}), ...(flag ? { [flag]: true } : {}) };
  }
  async setArtifactFlag(session: string, id: string, flag: "starred" | "hidden", value: boolean) {
    if (!["starred", "hidden"].includes(flag) || typeof value !== "boolean") throw new Error("Invalid artifact setting.");
    const record = await this.get(session, id);
    await mkdir(join(this.root(session), "artifact-flags"), { recursive: true, mode: 0o700 });
    await this.put(this.flagFile(session, record), value ? flag : null);
  }
  async renameArtifact(session: string, id: string, value: unknown) {
    const name = typeof value === "string" ? value.trim() : "";
    if (!name || name.length > 160 || /^[.]+$/u.test(name) || /[\u0000-\u001f\u007f/\\]/u.test(name)) {
      throw new Error("Enter a valid artifact name (up to 160 characters, no slashes).");
    }
    const record = await this.get(session, id);
    await mkdir(join(this.root(session), "artifact-names"), { recursive: true, mode: 0o700 });
    await this.put(this.nameFile(session, record), name);
    return name;
  }
  async bytes(session: string, id: string) {
    const record = await this.get(session, id);
    const data = await readFile(join(this.root(session), "versions", record.id, "artifact"));
    if (data.length !== record.asset.bytes || sha(data) !== record.asset.sha256) throw new Error("Artifact checksum mismatch.");
    return { record, data };
  }
  async writeVersion(session: string, options: {
    title: string; path: string; bytes: Uint8Array; code?: string; source?: Source;
    inputs?: Source[]; environment?: Source[]; captured?: { descriptor: Source; data: Buffer }[];
    history?: RecordCell[]; truncatedHistory?: boolean; cell?: RecordCell; runtime?: VersionRecord["runtime"];
    imported?: { entry: ClaudeBundle["versions"][number]; session: string; messages: ClaudeMessage[] };
    time?: string; series?: Series; workspaceHash?: string;
  }) {
    // Only freshly published workspace files and kernel outputs need the publication checks.
    const extension = options.path.toLowerCase().split(".").at(-1) ?? "";
    const restored = options.series?.parent && !options.workspaceHash && !options.cell;
    if (!options.imported && !restored && (!allowed.has(extension) || !options.bytes.length || options.bytes.length > maxAsset)) {
      throw new Error("Unsupported or empty artifact, or larger than 16 MiB.");
    }
    const entry = options.imported?.entry;
    const record: VersionRecord = {
      id: entry?.versionId ?? randomUUID(),
      title: options.title.replace(/[\r\n\x00-\x1f]/gu, " ").trim().slice(0, 160) || basename(options.path),
      time: options.time ?? new Date().toISOString(), asset: { path: options.path, bytes: options.bytes.length, sha256: entry?.sha256 ?? sha(options.bytes) },
      inputs: options.inputs ?? [], environment: options.environment ?? [], history: options.history ?? [],
    };
    if (options.series) record.series = options.series;
    if (options.workspaceHash) record.workspaceHash = options.workspaceHash;
    if (options.imported) {
      const {entry, session, messages} = options.imported;
      record.origin = { provider: "claude-science", session, seriesId: entry.seriesId, versionNumber: entry.versionNumber };
      record.messages = versionMessages(messages, entry.versionId);
    }
    if (options.cell) {
      record.cell = options.cell.id;
      record.language = options.cell.language;
      if (options.runtime) record.runtime = options.runtime;
    }
    if (options.truncatedHistory) record.truncatedHistory = true;
    if (options.captured?.length) record.capturedEnvironment = options.captured.map(f => f.descriptor);
    if (options.code !== undefined) record.code = options.code;
    if (options.source) record.source = options.source;
    const versions = join(this.root(session), "versions");
    const temp = join(versions, "." + record.id);
    await mkdir(versions, { recursive: true, mode: 0o700 });
    await mkdir(temp, { mode: 0o700 });
    try {
      await writeFile(join(temp, "artifact"), options.bytes, { mode: 0o600, flag: "wx" });
      await this.put(join(temp, "metadata.json"), record);
      await this.put(join(temp, "summary.json"), asVersion(record));
      for (const [i, file] of (options.captured ?? []).entries()) {
        if (sha(file.data) !== file.descriptor.sha256) throw new Error("Environment evidence changed.");
        await writeFile(join(temp, "env-" + i), file.data, { mode: 0o600, flag: "wx" });
      }
      await rename(temp, join(versions, record.id));
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
    return asVersion(record);
  }
  private saveVersion<T>(session: string, write: () => Promise<T>) {
    const save = (this.saves.get(session) ?? Promise.resolve()).then(write);
    const settled = save.catch(() => undefined);
    this.saves.set(session, settled);
    void settled.then(() => { if (this.saves.get(session) === settled) this.saves.delete(session); });
    return save;
  }
  reviseKernelArtifact(session: string, parentId: string, options: Parameters<ResearchStore["writeVersion"]>[1] & { cell: RecordCell }) {
    return this.saveVersion(session, async () => {
      const parent = await this.get(session, parentId);
      return this.writeVersion(session, {
        ...options, series: nextSeries(await this.versions(session), parent),
      });
    });
  }
  restoreVersion(session: string, id: string) {
    return this.saveVersion(session, async () => {
      const { record, data } = await this.bytes(session, id);
      const versions = await this.versions(session);
      return this.writeVersion(session, {
        title: record.title, path: record.asset.path, bytes: data,
        series: nextSeries(versions, record),
      });
    });
  }
  fileVersion(session: string, root: string, args: { path: string; title?: string; source?: string; inputs?: string[]; version_of?: string }) {
    return this.saveVersion(session, async () => {
      if (args.inputs && (!Array.isArray(args.inputs) || args.inputs.length > maxInputs)) throw new Error("Provide at most 16 workspace inputs.");
      const asset = await workspaceFile(root, args.path);
      const src = args.source ? await workspaceFile(root, args.source, maxCode) : undefined;
      const inputs = [];
      for (const path of new Set(args.inputs ?? [])) inputs.push((await workspaceFile(root, path)).descriptor);
      const filename = basename(asset.descriptor.path);
      const workspaceHash = sha(Buffer.from(asset.base));
      const versions = await this.versions(session);
      const parent = args.version_of
        ? versions.find(v => v.id === args.version_of)
          ?? versions.filter(v => v.series?.id === args.version_of || v.origin?.seriesId === args.version_of)
            .sort((a,b) => artifactNumber(b) - artifactNumber(a))[0]
        : versions.filter(v => v.workspaceHash === workspaceHash && v.asset.path === asset.descriptor.path)
          .sort((a,b) => artifactNumber(b) - artifactNumber(a))[0];
      if (args.version_of && !parent) throw new Error("Artifact or version not found in this session.");
      const series = nextSeries(versions, parent);
      const version = await this.writeVersion(session, { title: args.title ?? filename, path: asset.descriptor.path,
        bytes: asset.data, code: src?.data.toString("utf8"), source: src?.descriptor, inputs, series, workspaceHash });
      return { ...version, series };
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
      const prior = await this.get(session, entry.versionId).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
      if (prior && !prior.origin) throw new Error("Claude version ID conflicts with a local artifact.");
      if (prior && prior.asset.sha256 !== entry.sha256) throw new Error("A Claude version already has different bytes.");
      // Native sessions have no aggregate size limit. Recheck each file at copy time
      // instead of retaining every version in memory during the initial checks.
      verified.push({ entry, bytes: missing ? undefined : bytes, prior });
    }
    const ids = [];
    for (const { entry, bytes, prior } of verified) {
      const version = prior ?? await this.writeVersion(session, { title: entry.name, path: entry.name, code: entry.reconstructedCode,
        bytes: bytes ?? await readClaudeArtifact(root,folder,entry), time: entry.createdAt,
        imported: { entry, session: bundle.session, messages: bundle.messages } });
      ids.push(version.id);
      this.scheduleReview(session, version.id);
    }
    const transcript = join(this.root(session), "imports");
    await mkdir(transcript, { recursive: true, mode: 0o700 });
    await this.put(join(transcript, bundle.session + ".json"), bundle.messages);
    return { ids, messageCount: bundle.messages.length };
  }
  saveClaudeHistory(session: string, archive: object) {
    return this.put(join(this.root(session), "claude-science.json"), archive);
  }
  async claudeActivity(session: string) {
    const archive = await this.json<{
      frame_messages: {frame_id:string; idx:number; msg_json:string}[];
      images: {files: ClaudeImage[]; missing: string[]}; missingVersions: string[];
    }>(join(this.root(session), "claude-science.json"));
    const events = archive.frame_messages.flatMap(({frame_id,idx,msg_json}) => {
      const row = JSON.parse(msg_json);
      if (row._harness_notice || !["user","assistant"].includes(row.role)) return [];
      const blocks = typeof row.content === "string" ? [{type:"text",text:row.content}] : row.content;
      if (!Array.isArray(blocks)) return [];
      const activity = blocks.filter(b => b?.type === "tool_use" || b?.type === "tool_result" ||
        (frame_id !== session && b?.type === "text" && typeof b.text === "string" && !b.text.startsWith("[System]")));
      return activity.length ? [{frame:frame_id, index:idx, role:row.role, blocks:activity}] : [];
    });
    return { events, images: archive.images.files.map(({sha256,versionId}) => ({sha256,versionId})),
      missing: archive.images.missing.length + archive.missingVersions.length };
  }
  async pendingImports() {
    const ids = new Set<string>();
    for await (const file of glob("*/pending-import.json", {cwd:this.home})) {
      const id = dirname(file);
      if (uuidPattern.test(id)) ids.add(id);
    }
    return ids;
  }
  pendingImport(session: string) {
    return this.optionalJson<readonly unknown[]>(join(this.root(session), "pending-import.json"));
  }
  savePendingImport(session: string, events: readonly unknown[]) {
    return this.put(join(this.root(session), "pending-import.json"), events);
  }
  clearPendingImport(session: string) {
    return rm(join(this.root(session), "pending-import.json"));
  }
  async imported(session: string) {
    const dir = join(this.root(session), "imports");
    const ids = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    return Promise.all(ids.filter(x => x.endsWith(".json") && uuidPattern.test(x.slice(0, -5)))
      .map(async id => ({ id: id.slice(0, -5), messages: await this.json<ClaudeMessage[]>(join(dir,id)) })));
  }
  /** Queue an independent integrity pass; the same deterministic check is available on demand. */
  scheduleReview(session: string, id: string) {
    void this.review(session, id).catch(() => {});
  }
  async review(session: string, id: string): Promise<ReviewFinding[]> {
    const record = await this.get(session, id);
    const findings: ReviewFinding[] = [];
    const add = (pass: boolean, good: string, bad: string) => findings.push({ level: pass ? "pass" : "warning", message: pass ? good : bad });
    const bytes = await this.bytes(session, id).then(() => true, () => false);
    add(bytes, "Archived bytes match the version SHA-256.", "Archived bytes are missing or do not match the version SHA-256.");
    const producer = record.history.find(cell => cell.id === record.cell);
    add(!!producer && producer.state === "success" && producer.code === record.code,
      "The saved code matches the successful cell that produced this version.",
      record.cell ? "The producing cell is missing, unsuccessful or differs from the saved code."
        : record.source ? "A script was captured without a recorded run." : "No executed cell or source script was recorded.");
    if (record.source) add(record.code !== undefined && sha(Buffer.from(record.code)) === record.source.sha256,
      "Captured source text matches the source SHA-256.", "Captured text does not reconstruct the source bytes.");
    add(record.environment.length > 0, "Environment file paths and SHA-256 fingerprints recorded.", "No environment files were recorded for this version.");
    if (record.environment.length) {
      add(record.capturedEnvironment?.length === record.environment.length,
        "Environment manifest and lock file bytes are included in the replay bundle.",
        "One or more environment files could not be archived with the captured SHA-256.");
    }
    if (record.cell) add(!!record.runtime, "Language version and installed packages were captured from the producing kernel.",
      "No installed package inventory was captured for this version.");
    if (record.truncatedHistory) findings.push({ level: "warning", message: "Earlier kernel cells were outside the capture limit; replay history is incomplete." });
    if (record.inputs.length) findings.push({ level: "warning", message: "Declared input hashes were observed at publication, not traced during execution." });
    else findings.push({ level: "warning", message: "No input files were declared. Runtime file, network and database inputs were not traced." });
    findings.push({ level: "warning", message: "Integrity check only. See separate numeric claim checks where available. Citations, scientific conclusions and clean reproduction were not evaluated." });
    await this.put(join(this.root(session), "versions", record.id, "review.json"), findings);
    return findings;
  }
  async queueClaimReview(session: string, version: string, args: unknown[]) {
    if (!Array.isArray(args) || !args.length || args.length > 16) throw new Error("Provide between 1 and 16 explicit claims.");
    const claims = args.map(value => claimSchema.parse(value));
    const report = await this.get(session,version);
    const dir = join(this.root(session),"versions",report.id,"claims");
    await mkdir(dir,{recursive:true,mode:0o700});
    if ((await readdir(dir)).length >= 100) throw new Error("This report has reached its 100 review limit.");
    const record: ClaimReview = { id: randomUUID(), created: new Date().toISOString(), state:"queued", claims };
    await this.put(join(dir,record.id+".json"),record);
    this.resumeClaimReview(session,report.id,dir,record);
    return record.id;
  }
  private resumeClaimReview(session: string, report: string, dir: string, review: ClaimReview) {
    const run = join(dir,review.id+".json");
    if (review.state !== "queued" || this.activeReviews.has(run)) return;
    if (this.activeReviews.size >= 8) return; // available for resumption on the next Review read
    this.activeReviews.add(run);
    void (async () => {
      const assets = new Map<string, Promise<{ text:string; path:string; sha256:string; cell?: { id:string; output:string } }>>();
      const load = (version: string, cellOutput = false) => {
        const cacheKey = version + (cellOutput ? ":cell" : ":text");
        const prior = assets.get(cacheKey);
        if (prior) return prior;
        const pending = this.bytes(session,version).then(({record,data}) => {
          if (cellOutput) {
            const cell = record.cell && record.history.find(c => c.id === record.cell && c.state === "success");
            return { text:"", path:record.asset.path, sha256:record.asset.sha256,
              ...(cell && typeof cell.output === "string" ? { cell:{ id:cell.id, output:cell.output } } : {}) };
          }
          if (data.byteLength > 4 * 1024 * 1024) throw new Error("Review evidence exceeds the 4 MiB text limit.");
          return { text: new TextDecoder("utf-8",{fatal:true}).decode(data), path: record.asset.path, sha256: record.asset.sha256 };
        });
        assets.set(cacheKey,pending);
        return pending;
      };
      const results = [];
      for (const claim of review.claims) results.push(await reviewClaim(report,claim,load));
      await this.put(run,{ ...review, state:"complete",results } satisfies ClaimReview);
    })().catch(() => { /* keep queued for the next view after transient I/O failure */ }).finally(() => this.activeReviews.delete(run));
  }
  async claimReviews(session: string, version: string) {
    const report = await this.get(session,version);
    const dir = join(this.root(session),"versions",report.id,"claims");
    const files = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    const runs = await Promise.all(files.filter(f => f.endsWith(".json") && uuidPattern.test(f.slice(0,-5)))
      .map(file => this.json<ClaimReview>(join(dir,file))));
    runs.sort((a,b) => b.created.localeCompare(a.created));
    for (const run of runs) this.resumeClaimReview(session,report.id,dir,run);
    return runs.slice(0, 20);
  }

  async loadReviewerRuns(session: string, version?: string): Promise<ReviewRun[]> {
    const dir = join(this.root(session),"reviewer");
    const files = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    const runs = await Promise.all(files.filter(f => /^review_[0-9a-f]{32}\.json$/u.test(f))
      .map(file => this.json<ReviewRun>(join(dir,file))));
    runs.sort((a,b) => b.time.localeCompare(a.time));
    if (!version) return runs.slice(0,20);
    return runs.flatMap(run => {
      const findings = run.status === "complete" && run.findings?.filter(f => f.evidence === version);
      return findings && findings.length ? [{...run,findings}] : [];
    });
  }
  async saveReviewerRun(session: string, run: ReviewRun) {
    const dir = join(this.root(session),"reviewer");
    await mkdir(dir,{recursive:true,mode:0o700});
    await this.put(join(dir,run.id+".json"),run);
  }

  async loadReviewerSettings(session: string) {
    return this.json<unknown>(join(this.root(session),"reviewer-settings.json"))
      .then(value => reviewerSettings.parse(value),error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
  }
  async saveReviewerSettings(session: string, value: unknown) {
    const root = this.root(session);
    await mkdir(root,{recursive:true,mode:0o700});
    await this.put(join(root,"reviewer-settings.json"),reviewerSettings.parse(value));
  }

  async reviewPacket(session: string, version: string, run: string) {
    if (!uuidPattern.test(run)) throw new Error("Invalid review ID.");
    const report = await this.bytes(session,version);
    const batch = await this.json<ClaimReview>(join(this.root(session),"versions",report.record.id,"claims",run + ".json"));
    if (batch.id !== run || batch.state !== "complete" || !batch.results || batch.results.length !== batch.claims.length) {
      throw new Error("The review must be complete before export.");
    }
    const files: {name:string; data:Uint8Array}[] = [];
    const evidence: {reference:string; version?:string; entry?:string; sha256?:string; bytes?:number; absent?:true}[] = [];
    let size = 0;
    const keep = (prefix: string, asset: typeof report) => {
      size += asset.data.byteLength;
      if (size > 24 * 1024 * 1024) throw new Error("Review evidence exceeds the 24 MiB export limit.");
      const entry = prefix + "/" + safeExportFilename(asset.record.asset.path,48);
      files.push({name:entry,data:asset.data});
      return {entry,version:asset.record.id,sha256:asset.record.asset.sha256,bytes:asset.data.byteLength};
    };
    const manuscript = keep("report",report);
    for (const reference of new Set(batch.claims.map(c => c.evidence_version))) {
      const expected = new Set(batch.results.filter(r => r.evidenceVersion === reference).flatMap(r => r.evidenceHash ? [r.evidenceHash] : []));
      const asset = await this.bytes(session,reference).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT" && !expected.size) return undefined;
        throw error;
      });
      if (asset && expected.size && (expected.size !== 1 || !expected.has(asset.record.asset.sha256))) {
        throw new Error("The reviewed evidence no longer matches its recorded hash.");
      }
      evidence.push(asset ? {reference,...keep("evidence/" + (evidence.length + 1),asset)} : {reference,absent:true});
    }
    if (batch.results.some(r => r.reportHash && r.reportHash !== manuscript.sha256)) throw new Error("The reviewed report no longer matches its recorded hash.");
    files.push({name:"review.json",data:Buffer.from(JSON.stringify({schema:"dsh-science.review/1",manuscript,evidence,batch,
      limitation:"Numeric checks only. Captured cell excerpts record what the cell printed, not what its code actually applied."},null,2))});
    return gzipSync(tar(files));
  }

  downloadArtifacts(session: string, ids: readonly string[]) {
    return this.downloadArtifactSelection([...new Set(ids)].map(id => ({session,id})));
  }

  async downloadArtifactSelection(selected: readonly {session: string; id: string}[]) {
    if (!selected.length || selected.length > 50) throw new Error("Select 1–50 artifacts.");
    const catalogs = new Map<string, Map<string, Version>>();
    const entries: Record<string, Uint8Array> = Object.create(null);
    const names = new Set<string>(["renamed_files.txt"]);
    const renamed: string[] = [];
    let total = 0;
    for (const {session,id} of selected) {
      let latest = catalogs.get(session);
      if (!latest) {
        latest = new Map(latestArtifacts(await this.versions(session)).map(v => [v.id,v]));
        catalogs.set(session,latest);
      }
      const version = latest.get(id);
      if (!version) throw new Error("A selection is no longer the latest version; reopen the export.");
      total += version.asset.bytes;
      if (total > 64 * 1024 * 1024) throw new Error("Selected artifacts exceed 64 MiB.");
      const original = basename(version.asset.path);
      const cleaned = safeExportFilename(original).replace(/^\.+/u, "_");
      const base = /^(?:CMakeLists\.txt|GNUmakefile|Makefile|package\.json|pyproject\.toml|setup\.py)$/iu.test(cleaned)
        ? "_" + cleaned : cleaned;
      const dot = base.lastIndexOf(".");
      const stem = dot > 0 ? base.slice(0, dot) : base, ext = dot > 0 ? base.slice(dot) : "";
      let name = base;
      for (let n = 2; names.has(name.toLowerCase()); n++) name = stem + "-" + n + ext;
      names.add(name.toLowerCase());
      if (name !== original) renamed.push(JSON.stringify(original) + " → " + name);
      entries[name] = (await this.bytes(session, id)).data;
    }
    if (renamed.length) entries["renamed_files.txt"] = Buffer.from(renamed.join("\n") + "\n");
    return zipSync(entries, { level: 0 });
  }

  async capsule(session: string, version: string) {
    const { record, data } = await this.bytes(session, version);
    const dir = join(this.root(session), "versions", record.id);
    const files: { name: string; data: Uint8Array }[] = [
      { name: "artifact/" + safeExportFilename(record.asset.path, 82), data },
      { name: "manifest.json", data: Buffer.from(JSON.stringify(record, null, 2)) },
    ];
    if (record.language) files.push({ name: "replay.ipynb", data: Buffer.from(JSON.stringify(await this.notebook(session, record.language, version), null, 2)) });
    const source = script(record);
    if (source) files.push({ name: "source/" + safeExportFilename(scriptName(record), 83), data: Buffer.from(source) });
    for (const [i, file] of (record.capturedEnvironment ?? []).entries()) {
      const bytes = await readFile(join(dir, "env-" + i));
      if (bytes.length !== file.bytes || sha(bytes) !== file.sha256) throw new Error("Environment file checksum mismatch.");
      files.push({ name: "environment/" + safeExportFilename(file.path, 82), data: bytes });
    }
    files.push({ name: "README.txt", data: Buffer.from([
      "This bundle contains the exact archived artifact and the recorded run evidence.",
      "Use the source and language-specific lockfiles in a disposable environment.",
      "Notebook outputs are cleared. Review every cell before executing.",
      "Declared input hashes do not include their bytes. Retrieve them separately.",
      "A clean replay and scientific validity were not established by export.",
    ].join("\n") + "\n") });
    return gzipSync(tar(files));
  }
  async notebook(session: string, language: Language, version?: string, group?: string) {
    if (version) return exportNotebook((await this.get(session, version)).history, language);
    if (!group || !/^g_[0-9a-f]{32}$/u.test(group)) throw new Error("Select a kernel run to export.");
    const log = await this.cells(session, 2000);
    if (log.more) throw new Error("The session exceeds the notebook export limit; export a specific artifact run instead.");
    return exportNotebook(log.cells.filter(c => c.group === group), language);
  }

  async notebookArchive(session: string) {
    const { cells, more } = await this.cells(session, 2000);
    if (more) throw new Error("The session exceeds the notebook export limit.");
    const runs = Map.groupBy(cells.filter(c => c.state !== "running"), c => c.group + ":" + c.language);
    if (!runs.size) throw new Error("No execution records to export.");
    return zipSync(Object.fromEntries([...runs.values()].map((run, i) => [
      `${run[0].language}-${i + 1}.ipynb`, Buffer.from(JSON.stringify(exportNotebook(run, run[0].language, true), null, 2)),
    ])));
  }
}

function attachment(body: Uint8Array | string, filename: string, type = "application/octet-stream", inline = false, exactName = false) {
  return new Response(typeof body === "string" ? body : Uint8Array.from(body), { headers: {
    "content-type": type, "content-disposition": (inline ? "inline" : "attachment") + '; filename="' + safeExportFilename(filename) + '"'
      + (exactName ? "; filename*=UTF-8''" + encodeURIComponent(filename.toWellFormed()).replace(/['()*]/gu, c => "%" + c.charCodeAt(0).toString(16)) : ""),
    "x-content-type-options": "nosniff", "cache-control": "private, no-store",
  } });
}

export async function researchResponse(store: ResearchStore, url: URL, session: string,
  events?: () => Promise<readonly ReviewEvent[]>): Promise<Response> {
  const version = url.searchParams.get("version");
  const view = url.searchParams.get("view");
  if (!version && view === "download-artifacts") {
    return attachment(await store.downloadArtifacts(session, url.searchParams.getAll("id")), "artifacts.zip", "application/zip");
  }
  if (!version && view === "claude-activity") return Response.json(await store.claudeActivity(session), { headers: { "cache-control": "private, no-store" } });
  if (!version && view === "claude-image") {
    const digest = url.searchParams.get("sha256");
    if (!digest || !/^[a-f0-9]{64}$/u.test(digest)) return new Response(null, {status:400});
    const data = await readFile(join(store.root(session), "images", digest + ".image"));
    if (sha(data) !== digest) throw new Error("Image checksum mismatch.");
    return attachment(data, digest + (data[0] === 0xff ? ".jpg" : ".png"));
  }
  if (!version && view === "imports") return Response.json(await store.imported(session), { headers: { "cache-control": "private, no-store" } });
  if (!version && view === "notebooks") return attachment(await store.notebookArchive(session), "notebooks.zip", "application/zip");
  if (!version && view === "notebook") {
    const language = url.searchParams.get("language") === "r" ? "r" : "python";
    const group = url.searchParams.get("group") ?? undefined;
    return attachment(JSON.stringify(await store.notebook(session, language, undefined, group), null, 2), language + ".ipynb", downloadMime.ipynb);
  }
  if (!version) return Response.json(await store.index(session), { headers: { "cache-control": "private, no-store" } });
  const run = url.searchParams.get("run");
  if (view === "review-packet") {
    if (!run) return new Response(null,{status:400});
    return attachment(await store.reviewPacket(session,version,run),run + ".tar.gz","application/gzip");
  }
  if (view === "bundle") return attachment(await store.capsule(session, version), "replay.tar.gz", "application/gzip");
  if (view === "text") {
    const {record,data} = await store.bytes(session,version);
    const ext = record.asset.path.toLowerCase().split(".").at(-1) ?? "";
    if (data.byteLength > 256 * 1024 || !["csv","tsv","json","md","txt","tex","typ","py","r","jl"].includes(ext)) {
      return new Response(null,{status:415});
    }
    const text = new TextDecoder("utf-8",{fatal:true}).decode(data);
    return attachment(text,record.asset.path,"text/plain; charset=utf-8",true);
  }
  if (view === "file" || view === "image") {
    const { data, record } = await store.bytes(session, version);
    const ext = record.asset.path.toLowerCase().split(".").at(-1) ?? "";
    const type = (view === "image" ? mime : downloadMime)[ext];
    if (view === "image" && !type) return new Response(null, { status: 415 });
    return attachment(data, record.displayName ?? record.asset.path, type, view === "image", !!record.displayName);
  }
  if (view === "notebook") {
    const record = await store.get(session, version);
    if (!record.language) return new Response(null, { status: 404 });
    return attachment(JSON.stringify(await store.notebook(session, record.language, version), null, 2), record.language + ".ipynb", downloadMime.ipynb);
  }
  const record = await store.get(session, version);
  if (view === "summary") return Response.json(asVersion(record), { headers: { "cache-control": "private, no-store" } });
  if (view === "messages") {
    const result = record.origin ? {messages:record.messages ?? [],pending:false}
      : producingMessages(await events?.() ?? [],record);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  }
  if (view === "script") {
    const source = script(record);
    const name = scriptName(record);
    const type = downloadMime[name.split(".").at(-1)?.toLowerCase() ?? ""] ?? "text/plain";
    return source ? attachment(source, name, type) : new Response(null, { status: 404 });
  }
  if (view === "claims") return Response.json(await store.claimReviews(session,version), { headers: { "cache-control": "private, no-store" } });
  if (view === "metadata") return attachment(JSON.stringify(record, null, 2), "metadata.json", downloadMime.json);
  const [review, claims, runs] = await Promise.all([
    store.review(session,version), store.claimReviews(session,version), store.loadReviewerRuns(session,version),
  ]);
  return Response.json({ ...record, review, claims, findings:runs.flatMap(run => run.findings ?? []) },
    { headers: { "cache-control": "private, no-store" } });
}
