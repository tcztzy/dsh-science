import * as fs from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { checksum } from "./capsule.js";

export function blobPath(directory: string, digest: string) {
  if (!/^[a-f0-9]{64}$/u.test(digest)) throw new Error("Invalid artifact checksum.");
  return join(directory,digest);
}

export async function verifiedBlob(directory: string, digest: string, bytes: number, label: string) {
  const path = blobPath(directory,digest);
  const data = await fs.readFile(path);
  if (data.length !== bytes || checksum(data) !== digest) throw new Error(label + " checksum mismatch.");
  return data;
}

/** A stable filename for DSH's native Markdown reader. Never expose a writable alias. */
export async function namedArtifact(home: string, entry: { versionId: string; name: string; sha256: string }) {
  const source = blobPath(join(home, "artifacts"), entry.sha256);
  const parent = resolve(home, "artifact-versions", entry.versionId);
  const target = join(parent, entry.name);
  await fs.mkdir(parent, {recursive:true, mode:0o700});
  await fs.chmod(source, 0o400);
  try { await fs.link(source, target); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const file = await fs.lstat(target), blob = await fs.lstat(source);
    if (file.dev !== blob.dev || file.ino !== blob.ino) throw new Error("Conflicting archived filename.");
  }
  return target.split(sep).map(encodeURIComponent).join("/").replaceAll("(", "%28").replaceAll(")", "%29");
}

/** Publish an immutable content-addressed object without replacing existing bytes. */
export async function saveBlob(directory: string, digest: string, data: Uint8Array) {
  if (checksum(data) !== digest) throw new Error("Artifact checksum mismatch.");
  const destination = blobPath(directory,digest);
  await fs.mkdir(directory,{recursive:true,mode:0o700});
  await using stage = await fs.mkdtempDisposable(join(directory,".stage-"));
  const path = join(stage.path,"bytes");
  await fs.writeFile(path,data,{mode:0o600,flag:"wx"});
  try { await fs.link(path,destination); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    if (!(await fs.lstat(destination)).isFile()) throw new Error("Expected a regular archived object.");
    await verifiedBlob(directory,digest,data.length,"Existing artifact");
  }
}
