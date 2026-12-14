#!/usr/bin/env node
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { matchArtifactQuote } from "../lib/artifact-reference.js";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const eligible = "f.id = f.root_frame_id AND f.conversation_type = 'agent' AND COALESCE(f.is_hidden,0) = 0 AND EXISTS (SELECT 1 FROM frame_messages m WHERE m.frame_id = f.id)";
export function listClaudeSessions(root) {
  const db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
  try {
    return db.prepare(`SELECT f.id, f.name AS title, f.created_at AS createdAt, f.updated_at AS updatedAt, f.model
      FROM frames f WHERE ${eligible} ORDER BY updatedAt DESC LIMIT 1000`).all()
      .filter(row => uuid.test(row.id));
  } finally { db.close(); }
}
export function exportClaudeSession(values) {
if (!uuid.test(values.session)) throw new Error("Specify the exact Claude Science session UUID.");
const root = realpathSync(values["data-dir"]);
const output = resolve(values.output);
const db = new DatabaseSync(join(root, "operon-cli.db"), { readOnly: true });
let scratch;
try {
  const rows = db.prepare(`
    SELECT a.id AS seriesId, a.filename AS name, v.id AS versionId, v.version_number AS versionNumber,
      v.size_bytes AS bytes, v.checksum AS sha256, v.storage_path AS stored, v.created_at AS timestamp,
      v.language, v.extracted_code AS reconstructedCode
    FROM artifacts a JOIN artifact_versions v ON v.artifact_id = a.id
    WHERE a.root_frame_id = ? AND a.is_ephemeral = 0
    ORDER BY a.created_at, v.version_number LIMIT 61
  `).all(values.session);
  if (!db.prepare(`SELECT 1 FROM frames f WHERE f.id = ? AND ${eligible}`).get(values.session)) throw new Error("Claude Science conversation not found.");
  if (rows.length > 60) throw new Error("This session exceeds the 60 version export limit.");
  const sourceMessages = db.prepare(`
    SELECT idx, msg_json AS json FROM frame_messages
    WHERE frame_id = ? AND length(msg_json) <= 1048576 ORDER BY idx LIMIT 1001
  `).all(values.session);
  if (sourceMessages.length > 1000) throw new Error("This session exceeds the message export limit.");
  const messages = [];
  for (const { idx, json } of sourceMessages) {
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
    const text = lines.join("\n\n").trim();
    if (text) messages.push({ role: row.role, index: idx, text: text.slice(0, 32768) });
  }
  if (messages.length > 200) throw new Error("This session exceeds the portable transcript limit.");
  if (rows.reduce((n, r) => n + r.bytes, 0) > 96 * 1024 * 1024) throw new Error("Artifact bytes exceed 96 MiB.");
  scratch = mkdtempSync(join(dirname(output), ".claude-science-export-"));
  mkdirSync(join(scratch,"artifacts"), { mode: 0o700 });
  const objectRoot = rows.length ? realpathSync(join(root,"artifacts")) : "";
  const versions = rows.map(({ timestamp, stored, reconstructedCode, language, ...version }) => {
    if (!uuid.test(version.versionId) || !uuid.test(version.seriesId) || basename(version.name) !== version.name ||
        !/^[0-9a-f]{64}$/u.test(version.sha256) || !Number.isSafeInteger(version.bytes) || version.bytes <= 0 ||
        version.bytes > 16 * 1024 * 1024 || isAbsolute(stored)) throw new Error("Unsupported Claude artifact record.");
    const disk = realpathSync(resolve(objectRoot, stored));
    const path = relative(objectRoot,disk);
    if (!path || isAbsolute(path) || path === ".." || path.startsWith(".." + sep) ||
        !statSync(disk).isFile() || statSync(disk).size !== version.bytes) {
      throw new Error("Artifact is outside its store or has a size mismatch.");
    }
    const data = readFileSync(disk);
    if (createHash("sha256").update(data).digest("hex") !== version.sha256) {
      throw new Error("Artifact checksum mismatch for " + version.versionId);
    }
    const file = "artifacts/" + version.versionId;
    writeFileSync(join(scratch,file), data, { flag: "wx", mode: 0o600 });
    return { ...version, file, createdAt: new Date(timestamp).toISOString(), ...(language ? { language } : {}),
      ...(reconstructedCode ? { reconstructedCode: reconstructedCode.slice(0,128*1024) } : {}) };
  });
  writeFileSync(join(scratch,"claude-science.json"), JSON.stringify({
    format: "claude-science-local-v1", session: values.session, versions, messages,
  },null,2)+"\n", { flag: "wx", mode: 0o600 });
  // Fail if this exact destination was already in use.
  mkdirSync(output,{mode:0o700});
  try { renameSync(scratch,output); }
  catch (error) { rmSync(output,{recursive:false}); throw error; }
  scratch = undefined;
  return { versions: versions.length, messages: messages.length };
} finally {
  db.close();
  if (scratch) rmSync(scratch, {recursive:true,force:true});
}
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
const { values } = parseArgs({ options: {
  "data-dir": { type: "string" }, session: { type: "string" }, output: { type: "string" }, help: { type: "boolean" },
} });
if (values.help || !values["data-dir"] || !values.session || !values.output) {
  console.log("Usage: dsh-science-export-claude --data-dir PATH --session UUID --output NEW_FOLDER");
  process.exit(values.help ? 0 : 2);
}
  const result = exportClaudeSession(values);
  console.log(`Exported ${result.versions} exact version(s) and ${result.messages} visible message(s).`);
}
