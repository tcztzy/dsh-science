import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { matchArtifactQuote } from "./artifact-reference.js";

const hex = /^[0-9a-f]{64}$/u;
export const maxClaudeManifestBytes = 12 * 1024 * 1024;
const message = z.object({ uuid: z.uuid().optional(), role: z.enum(["user","assistant"]), text: z.string(), index: z.number().int().nonnegative() });
const entry = z.object({
  versionId: z.uuid(), seriesId: z.uuid(),
  versionNumber: z.number().int().positive(), name: z.string().min(1).max(255),
  file: z.string().min(1).max(1024), sha256: z.string().regex(hex),
  bytes: z.number().int().nonnegative(),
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
  return messages.filter(m => {
    if (m.text.includes(plain)) return true;
    let from = 0;
    for (let match; (match = matchArtifactQuote(m.text, from)); from = match.end) {
      // Overlay and original are different versions. Never fall back to the other.
      if (match.data.versionId === version || match.data.overlay?.versionId === version) return true;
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
  return rows;
}

const rawMessage = z.looseObject({frame_id:z.uuid(), idx:z.number().int().nonnegative(), msg_json:z.string()});

function visibleMessages(rows: Iterable<z.infer<typeof rawMessage>>, session: string) {
  const messages = [];
  for (const {frame_id, idx, msg_json, msg_uuid} of rows) {
    if (frame_id !== session) continue;
    const row = JSON.parse(msg_json);
    if (!["user","assistant"].includes(row.role)) continue;
    const blocks = typeof row.content === "string" ? [{ type: "text", text: row.content }] : row.content;
    if (!Array.isArray(blocks)) continue;
    const lines = [];
    for (const block of blocks) {
      if (block?.type !== "text" || typeof block.text !== "string") continue;
      if (!row._harness_notice && !block.text.startsWith("[System]")) {
        lines.push(block.text);
        continue;
      }
      // Only pins from internal notices belong on the chat surface.
      let from = 0;
      for (let match; (match = matchArtifactQuote(block.text, from)); from = match.end) {
        lines.push(block.text.slice(match.start, match.end));
      }
    }
    const text = lines.join("\n\n");
    const uuid = msg_uuid ?? row._uuid;
    if (text.trim()) messages.push({ role: row.role, index: idx, text, ...(uuid ? {uuid} : {}) });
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
  const messages = visibleMessages(frame_messages, session);
  const bundle = (local ? localBundle : claudeBundle).parse({ format: "claude-science-local-v1", session, versions, messages });
  const archive = { ...(local && archiveRows(db, session)), frame_messages };
  if (local) return { bundle, archive, manifest: "" };
  const portable = bundle.versions.map(v => ({ ...v, file: "artifacts/" + v.versionId }));
  const manifest = JSON.stringify({ ...bundle, versions: portable }, null, 2) + "\n";
  if (Buffer.byteLength(manifest) > maxClaudeManifestBytes) throw new Error("This session exceeds the 12 MiB manifest limit.");
  return { bundle, manifest, archive };
}
