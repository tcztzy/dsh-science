import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { z } from "zod";
import { matchArtifactQuote, uuidPattern } from "./artifact-reference.js";

const hex = /^[0-9a-f]{64}$/u;
export const maxClaudeManifestBytes = 12 * 1024 * 1024;
const message = z.object({ role: z.enum(["user","assistant"]), text: z.string(), index: z.number().int().nonnegative() });
const entry = z.object({
  versionId: z.uuid(), seriesId: z.uuid(),
  versionNumber: z.number().int().positive(), name: z.string().min(1).max(225),
  file: z.string().min(1).max(1024), sha256: z.string().regex(hex),
  bytes: z.number().int().positive().max(16 * 1024 * 1024),
  createdAt: z.iso.datetime().optional(), language: z.string().max(50).optional(),
  reconstructedCode: z.string().max(128 * 1024).optional(),
});
export const claudeBundle = z.object({ format: z.literal("claude-science-local-v1"),
  session: z.uuid(), versions: z.array(entry).max(60),
  messages: z.array(message).max(200),
}).superRefine((value, ctx) => {
  const ids = new Set<string>(), numbers = new Set<string>();
  for (const v of value.versions) {
    const n = v.seriesId + ":" + v.versionNumber;
    if (ids.has(v.versionId) || numbers.has(n)) ctx.addIssue({ code: "custom", message: "Duplicate Claude artifact version." });
    ids.add(v.versionId); numbers.add(n);
  }
});
export type ClaudeBundle = z.infer<typeof claudeBundle>;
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
  id: z.string(), title: z.string().nullable(), createdAt: z.number(), updatedAt: z.number(), model: z.string().nullable(),
});
export type ClaudeSession = z.infer<typeof source>;
const eligible = "f.id = f.root_frame_id AND f.conversation_type = 'agent' AND COALESCE(f.is_hidden,0) = 0 AND EXISTS (SELECT 1 FROM frame_messages m WHERE m.frame_id = f.id)";
export function listClaudeSessions(root: string) {
  using db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
  return db.prepare(`SELECT f.id, f.name AS title, f.created_at AS createdAt, f.updated_at AS updatedAt, f.model
    FROM frames f WHERE ${eligible} ORDER BY updatedAt DESC LIMIT 1000`).all()
    .filter(row => typeof row.id === "string" && uuidPattern.test(row.id))
    .map(row => source.parse(row));
}

export function readClaudeSession(root: string, session: string) {
  using db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
  const rows = db.prepare(`
    SELECT a.id AS seriesId, a.filename AS name, v.id AS versionId, v.version_number AS versionNumber,
      v.size_bytes AS bytes, v.checksum AS sha256, v.storage_path AS file, v.created_at AS timestamp,
      v.language, v.extracted_code AS reconstructedCode
    FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id
    WHERE a.root_frame_id = ? AND a.is_ephemeral = 0
    ORDER BY a.created_at, v.version_number LIMIT 61
  `).all(session);
  if (!db.prepare(`SELECT 1 FROM frames f WHERE f.id = ? AND ${eligible}`).get(session)) throw new Error("Claude Science conversation not found.");
  if (rows.length > 60) throw new Error("This session exceeds the 60 version export limit.");
  const sourceMessages = db.prepare(`
    SELECT idx, CASE WHEN length(msg_json) <= 1048576 THEN msg_json END AS json FROM frame_messages
    WHERE frame_id = ? ORDER BY idx LIMIT 1001
  `).iterate(session);
  const messages = [];
  let count = 0, textBytes = 0;
  for (const { idx, json } of sourceMessages) {
    if (++count > 1000) throw new Error("This session exceeds the message export limit.");
    if (typeof json !== "string") throw new Error("This session exceeds the 1,048,576-character source message limit.");
    const row = JSON.parse(json);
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
      // Do not copy system context, skill hints, credentials or model thinking.
      // Keep only validated reference-and-pin blocks from attachment notices.
      let from = 0;
      for (let match; (match = matchArtifactQuote(block.text, from)); from = match.end) {
        lines.push(block.text.slice(match.start, match.end));
      }
    }
    const text = lines.join("\n\n");
    if (!text.trim()) continue;
    textBytes += Buffer.byteLength(text);
    if (textBytes > maxClaudeManifestBytes) throw new Error("This session exceeds the 12 MiB manifest limit.");
    messages.push({ role: row.role, index: idx, text });
    if (messages.length > 200) throw new Error("This session exceeds the portable transcript limit.");
  }
  const versions = rows.map(({ timestamp, reconstructedCode, language, ...version }) => ({
    ...version, createdAt: new Date(z.number().parse(timestamp)).toISOString(),
    ...(language ? { language } : {}),
    ...(reconstructedCode ? { reconstructedCode: z.string().parse(reconstructedCode).slice(0,128*1024) } : {}),
  }));
  const bundle = claudeBundle.parse({ format: "claude-science-local-v1", session, versions, messages });
  // The 12 MiB limit includes escaped text, code and metadata in the portable representation.
  const portable = bundle.versions.map(v => ({ ...v, file: "artifacts/" + v.versionId }));
  const manifest = JSON.stringify({ ...bundle, versions: portable }, null, 2) + "\n";
  if (Buffer.byteLength(manifest) > maxClaudeManifestBytes) throw new Error("This session exceeds the 12 MiB manifest limit.");
  return { bundle, manifest };
}
