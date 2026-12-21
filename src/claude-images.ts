import { mkdir, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve, join } from "node:path";
import { workspaceFile } from "./research.js";

export type ClaudeImage = { source: string; sha256: string; bytes: number; versionId?: string };

export async function archiveClaudeImages(root: string, destination: string,
  rows: readonly { frame_id: string; msg_json: string }[],
  versions: readonly { versionId: string; sha256: string; bytes: number }[]) {
  const files: ClaudeImage[] = [];
  const byHash = new Map(versions.map(v => [v.sha256, v]));
  const missing: string[] = [];
  const seen = new Set<string>();
  const base = await realpath(root);
  for (const row of rows) {
    const refs: string[] = [];
    function visit(value: unknown) {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) { for (const item of value) visit(item); return; }
      const object = value as Record<string, unknown>;
      if (object.type === "_disk_ref" && typeof object.path === "string") refs.push(object.path);
      for (const item of Object.values(object)) visit(item);
    }
    visit(JSON.parse(row.msg_json));
    for (const source of refs) {
      const key = row.frame_id + "\0" + source;
      if (seen.has(key)) continue;
      seen.add(key);
      // The bundled examples also use content hashes without a tool-results directory.
      const digest = /^([a-f0-9]{64})\.(?:png|jpe?g)$/u.exec(source)?.[1];
      const version = digest && byHash.get(digest);
      if (version) {
        files.push({ source, versionId: version.versionId, sha256: version.sha256, bytes: version.bytes });
        continue;
      }
      const prefix = `tool-results/${row.frame_id}/images/`;
      const path = isAbsolute(source) ? relative(resolve(root), source)
        : source.includes("/") ? source : prefix + source;
      if (!/^[A-Za-z0-9_-]+$/u.test(row.frame_id) || !path.startsWith(prefix)
        || path.includes("\\") || path.split("/").some(part => part === ".." || part === ".")) {
        missing.push(source);
        continue;
      }
      let asset;
      try {
        const folder = resolve(base, prefix);
        if (await realpath(folder) !== folder) throw new Error("Image directory must not be a symbolic link.");
        asset = await workspaceFile(folder, path.slice(prefix.length));
      }
      catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") {
          missing.push(source); continue;
        }
        throw error;
      }
      const { sha256, bytes } = asset.descriptor;
      if (digest && digest !== sha256) throw new Error("Image checksum mismatch.");
      await mkdir(destination, { recursive: true, mode: 0o700 });
      await writeFile(join(destination, sha256 + ".image"), asset.data, { mode: 0o600 });
      files.push({ source, sha256, bytes });
    }
  }
  return { files, missing };
}
