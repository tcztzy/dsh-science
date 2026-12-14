/** An origin recorded in the exported figure, relative to the research workspace. */
const KEY = "dsh-plot-source";
const HASH_KEY = "dsh-plot-source-sha256";
const PNG = [137, 80, 78, 71, 13, 10, 26, 10];
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export function figureScriptPath(value: string): string | undefined {
  const path = value.trim().replace(/^\.\//u, "");
  if (path.length > 1024 || !/\.(?:py|r)$/iu.test(path) || path.split("/").some(part =>
    !part || part === "." || part === ".." || /[\\:\u0000-\u001f\u007f]/u.test(part))) return;
  return path;
}

function joinBytes(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function* pngChunks(bytes: Uint8Array) {
  if (!PNG.every((value, i) => bytes[i] === value)) throw new Error("Expected a PNG image.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let offset = PNG.length; offset + 12 <= bytes.length;) {
    const length = view.getUint32(offset), end = offset + 12 + length;
    if (end > bytes.length) break;
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const content = bytes.subarray(offset + 8, end - 4);
    yield { type, content, raw: bytes.subarray(offset, end), crc: view.getUint32(end - 4) };
    if (type === "IEND") return;
    offset = end;
  }
  throw new Error("The PNG image has an incomplete chunk list.");
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const value of bytes) {
    crc ^= value;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const keyBytes = encoder.encode(KEY + "\0");
const hashKeyBytes = encoder.encode(HASH_KEY + "\0");
function isTextChunk(chunk: { type: string; content: Uint8Array }, prefix: Uint8Array): boolean {
  return chunk.type === "tEXt" && prefix.every((value, i) => chunk.content[i] === value);
}

function makeTextChunk(key: string, text: string): Uint8Array<ArrayBuffer> {
  const value = encoder.encode(`${key}\0${text}`);
  const bytes = new Uint8Array(value.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, value.length);
  bytes.set(encoder.encode("tEXt"), 4);
  bytes.set(value, 8);
  view.setUint32(bytes.length - 4, crc32(bytes.subarray(4, -4)));
  return bytes;
}

const svgMarker = /<!-- dsh-plot-source: ([^\s<>]+) -->/gu;
const svgHashMarker = /<!-- dsh-plot-source-sha256: ([^\s<>]+) -->/gu;
const sha256Pattern = /^[0-9a-f]{64}$/u;
function readPath(encoded: string): string | undefined {
  try { return figureScriptPath(decodeURIComponent(encoded)); } catch { return undefined; }
}

export function readFigureSource(bytes: Uint8Array, format: "png" | "svg"): string | undefined {
  try {
    const paths: (string | undefined)[] = [];
    if (format === "png") {
      for (const chunk of pngChunks(bytes)) {
        if (isTextChunk(chunk, keyBytes)) paths.push(
          chunk.content.byteLength <= 16_384 && crc32(chunk.raw.subarray(4, -4)) === chunk.crc
            ? readPath(decoder.decode(chunk.content.subarray(keyBytes.length))) : undefined,
        );
      }
    } else {
      for (const match of decoder.decode(bytes).matchAll(svgMarker)) paths.push(readPath(match[1]!));
    }
    return paths.length === 1 ? paths[0] : undefined;
  } catch {
    return undefined;
  }
}

export function readFigureSourceSha256(bytes: Uint8Array, format: "png" | "svg"): string | undefined {
  try {
    const hashes = format === "svg"
      ? [...decoder.decode(bytes).matchAll(svgHashMarker)].map(match => match[1]!)
      : [...pngChunks(bytes)].filter(chunk => isTextChunk(chunk, hashKeyBytes)).map(chunk =>
        chunk.content.byteLength === hashKeyBytes.length + 64 && crc32(chunk.raw.subarray(4, -4)) === chunk.crc
          ? decoder.decode(chunk.content.subarray(hashKeyBytes.length)) : "");
    if (hashes.length === 1 && sha256Pattern.test(hashes[0]!)) return hashes[0];
  } catch { return undefined; }
}

export function stampFigureSource(bytes: Uint8Array, format: "png" | "svg", script: string, sha256?: string): Uint8Array<ArrayBuffer> {
  const path = figureScriptPath(script);
  if (!path) throw new Error("Expected a workspace-relative .py or .R script path.");
  if (sha256 !== undefined && !sha256Pattern.test(sha256)) throw new Error("Expected a SHA-256 digest.");
  if (format === "svg") {
    const xml = decoder.decode(bytes);
    if (!/<svg[\s>]/u.test(xml)) throw new Error("Expected an SVG image.");
    const marker = encodeURIComponent(path).replaceAll("-", "%2D");
    const hash = sha256 === undefined ? "" : `<!-- ${HASH_KEY}: ${sha256} -->\n`;
    return encoder.encode(xml.replace(svgMarker, "").replace(svgHashMarker, "").trimEnd()
      + `\n<!-- ${KEY}: ${marker} -->\n` + hash);
  }
  const parts = [Uint8Array.from(PNG)] as Uint8Array[];
  for (const chunk of pngChunks(bytes)) {
    if (chunk.type === "IEND") {
      parts.push(makeTextChunk(KEY, encodeURIComponent(path)));
      if (sha256 !== undefined) parts.push(makeTextChunk(HASH_KEY, sha256));
    }
    if (!isTextChunk(chunk, keyBytes) && !isTextChunk(chunk, hashKeyBytes)) parts.push(chunk.raw);
  }
  return joinBytes(parts);
}
