#!/usr/bin/env node
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { uuidPattern } from "../lib/artifact-reference.js";
import { readClaudeSession } from "../lib/claude-import.js";
import { readClaudeArtifacts } from "../lib/research.js";

/** @param {{ "data-dir": string, session: string, output: string }} values */
export async function exportClaudeSession(values) {
  if (!uuidPattern.test(values.session)) throw new Error("Specify the exact Claude Science session UUID.");
  const root = values["data-dir"];
  const output = resolve(values.output);
  const { bundle, manifest } = readClaudeSession(root, values.session);
  const scratch = mkdtempSync(join(dirname(output), ".claude-science-export-"));
  try {
    mkdirSync(join(scratch,"artifacts"), { mode: 0o700 });
    for await (const { entry, bytes } of readClaudeArtifacts(join(root,"artifacts"), bundle)) {
      writeFileSync(join(scratch,"artifacts",entry.versionId), bytes, { flag: "wx", mode: 0o600 });
    }
    writeFileSync(join(scratch,"claude-science.json"), manifest, { flag: "wx", mode: 0o600 });
    mkdirSync(output,{mode:0o700});
    try { renameSync(scratch,output); }
    catch (error) { rmSync(output,{recursive:false}); throw error; }
    return { versions: bundle.versions.length, messages: bundle.messages.length };
  } finally {
    rmSync(scratch, {recursive:true,force:true});
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { values } = parseArgs({ options: {
    "data-dir": { type: "string" }, session: { type: "string" }, output: { type: "string" }, help: { type: "boolean" },
  } });
  const { "data-dir": root, session, output, help } = values;
  if (help || !root || !session || !output) {
    console.log("Usage: dsh-science-export-claude --data-dir PATH --session UUID --output NEW_FOLDER");
    process.exit(help ? 0 : 2);
  }
  const result = await exportClaudeSession({ "data-dir": root, session, output });
  console.log(`Exported ${result.versions} exact version(s) and ${result.messages} visible message(s).`);
}
