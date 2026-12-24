import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { artifactQuotes } from "./artifact-reference.js";

export const importMarker = "plugin:science/import";
export const maxClaudeManifestBytes = 12 * 1024 * 1024;
const message = z.object({ uuid: z.uuid().optional(), role: z.enum(["user","assistant"]), text: z.string(), index: z.int().nonnegative() });
const entry = z.object({
  versionId: z.uuid(), seriesId: z.uuid(),
  versionNumber: z.int().positive(), name: z.string().min(1).max(255),
  file: z.string().min(1).max(1024), sha256: z.string().regex(/^[0-9a-f]{64}$/u),
  bytes: z.int().nonnegative(),
  createdAt: z.iso.datetime().optional(), language: z.string().max(50).optional(),
  reconstructedCode: z.string().optional(),
});
const localBundle = z.object({ format: z.literal("claude-science-local-v1"),
  session: z.uuid(), versions: z.array(entry),
  messages: z.array(message),
}).superRefine((value, ctx) => {
  const ids = new Set<string>(), numbers = new Set<string>();
  for (const v of value.versions) {
    const n = v.seriesId + ":" + v.versionNumber;
    if (ids.has(v.versionId) || numbers.has(n)) ctx.addIssue({ code: "custom", message: "Duplicate Claude artifact version." });
    ids.add(v.versionId); numbers.add(n);
  }
});
export const claudeBundle = localBundle.refine(bundle => bundle.versions.length <= 60 && bundle.messages.length <= 200
  && bundle.versions.every(v => v.bytes <= 16 * 1024 * 1024 && (v.reconstructedCode?.length ?? 0) <= 128 * 1024),
  "This session exceeds the portable export limits.");
export type ClaudeBundle = z.infer<typeof localBundle>;
export type ClaudeMessage = z.infer<typeof message>;
export type ClaudeOrigin = { provider: "claude-science"; seriesId: string; versionNumber: number; session: string };

export function versionMessages(messages: readonly ClaudeMessage[], version: string) {
  const plain = `{{artifact:${version}}}`;
  return messages.filter(({ text }) => {
    if (text.includes(plain)) return true;
    for (const { data } of artifactQuotes(text)) {
      if (data.versionId === version || data.overlay?.versionId === version) return true;
    }
    return false;
  });
}

const source = z.object({
  id: z.uuid(), title: z.string().nullable(), createdAt: z.number(), updatedAt: z.number(), model: z.string().nullable(),
  kind: z.string(), hidden: z.number().transform(Boolean),
});
export type ClaudeSession = z.infer<typeof source>;
const eligible = `f.id = f.root_frame_id AND (
  EXISTS (SELECT 1 FROM frames child JOIN frame_messages m ON child.id = m.frame_id WHERE child.root_frame_id = f.id)
  OR EXISTS (SELECT 1 FROM artifacts a WHERE a.root_frame_id = f.id))`;
export function listClaudeSessions(root: string, includeHidden = false) {
  using db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
  return db.prepare(`SELECT f.id, f.name AS title, f.created_at AS createdAt, f.updated_at AS updatedAt, f.model,
    f.conversation_type AS kind, COALESCE(f.is_hidden,0) AS hidden
    FROM frames f WHERE ${eligible} AND (? OR NOT hidden) ORDER BY updatedAt DESC`).all(Number(includeHidden))
    .map(row => source.parse(row));
}

const frames = "SELECT id FROM frames WHERE root_frame_id = ?";
const artifacts = "SELECT id FROM artifacts WHERE root_frame_id = ?";
const versions = `SELECT id FROM artifact_versions WHERE artifact_id IN (${artifacts})`;

// Only records owned by this conversation. Never copy account, credential or global configuration tables.
function archiveRows(db: DatabaseSync, session: string) {
  const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(row => row.name));
  const rows: Record<string, unknown[]> = {};
  function collect(table: string, where: string) {
    if (tables.has(table)) rows[table] = db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(session);
  }
  for (const table of ["frames","artifacts","artifact_folders","transcript_annotations","session_claims","verification_checks",
    "frame_read_cursors","session_seen_marks","session_use_cases","notifications","compute_usage"]) {
    collect(table, "root_frame_id = ?");
  }
  for (const table of ["frame_blobs","compaction_archives","frame_branch_archives","events","queued_user_messages",
    "execution_log","cell_source_log","frame_system_prompts"]) collect(table, `frame_id IN (${frames})`);
  collect("notes", `target_frame_id IN (${frames})`);
  collect("artifact_versions", `artifact_id IN (${artifacts})`);
  collect("artifact_dependencies", `artifact_version_id IN (${versions})`);
  collect("content_snapshots", `hash IN (SELECT s.value FROM artifact_versions v,
    json_each(json_array(v.lineage_snapshot_hash,v.env_snapshot_hash)) AS s WHERE v.artifact_id IN (${artifacts}))`);
  return { ...rows, frames: z.array(frame).parse(rows.frames) };
}

export const frame = z.looseObject({
  id: z.uuid(), parent_frame_id: z.uuid().nullish(), name: z.string().nullable(),
  model: z.string().nullable(), created_at: z.int().nonnegative(), delegate_name: z.string().nullish(),
});
export type ClaudeFrame = z.infer<typeof frame>;
export const rawMessage = z.looseObject({frame_id:z.uuid(), idx:z.int().nonnegative(), msg_json:z.string()});
const messageId = z.uuid().nullish();
const textBlock = z.object({ type:z.literal("text"), text:z.string() });
const imageBlock = z.object({ type:z.literal("image"), source:z.unknown() });
const resultPart = z.discriminatedUnion("type", [textBlock, imageBlock]);
export type ClaudePart = z.infer<typeof resultPart>;
const resultContent = z.union([z.string(), z.array(z.looseObject({type:z.string()}))]).transform(value =>
  typeof value === "string" ? [{ type:"text" as const, text:value }] : value.flatMap(item =>
    item._harness_notice ? [] : resultPart.safeParse(item).data ?? []));
