import { mkdirSync, openSync, closeSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const createdAt = "created_at TEXT NOT NULL CHECK (created_at IS strftime('%Y-%m-%dT%H:%M:%fZ',created_at,'+0 seconds'))";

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
  ${createdAt},
  series_number INTEGER CHECK (series_number > 0),
  parent_id TEXT CHECK (parent_id <> id),
  metadata TEXT NOT NULL CHECK (json_valid(metadata)),
  evidence TEXT NOT NULL CHECK (json_valid(evidence)),
  PRIMARY KEY (session_id,id),
  UNIQUE (session_id,artifact_id,series_number),
  UNIQUE (session_id,artifact_id,id),
  FOREIGN KEY (session_id,artifact_id) REFERENCES artifacts(session_id,id),
  FOREIGN KEY (session_id,artifact_id,parent_id) REFERENCES artifact_versions(session_id,artifact_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS artifact_versions_time ON artifact_versions(session_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS execution_log (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  ${createdAt},
  notebook_path TEXT,
  cell_id TEXT,
  record TEXT NOT NULL CHECK (json_valid(record)),
  PRIMARY KEY (session_id,id)
) STRICT;
CREATE INDEX IF NOT EXISTS execution_log_time ON execution_log(session_id,created_at,id);
CREATE INDEX IF NOT EXISTS execution_log_group_time ON execution_log(session_id,json_extract(record,'$.group'),created_at,id);
CREATE INDEX IF NOT EXISTS execution_log_notebook ON execution_log(session_id,notebook_path,cell_id,created_at);
CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  agent_session_id TEXT,
  claim TEXT NOT NULL CHECK (length(trim(claim))>0),
  verdict TEXT NOT NULL CHECK (verdict IN ('supported','contradicted','inconclusive')),
  evidence TEXT NOT NULL CHECK (json_valid(evidence) AND json_type(evidence)='array'),
  source_ref TEXT CHECK (source_ref IS NULL OR json_valid(source_ref)),
  ${createdAt}
) STRICT;
CREATE INDEX IF NOT EXISTS assessments_session ON assessments(session_id,created_at,id);
CREATE INDEX IF NOT EXISTS assessments_agent ON assessments(agent_session_id,created_at);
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
