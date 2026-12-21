import { regexes } from "zod/v4/core";
import type { Version } from "./research.js";

export function artifactSeries(v: Version) {
  return v.series?.id ?? v.origin?.seriesId ?? v.id;
}
export function artifactNumber(v: Version) {
  return v.series?.number ?? v.origin?.versionNumber ?? 0;
}
export function scriptName(v: Version) {
  return v.source?.path.split("/").at(-1) ?? (v.language === "python" ? "plot.py" : v.language === "r" ? "plot.R" : "source.txt");
}
export function latestArtifacts(versions: readonly Version[]) {
  const latest = new Map<string, Version>();
  for (const v of versions) {
    const id = artifactSeries(v), old = latest.get(id);
    if (!old || artifactNumber(v) > artifactNumber(old) ||
        (artifactNumber(v) === artifactNumber(old) && v.time > old.time)) latest.set(id, v);
  }
  return [...latest.values()];
}

export interface ArtifactPin {
  readonly number: number;
  /** Normalized from the top left of the original image. */
  readonly x: number;
  readonly y: number;
  readonly note: string;
}

interface ArtifactVersion {
  readonly name: string;
  readonly versionId?: string;
}

export interface ArtifactReference extends ArtifactVersion {
  readonly mediaType: string;
  readonly environment?: string;
  readonly overlay?: ArtifactVersion;
  readonly pins: readonly ArtifactPin[];
}

const ordinals = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
export const uuidPattern = regexes.uuid();
const link = /\{\{artifact:([^{}\s]+)\}\}/gu;
const header = / — (image\/[a-z0-9.+-]+)(?: · env: ([^\r\n]+))?$/iu;
export const artifactQuoteNodeId = "science.artifact-quote";
export const artifactLinkNodeId = "science.artifact-link";

function isReferenceId(id: string) {
  return uuidPattern.test(id) || /^sha256:[0-9a-f]{64}$/u.test(id);
}

function parseIdentity(text: string) {
  const match = /^(.+?) \(version_id: ([^\s()]+)\)$/u.exec(text);
  if (match && isReferenceId(match[2])) return match;
}

export function archivedArtifactLinks(text: string) {
  return [...text.matchAll(link)].filter(match => uuidPattern.test(match[1]));
}

export function displayArtifactText(text: string) {
  return text.replace(link, (token, id: string) => isReferenceId(id) ? "Figure" : token)
    .replace(/\b[0-9a-f-]{36}\b/giu, id => uuidPattern.test(id) ? "Figure" : id);
}

export function artifactVersionToken(versionId: string): string {
  if (!isReferenceId(versionId)) throw new Error("Invalid artifact version ID.");
  return `{{artifact:${versionId}}}`;
}

export function matchArtifactLink(text: string, from: number) {
  const pattern = new RegExp(link);
  pattern.lastIndex = from;
  for (let match; (match = pattern.exec(text));) {
    if (isReferenceId(match[1])) return { id: artifactLinkNodeId, start: match.index, end: pattern.lastIndex, data: { versionId: match[1] } };
  }
}

export function formatArtifactReference(ref: ArtifactReference): string {
  const oneLine = (value: string) => value.replace(/[\r\n]/gu, " ");
  const name = oneLine(ref.name);
  const version = ref.versionId ? ` (version_id: ${ref.versionId})` : "";
  const annotations = ref.pins.map(pin => `  ${ordinals[pin.number - 1] ?? pin.number} at (${(100 * pin.x).toFixed(1)}%, ${(100 * pin.y).toFixed(1)}%) — ${JSON.stringify(pin.note)}`);
  const environment = ref.environment ? ` · env: ${oneLine(ref.environment)}` : "";
  const overlay = ref.overlay?.versionId
    ? [`  Annotated overlay: ${oneLine(ref.overlay.name)} (version_id: ${ref.overlay.versionId})`] : [];
  return ["Open artifacts:", "", `${name}${version} — ${ref.mediaType}${environment}`, ...overlay, "Annotations:", ...annotations].join("\n");
}

function parsePin(line: string): ArtifactPin | undefined {
  const m = /^ {2}([①-⑳]|\d+) at \((\d{1,3}(?:\.\d+)?)%, (\d{1,3}(?:\.\d+)?)%\) [–—] "(.*)"$/u.exec(line);
  if (!m) return;
  const number = ordinals.includes(m[1]) ? ordinals.indexOf(m[1]) + 1 : Number(m[1]);
  const x = Number(m[2]) / 100, y = Number(m[3]) / 100;
  if (x > 1 || y > 1 || !Number.isSafeInteger(number) || number < 1) return;
  // Claude Science captures may have unescaped quotes. Keep their literal text
  // when it is not a JSON string; new quotes escape multiline notes explicitly.
  let note = m[4];
  try { note = JSON.parse(`"${note}"`) as string; } catch {}
  return { number, x, y, note };
}