const blockSchema = z.discriminatedUnion("type", [
  textBlock, imageBlock,
  z.object({ type:z.literal("tool_use"), id:z.string().min(1), name:z.string().min(1), input:z.record(z.string(),z.unknown()) }),
  z.object({ type:z.literal("tool_result"), tool_use_id:z.string().min(1), is_error:z.boolean().optional(),
    content:resultContent.optional() }),
]);

export function parseClaudeMessage(json: string) {
  const row = JSON.parse(json);
  const role: unknown = row.role;
  const blocks = typeof row.content === "string" ? [{ type: "text", text: row.content }] : row.content;
  if ((role === "user" || role === "assistant") && Array.isArray(blocks)) {
    const notice = row._harness_notice || row._harness_prompt || row._rolling_summary || row._task_boundary;
    return { role, blocks, notice, uuid:row._uuid, time:row._ts } as const;
  }
}

export function claudeMessages(rows: z.infer<typeof rawMessage>[]) {
  const messages = [];
  for (const {frame_id, idx, msg_json, msg_uuid} of rows) {
    const row = parseClaudeMessage(msg_json);
    if (!row) continue;
    const blocks: z.infer<typeof blockSchema>[] = [];
    for (const raw of row.blocks) {
      const block = blockSchema.safeParse(raw).data;
      if (!block) continue;
      const notice = row.notice || raw._harness_notice;
      if (notice || (block.type === "text" && block.text.startsWith("[System]"))) {
        // Only validated figure annotations survive an internal notice.
        if (block.type !== "text") continue;
        for (const { start, end } of artifactQuotes(block.text)) blocks.push({ type:"text", text:block.text.slice(start, end) });
      } else blocks.push(block);
    }
    if (blocks.length) messages.push({ frame_id, role:row.role, index:idx, blocks, uuid:messageId.parse(msg_uuid ?? row.uuid),
      time: Number.isSafeInteger(row.time) && row.time >= 0 ? row.time as number : undefined });
  }
  return messages;
}
export type ClaudeRow = ReturnType<typeof claudeMessages>[number];

export function visibleMessages(rows: ClaudeRow[]) {
  const messages = [];
  for (const {role, index, blocks, uuid} of rows) {
    const text = blocks.filter(b => b.type === "text").map(b => b.text).join("\n\n");
    if (text.trim()) messages.push({ role, index, text, ...(uuid ? {uuid} : {}) });
  }
  return messages;
}

export function readClaudeSession(root: string, session: string, local = false) {
  using db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
  db.exec("BEGIN");
  if (!db.prepare(`SELECT 1 FROM frames f WHERE f.id = ? AND ${eligible}`).get(session)) throw new Error("Claude Science conversation not found.");
  const rows = db.prepare(`
    SELECT a.id AS seriesId, a.filename AS name, v.id AS versionId, v.version_number AS versionNumber,
      v.size_bytes AS bytes, v.checksum AS sha256, v.storage_path AS file, v.created_at AS timestamp,
      v.language, v.extracted_code AS reconstructedCode
    FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id
    WHERE a.root_frame_id = ? AND (? OR a.is_ephemeral = 0)
    ORDER BY a.created_at, v.version_number LIMIT ?
  `).all(session, Number(local), local ? -1 : 61);
  const versions = rows.map(({ timestamp, reconstructedCode, language, ...version }) => ({
    ...version, createdAt: new Date(z.number().parse(timestamp)).toISOString(),
    ...(language ? { language } : {}),
    ...(reconstructedCode ? { reconstructedCode } : {}),
  }));
  const records = local
    ? db.prepare(`SELECT * FROM frame_messages WHERE frame_id IN (${frames}) ORDER BY frame_id, idx`).all(session)
    : db.prepare(`SELECT frame_id, idx, CASE WHEN length(msg_json) <= 1048576 THEN msg_json END AS msg_json
        FROM frame_messages WHERE frame_id = ? ORDER BY idx LIMIT 1001`).all(session);
  if (!local && (records.length > 1000 || records.some(r => r.msg_json === null))) throw new Error("This session exceeds the source message export limit.");
  const frame_messages = records.map(record => rawMessage.parse(record));
  const history = Map.groupBy(claudeMessages(frame_messages), row => row.frame_id);
  const messages = visibleMessages(history.get(session) ?? []);
  const bundle = (local ? localBundle : claudeBundle).parse({ format: "claude-science-local-v1", session, versions, messages });
  const archive = { ...(local ? archiveRows(db, session) : { frames: [] }), frame_messages };
  if (local) return { bundle, archive, history, manifest: "" };
  const portable = bundle.versions.map(v => ({ ...v, file: "artifacts/" + v.versionId }));
  const manifest = JSON.stringify({ ...bundle, versions: portable }, null, 2) + "\n";
  if (Buffer.byteLength(manifest) > maxClaudeManifestBytes) throw new Error("This session exceeds the 12 MiB manifest limit.");
  return { bundle, manifest, archive, history };
}
