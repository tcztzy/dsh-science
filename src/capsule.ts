import { hash } from "node:crypto";
import { gzipSync } from "node:zlib";

export type ArchiveEntry = [name: string, data: Uint8Array];

/** Standard USTAR, used only for bounded, plugin-owned export names. */
export function tarGzip(files: readonly ArchiveEntry[]) {
  const parts: Uint8Array[] = [];
  for (const [name, data] of files) {
    if (!/^[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/u.test(name) ||
        name.split("/").some(part => part === "." || part === "..") || Buffer.byteLength(name) > 99) {
      throw new Error("Unsafe capsule path.");
    }
    const header = Buffer.alloc(512);
    const field = (text: string, start: number, width: number) => { header.write(text, start, width, "ascii"); };
    const octal = (value: number, start: number, width: number) => field(value.toString(8).padStart(width - 1,"0") + "\0", start, width);
    field(name, 0, 100); octal(0o600,100,8); octal(0,108,8); octal(0,116,8);
    octal(data.length,124,12); octal(0,136,12); field("        ",148,8); field("0",156,1);
    field("ustar\0",257,6); field("00",263,2);
    const sum = header.reduce((n, byte) => n + byte, 0);
    field(sum.toString(8).padStart(6, "0") + "\0 ",148,8);
    parts.push(header, data, Buffer.alloc((512 - data.length % 512) % 512));
  }
  parts.push(Buffer.alloc(1024));
  return gzipSync(Buffer.concat(parts));
}

export const checksum = (data: Uint8Array | string) => hash("sha256", data);
