import { artifactSeries, artifactNumber, latestArtifacts } from "./artifact-reference.js";
import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { zipSync } from "fflate";
import { gzipSync } from "node:zlib";
import { checksum as sha, tar } from "./capsule.js";
import type { ReviewRun } from "./reviewer.js";
import { reviewerSettings } from "./reviewer-settings.js";
import { claimSchema, reviewClaim, type Claim, type ClaimResult } from "./claim-review.js";
import { claudeBundle, claudeUuid, localClaudeId, versionMessages, type ClaudeMessage, type ClaudeOrigin } from "./claude-import.js";
import { homedir } from "node:os";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

const sessionToken = /^[A-Za-z0-9_-]{1,160}$/u;
const versionToken = /^dshv_[0-9a-f]{32}$/u;
const cellToken = /^c_[0-9a-f]{32}$/u;
const maxAsset = 16 * 1024 * 1024;
const maxCode = 1024 * 1024;
const maxInputs = 16;
const allowed = new Set(["png", "jpg", "jpeg", "webp", "svg", "pdf", "csv", "tsv", "json", "md", "txt",
  "ipynb", "html", "tex", "typ", "pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz", "fasta", "fa", "faa",
  "aln", "clustal", "bed", "bedgraph", "gff", "gff3", "gtf", "vcf", "nwk", "newick", "r", "py", "jl"]);
const mime: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
export type Language = "python" | "r";
export type Source = { path: string; sha256: string; bytes: number };
export type RecordCell = { id: string; group: string; language: Language; label: string; code: string;
  cwd: string; time: string; state: "running" | "success" | "error"; output?: string; error?: string;
  versions: string[]; environment: Source[] };
export type ReviewFinding = { level: "pass" | "warning"; message: string };
export type ClaimReview = { id: string; created: string; state: "queued" | "complete";
  claims: Claim[]; results?: ClaimResult[] };
type Series = { id: string; number: number; parent?: string };
export type Version = { id: string; series?: Series; title: string; displayName?: string; starred?: boolean; hidden?: boolean; asset: Source; source?: Source; inputs: Source[];
  cell?: string; language?: Language; environment: Source[]; capturedEnvironment?: Source[]; truncatedHistory?: boolean; origin?: ClaudeOrigin; time: string };
type VersionRecord = Version & { code?: string; history: RecordCell[]; messages?: ClaudeMessage[] };
export type ResearchIndex = { cells: RecordCell[]; versions: Version[]; moreCells: boolean };

function key(prefix: string) { return prefix + randomUUID().replaceAll("-", ""); }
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
    return { descriptor: { path: relative(base, candidate).split(sep).join("/"), bytes: position, sha256: sha(data) }, data };
  } finally { await f.close(); }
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
  const { code, history, messages, ...value } = record;
  return value;
}

export function safeExportFilename(path: string, maxLength = 120) {
  const name = basename(path).replace(/[^A-Za-z0-9._-]/gu, "_").slice(0, maxLength);
  return name && name !== "." && name !== ".." ? name : "artifact";
}

