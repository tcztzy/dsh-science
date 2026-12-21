import { open, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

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