/** Match a captured image reference or the same block in a native DSH quote. */
export function matchArtifactQuote(text: string, from: number) {
  for (const match of text.matchAll(/^(> )?Open artifacts:[ \t]*\r?\n/gmu)) {
    if (match.index < from) continue;
    const prefix = match[1] ?? "";
    let end = match.index + match[0].length;
    function next() {
      if (end >= text.length) return;
      const newline = text.indexOf("\n", end);
      const limit = newline < 0 ? text.length : newline;
      const raw = text.slice(end, limit).replace(/\r$/u, "");
      if (!raw.startsWith(prefix) && !(raw === ">" && prefix)) return;
      return { line: raw.slice(prefix.length), end: newline < 0 ? limit : limit + 1, limit: limit - (text[limit - 1] === "\r" ? 1 : 0) };
    }
    let row = next();
    while (row?.line === "") { end = row.end; row = next(); }
    const info = row && header.exec(row.line);
    if (!row || !info) continue;
    const nameAndVersion = row.line.slice(0, info.index);
    const version = parseIdentity(nameAndVersion);
    if (!nameAndVersion.trim() || (!version && nameAndVersion.includes("(version_id:"))) continue;
    end = row.end;
    row = next();
    let overlay: ArtifactVersion | undefined;
    if (row?.line.startsWith("  Annotated overlay: ")) {
      const target = parseIdentity(row.line.slice("  Annotated overlay: ".length));
      if (!target) continue;
      overlay = { name: target[1], versionId: target[2] };
      end = row.end;
      row = next();
    }
    if (row?.line !== "Annotations:") continue;
    end = row.end;
    const pins: ArtifactPin[] = [];
    const numbers = new Set<number>();
    let last = end;
    for (row = next(); row; row = next()) {
      const pin = parsePin(row.line);
      if (!pin || numbers.has(pin.number)) break;
      numbers.add(pin.number);
      pins.push(pin);
      last = row.limit;
      end = row.end;
    }
    if (!pins.length || row?.line.match(/^ {2}(?:[①-⑳]|\d+) at /u)) continue;
    const data: ArtifactReference = {
      name: version?.[1] ?? nameAndVersion,
      versionId: version?.[2],
      mediaType: info[1], environment: info[2], overlay, pins,
    };
    return { id: artifactQuoteNodeId, start: match.index, end: last, data };
  }
}

/** Native figure quotes already carry a clickable image attachment. Keep their
 * transport metadata for the model, but render the figure and caption only. */
export function matchDisplayedArtifactQuote(text: string, from: number) {
  const match = matchArtifactQuote(text, from);
  if (!match?.data.versionId || !text.startsWith("> ", match.start)) return match;
  const footer = /^\r?\n>[ \t]*\r?\n> (\{\{artifact:[^{}\s]+\}\})\r?\n>[ \t]*\r?\n> Plot source(?: not recorded|: recorded kernel cell|: \[.+\]\(\.\/[^\r\n]+\))\.(?=\r?\n|$)/u.exec(text.slice(match.end));
  if (footer?.[1] !== artifactVersionToken(match.data.versionId)) return match;
  return { ...match, end: match.end + footer[0].length };
}

type MessageBlock = { readonly type: string; readonly text?: string };

/**
 * Resolve the observed Claude Science attachment pairs in one message.
 * Return indices so callers can retain the original blocks and their transport.
 * A name is only meaningful with its adjacent image and this message's version
 * declaration; never resolve a path or look in another message by filename.
 */
export function artifactAttachments(blocks: readonly MessageBlock[]) {
  const refs = new Map<string, Set<string>>();
  const add = (file: ArtifactVersion) => {
    if (!file.versionId) return;
    const versions = refs.get(file.name) ?? new Set<string>();
    versions.add(file.versionId);
    refs.set(file.name, versions);
  };
  for (const block of blocks) {
    if (block.type !== "text" || !block.text) continue;
    let from = 0;
    for (let match; (match = matchArtifactQuote(block.text, from)); from = match.end) {
      add(match.data);
      if (match.data.overlay) add(match.data.overlay);
    }
  }
  const pairs = new Map<string, number[]>();
  for (let i = 0; i + 1 < blocks.length; i++) {
    const block = blocks[i];
    if (block.type !== "text" || blocks[i + 1].type !== "image") continue;
    const name = /^\[System\] Attached file: ([^\r\n]+)(?:\r?\n|$)/u.exec(block.text ?? "")?.[1];
    if (!name) continue;
    const positions = pairs.get(name) ?? [];
    positions.push(i + 1);
    pairs.set(name, positions);
  }
  const candidateFor = (file: ArtifactVersion) => {
    const positions = pairs.get(file.name);
    const versions = refs.get(file.name);
    if (file.versionId && positions?.length === 1 && versions?.size === 1 && versions.has(file.versionId)) return positions[0];
  };
  /** A caption may call modified pixels the original. Only bytes matching
   * the saved version checksum are verified as that version. */
  function verifiedImageFor(file: ArtifactVersion, checksum: string, sha256At: (index: number) => string | undefined) {
    const index = candidateFor(file);
    if (index !== undefined && /^[0-9a-f]{64}$/iu.test(checksum) &&
      sha256At(index)?.toLowerCase() === checksum.toLowerCase()) return index;
  }
  return { candidateFor, verifiedImageFor };
}
