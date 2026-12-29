import { optionalFile } from "./workspace.js";
import { realpath } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { artifactExtension, imageMime } from "./artifact-reference.js";
import { saveBlob, verifiedBlob } from "./research-blobs.js";
import type { ImageStore } from "./kernel-tools.js";
import { workspaceFile, type ResearchStore } from "./research.js";

export type ClaudeImage = { frame: string; source: string; sha256: string; bytes: number; versionId?: string; name?: string };

const media = z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const imageSource = z.discriminatedUnion("type", [
  z.object({ type:z.literal("base64"), media_type:media, data:z.base64() }),
  z.object({ type:z.literal("_disk_ref"), path:z.string(), media_type:media.optional() }),
]);

export function claudeAttachments(attachments: ImageStore | undefined, store: ResearchStore, files: ClaudeImage[]) {
  const disk = new Map(files.map(file => [file.frame + "\0" + file.source, file]));
  return async (frame: string, value: unknown) => {
    if (!attachments) return;
    const source = imageSource.safeParse(value).data;
    if (!source) return;
    if (source.type === "base64") {
      return attachments.saveImage({ data:Buffer.from(source.data, "base64"), mediaType:source.media_type });
    }
    const file = disk.get(frame + "\0" + source.path);
    if (!file) return;
    const ext = artifactExtension(file.name ?? source.path);
    const mediaType = (file.name ? undefined : source.media_type) ?? media.safeParse(ext === "gif" ? "image/gif" : imageMime[ext]).data;
    if (!mediaType) return;
    const data = await verifiedBlob(store.artifactDirectory,file.sha256,file.bytes,"Image");
    return attachments.saveImage({ data, mediaType, name:basename(file.name ?? source.path) });
  };
}

async function imageFile(folder: string, path: string) {
  if (await realpath(folder) !== folder) throw new Error("Image directory must not be a symbolic link.");
  return workspaceFile(folder, path);
}

export function* diskReferences(rows: readonly { frame_id: string; msg_json: string }[]) {
  const seen = new Set<string>();
  for (const row of rows) {
    const refs = new Map<string, string | undefined>();
    function visit(value: unknown) {
      if (!value || typeof value !== "object") return;
      const object = value as Record<string, unknown>;
      if (object.type === "image") {
        const source = imageSource.safeParse(object.source).data;
        const saved = z.object({ vid:z.uuid() }).safeParse(object._saved_artifact).data;
        if (source?.type === "_disk_ref") refs.set(source.path, saved?.vid ?? refs.get(source.path));
      }
      if (object.type === "_disk_ref" && typeof object.path === "string" && !refs.has(object.path)) refs.set(object.path, undefined);
      for (const item of Array.isArray(value) ? value : Object.values(object)) visit(item);
    }
    visit(JSON.parse(row.msg_json));
    for (const [source, versionId] of refs) {
      const key = row.frame_id + "\0" + source;
      if (seen.has(key)) continue;
      seen.add(key);
      yield {frame:row.frame_id, source, versionId};
    }
  }
}

export async function archiveClaudeImages(root: string, destination: string,
  rows: readonly { frame_id: string; msg_json: string }[],
  versions: readonly { versionId: string; sha256: string; bytes: number; name?: string }[]) {
  const files: ClaudeImage[] = [];
  const byHash = new Map(versions.map(v => [v.sha256, v]));
  const byId = new Map(versions.map(v => [v.versionId, v]));
  const missing: string[] = [];
  const base = await realpath(root);
  for (const {frame, source, versionId} of diskReferences(rows)) {
    // The bundled examples also use content hashes without a tool-results directory.
    const digest = /^([a-f0-9]{64})\.(?:png|jpe?g|gif|webp)$/u.exec(source)?.[1];
    const version = versionId ? byId.get(versionId) : digest && byHash.get(digest);
    if (version) {
      files.push({ frame, source, versionId: version.versionId, sha256: version.sha256, bytes: version.bytes, ...version.name && {name:version.name} });
      continue;
    }
    const prefix = `tool-results/${frame}/images/`;
    const path = isAbsolute(source) ? relative(resolve(root), source)
      : source.includes("/") ? source : prefix + source;
    if (!/^[A-Za-z0-9_-]+$/u.test(frame) || !path.startsWith(prefix)
      || path.includes("\\") || path.split("/").some(part => part === ".." || part === ".")) {
      missing.push(source);
      continue;
    }
    const asset = await optionalFile(imageFile(resolve(base, prefix), path.slice(prefix.length)));
    if (!asset) { missing.push(source); continue; }
    const { sha256, bytes } = asset.descriptor;
    if (digest && digest !== sha256) throw new Error("Image checksum mismatch.");
    await saveBlob(destination,sha256,asset.data);
    files.push({ frame, source, sha256, bytes });
  }
  return { files, missing };
}
