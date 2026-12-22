import * as fs from "node:fs/promises";
import { join } from "node:path";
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
