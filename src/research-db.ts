import { mkdirSync, openSync, closeSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

/** One authoritative metadata catalog. Binary artifacts are stored separately. */
export const researchSchema = `
CREATE TABLE IF NOT EXISTS artifacts (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  workspace_id TEXT,
  display_name TEXT,
  flag TEXT CHECK (flag IN ('starred','hidden')),
  PRIMARY KEY (session_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS artifacts_workspace ON artifacts(workspace_id,session_id);
CREATE TABLE IF NOT EXISTS artifact_versions (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  series_number INTEGER,
  parent_id TEXT,
  metadata TEXT NOT NULL CHECK (json_valid(metadata)),
  evidence TEXT NOT NULL CHECK (json_valid(evidence)),
  PRIMARY KEY (session_id,id),
  FOREIGN KEY (session_id,artifact_id) REFERENCES artifacts(session_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS artifact_versions_series ON artifact_versions(session_id,artifact_id,series_number);
CREATE INDEX IF NOT EXISTS artifact_versions_time ON artifact_versions(session_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS cells (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (session_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS cells_time ON cells(session_id,created_at,id);
CREATE TABLE IF NOT EXISTS reviews (
  session_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('integrity','claims','reviewer')),
  id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (session_id,version_id,kind,id)
) STRICT;
CREATE INDEX IF NOT EXISTS reviews_time ON reviews(session_id,version_id,kind,created_at DESC);
CREATE TABLE IF NOT EXISTS review_settings (
  session_id TEXT PRIMARY KEY,
  settings TEXT NOT NULL CHECK (json_valid(settings))
) STRICT;
CREATE TABLE IF NOT EXISTS imports (
  session_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  messages TEXT CHECK (json_valid(messages)),
  archive TEXT CHECK (json_valid(archive)),
  PRIMARY KEY (session_id,source_id)
) STRICT;
CREATE TABLE IF NOT EXISTS import_journals (
  session_id TEXT PRIMARY KEY,
  journal TEXT NOT NULL CHECK (json_valid(journal))
) STRICT;
`;

export function openResearchDatabase(home: string) {
  mkdirSync(home, { recursive:true, mode:0o700 });
  const path = join(home,"science.db");
  closeSync(openSync(path,"a",0o600));
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  db.exec(researchSchema);
  return db;
}

export function missingRecord(message: string): never {
  throw Object.assign(new Error(message), { code:"ENOENT" });
}
