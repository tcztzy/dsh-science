import { open, rename, rm } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

/** Only replace the target after the sibling file is complete. A guarded
 * save flushes the data before checking that the original is still current. */
export async function replaceFile(
  path: string, data: string | Uint8Array, mode: number, check?: () => Promise<void>,
) {
  const temporary = join(dirname(path), "." + crypto.randomUUID());
  const handle = await open(temporary, "wx", mode);
  try {
    {
      await using file = handle;
      await file.writeFile(data);
      if (check) await file.sync();
    }
    await check?.();
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** The workspace root maps to ""; paths outside it have no relative name. */
export function workspaceRelative(base: string, path: string) {
  const rel = relative(base, path);
  if (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(".." + sep)) return rel.replaceAll(sep, "/");
}

export function optionalFile<T>(operation: Promise<T>) {
  return operation.catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return undefined;
  });
}