export class ResearchStore {
  private activeReviews = new Set<string>();
  private saves = new Map<string, Promise<unknown>>();
  constructor(private readonly home = join(process.env.DSH_HOME || join(homedir(), ".dsh"), "dsh-science-v2")) {}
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
    const sorted = files.filter(x => /^\d{13}-c_[0-9a-f]{32}\.json$/u.test(x)).sort();
    return { cells: await Promise.all(sorted.slice(-limit).map(file => this.json<RecordCell>(join(dir, file)))),
      more: sorted.length > limit };
  }
  private cellFile(session: string, cell: RecordCell) {
    const time = Date.parse(cell.time);
    if (!cellToken.test(cell.id) || !Number.isFinite(time)) throw new Error("Invalid cell record.");
    return join(this.root(session), "cells", time.toString().padStart(13, "0") + "-" + cell.id + ".json");
  }
  async start(session: string, cell: Omit<RecordCell, "id" | "time" | "state" | "versions">) {
    const record: RecordCell = { ...cell, id: key("c_"), time: new Date().toISOString(), state: "running", versions: [] };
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
    const versions = await Promise.all(ids.filter(id => versionToken.test(id)).map(async id => {
      const summary = await this.json<Version>(join(dir,id,"summary.json")).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
      return summary ? this.named(session, summary) : asVersion(await this.get(session, id));
    }));
    return versions.sort((a,b) => b.time.localeCompare(a.time));
  }
  async index(session: string): Promise<ResearchIndex> {
    const [log, versions] = await Promise.all([this.cells(session), this.versions(session)]);
    return { cells: log.cells, versions, moreCells: log.more };
  }
  async get(session: string, id: string) {
    const external = claudeUuid.test(id) ? id : undefined;
    const local = external ? localClaudeId(external) : id;
    if (!versionToken.test(local)) throw new Error("Invalid artifact version.");
    const found = await this.json<VersionRecord>(join(this.root(session), "versions", local, "metadata.json"));
    if (external && found.origin?.versionId !== external) throw new Error("Imported version ID mismatch.");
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
    history?: RecordCell[]; truncatedHistory?: boolean; cell?: RecordCell;
    origin?: ClaudeOrigin; messages?: ClaudeMessage[]; time?: string; series?: Series;
  }) {
    const extension = options.path.toLowerCase().split(".").at(-1) ?? "";
    if (!allowed.has(extension) || !options.bytes.length || options.bytes.length > maxAsset) {
      throw new Error("Unsupported or empty artifact, or larger than 16 MiB.");
    }
    const record: VersionRecord = {
      id: options.origin ? localClaudeId(options.origin.versionId) : key("dshv_"), title: options.title.replace(/[\r\n\x00-\x1f]/gu, " ").trim().slice(0, 160) || basename(options.path),
      time: options.time ?? new Date().toISOString(), asset: { path: options.path, bytes: options.bytes.length, sha256: sha(options.bytes) },
      inputs: options.inputs ?? [], environment: options.environment ?? [], history: options.history ?? [],
    };
    if (options.series) record.series = options.series;
    if (options.origin) { record.origin = options.origin; record.messages = options.messages ?? []; }
    if (options.cell) { record.cell = options.cell.id; record.language = options.cell.language; }
    if (options.truncatedHistory) record.truncatedHistory = true;
    if (options.captured?.length) record.capturedEnvironment = options.captured.map(f => f.descriptor);
    if (options.code !== undefined) record.code = options.code;
    if (options.source) record.source = options.source;
    const versions = join(this.root(session), "versions");
    const temp = join(versions, "." + record.id);
    await mkdir(versions, { recursive: true, mode: 0o700 });
    const existing = await this.get(session, record.id).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    });
    if (existing) {
      if (existing.origin?.versionId !== record.origin?.versionId || existing.asset.sha256 !== record.asset.sha256) {
        throw new Error("That version ID already points to different bytes.");
      }
      return asVersion(existing);
    }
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
  fileVersion(session: string, root: string, args: { path: string; title?: string; source?: string; inputs?: string[]; version_of?: string }) {
    const save = (this.saves.get(session) ?? Promise.resolve()).then(async () => {
      if (args.inputs && (!Array.isArray(args.inputs) || args.inputs.length > maxInputs)) throw new Error("Provide at most 16 workspace inputs.");
      const asset = await workspaceFile(root, args.path);
      const src = args.source ? await workspaceFile(root, args.source, maxCode) : undefined;
      const inputs = [];
      for (const path of new Set(args.inputs ?? [])) inputs.push((await workspaceFile(root, path)).descriptor);
      const filename = basename(asset.descriptor.path);
      const versions = await this.versions(session);
      const parent = args.version_of
        ? versions.find(v => v.id === args.version_of || v.origin?.versionId === args.version_of)
          ?? versions.filter(v => v.series?.id === args.version_of || v.origin?.seriesId === args.version_of)
            .sort((a,b) => artifactNumber(b) - artifactNumber(a))[0]
        : versions.filter(v => !v.origin && !v.cell && basename(v.asset.path) === filename)
          .sort((a,b) => artifactNumber(b) - artifactNumber(a))[0];
      if (args.version_of && !parent) throw new Error("Artifact or version not found in this session.");
      const id = parent ? artifactSeries(parent) : key("dsha_");
      const number = 1 + Math.max(parent ? 1 : 0, ...versions.filter(v => artifactSeries(v) === id).map(artifactNumber));
      const series = { id, number, parent: parent?.origin?.versionId ?? parent?.id };
      const version = await this.writeVersion(session, { title: args.title ?? filename, path: asset.descriptor.path,
        bytes: asset.data, code: src?.data.toString("utf8"), source: src?.descriptor, inputs, series });
      return { ...version, series };
    });
    const settled = save.catch(() => undefined);
    this.saves.set(session, settled);
    void settled.then(() => { if (this.saves.get(session) === settled) this.saves.delete(session); });
    return save;
  }
  async importClaude(session: string, root: string, manifestPath: string) {
    const manifest = await workspaceFile(root, manifestPath, 12 * 1024 * 1024);
    const bundle = claudeBundle.parse(JSON.parse(manifest.data.toString("utf8")));
    const folder = manifest.descriptor.path.split("/").slice(0, -1).join("/");
    // First validate every entry. Missing old versions remain missing; there is
    // no filename/latest fallback and nothing is archived with a bad checksum.
    let total = 0;
    const verified = [];
    for (const entry of bundle.versions) {
      if (entry.file.split("/").some(part => !part || part === "." || part === "..") ||
          entry.name !== basename(entry.name) || !allowed.has(entry.name.toLowerCase().split(".").at(-1) ?? "")) {
        throw new Error("Unsafe or unsupported Claude artifact path.");
      }
      total += entry.bytes;
      if (total > 96 * 1024 * 1024) throw new Error("Import bundles are limited to 96 MiB of artifacts.");
      const asset = await workspaceFile(root, folder ? folder + "/" + entry.file : entry.file, entry.bytes);
      if (asset.descriptor.bytes !== entry.bytes || asset.descriptor.sha256 !== entry.sha256) {
        throw new Error("Artifact checksum mismatch for Claude version " + entry.versionId);
      }
      const prior = await this.get(session, entry.versionId).catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      });
      if (prior && prior.asset.sha256 !== entry.sha256) throw new Error("A Claude version already has different bytes.");
      verified.push({ entry, bytes: asset.data });
    }
    const ids = [];
    for (const { entry, bytes } of verified) {
      const origin: ClaudeOrigin = { provider: "claude-science", session: bundle.session, versionId: entry.versionId,
        seriesId: entry.seriesId, versionNumber: entry.versionNumber };
      const version = await this.writeVersion(session, { title: entry.name, path: entry.name, code: entry.reconstructedCode,
        bytes, time: entry.createdAt, origin, messages: versionMessages(bundle.messages, entry.versionId) });
      ids.push(version.id);
      this.scheduleReview(session, version.id);
    }
    const transcript = join(this.root(session), "imports");
    await mkdir(transcript, { recursive: true, mode: 0o700 });
    await this.put(join(transcript, bundle.session + ".json"), bundle.messages);
    return { ids, messageCount: bundle.messages.length };
  }
  async imported(session: string) {
    const dir = join(this.root(session), "imports");
    const ids = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    return Promise.all(ids.filter(x => x.endsWith(".json") && claudeUuid.test(x.slice(0, -5)))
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
    add(!!record.cell, "Original executed cell and recorded kernel history are attached.", record.source
      ? "Script captured, but no runtime evidence proves it produced this file." : "No executed cell or source script was recorded.");
    if (record.source) add(record.code !== undefined && sha(Buffer.from(record.code)) === record.source.sha256,
      "Captured source text matches the source SHA-256.", "Captured text does not reconstruct the source bytes.");
    add(record.environment.length > 0, "Environment lock paths and SHA-256 fingerprints recorded.", "No runtime environment lock was captured for this version.");
    if (record.environment.length) {
      add(record.capturedEnvironment?.length === record.environment.length,
        "Environment manifest and lock file bytes are included in the replay bundle.",
        "One or more environment files could not be archived with the captured SHA-256.");
    }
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
    const record: ClaimReview = { id: key("check_"), created: new Date().toISOString(), state:"queued", claims };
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
    const runs = await Promise.all(files.filter(f => /^check_[0-9a-f]{32}\.json$/u.test(f))
      .map(file => this.json<ClaimReview>(join(dir,file))));
    runs.sort((a,b) => b.created.localeCompare(a.created));
    for (const run of runs) this.resumeClaimReview(session,report.id,dir,run);
    return runs.slice(0, 20);
  }

  async loadReviewerRuns(session: string): Promise<ReviewRun[]> {
    const dir = join(this.root(session),"reviewer");
    const files = await readdir(dir).catch(error => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    });
    const runs = await Promise.all(files.filter(f => /^review_[0-9a-f]{32}\.json$/u.test(f))
      .map(file => this.json<ReviewRun>(join(dir,file))));
    return runs.sort((a,b) => b.time.localeCompare(a.time)).slice(0,20);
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
    if (!/^check_[0-9a-f]{32}$/u.test(run)) throw new Error("Invalid review ID.");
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

  async downloadArtifacts(session: string, ids: readonly string[]) {
    const selected = [...new Set(ids)];
    if (!selected.length || selected.length > 50) throw new Error("Select 1–50 artifacts.");
    const latest = new Map(latestArtifacts(await this.versions(session)).map(v => [v.id, v]));
    const entries: Record<string, Uint8Array> = Object.create(null);
    const names = new Set<string>(["renamed_files.txt"]);
    const renamed: string[] = [];
    let total = 0;
    for (const id of selected) {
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
    if (record.source && record.code) files.push({ name: "source/" + safeExportFilename(record.source.path, 83), data: Buffer.from(record.code) });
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

export async function researchResponse(store: ResearchStore, url: URL, session: string): Promise<Response> {
  const version = url.searchParams.get("version");
  const view = url.searchParams.get("view");
  if (!version && view === "download-artifacts") {
    return attachment(await store.downloadArtifacts(session, url.searchParams.getAll("id")), "artifacts.zip", "application/zip");
  }
  if (!version && view === "imports") return Response.json(await store.imported(session), { headers: { "cache-control": "private, no-store" } });
  if (!version && view === "notebooks") return attachment(await store.notebookArchive(session), "notebooks.zip", "application/zip");
  if (!version && view === "notebook") {
    const language = url.searchParams.get("language") === "r" ? "r" : "python";
    const group = url.searchParams.get("group") ?? undefined;
    return attachment(JSON.stringify(await store.notebook(session, language, undefined, group), null, 2), language + ".ipynb");
  }
  if (!version) return Response.json(await store.index(session), { headers: { "cache-control": "private, no-store" } });
  const run = url.searchParams.get("run");
  if (view === "review-packet") {
    if (!run) return new Response(null,{status:400});
    return attachment(await store.reviewPacket(session,version,run),run + ".tar.gz","application/gzip");
  }
  if (view === "bundle") return attachment(await store.capsule(session, version), version + ".tar.gz", "application/gzip");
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
    const type = mime[record.asset.path.toLowerCase().split(".").at(-1) ?? ""];
    if (view === "image" && !type) return new Response(null, { status: 415 });
    return attachment(data, record.displayName ?? record.asset.path, view === "image" ? type : undefined, view === "image", !!record.displayName);
  }
  if (view === "notebook") {
    const record = await store.get(session, version);
    if (!record.language) return new Response(null, { status: 404 });
    return attachment(JSON.stringify(await store.notebook(session, record.language, version), null, 2), record.language + ".ipynb");
  }
  const record = await store.get(session, version);
  if (view === "claims") return Response.json(await store.claimReviews(session,version), { headers: { "cache-control": "private, no-store" } });
  if (view === "metadata") return attachment(JSON.stringify(record, null, 2), version + ".json");
  const [review, claims] = await Promise.all([store.review(session,version),store.claimReviews(session,version)]);
  return Response.json({ ...record, review, claims }, { headers: { "cache-control": "private, no-store" } });
}
