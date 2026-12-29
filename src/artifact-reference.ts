import { regexes } from "zod/v4/core";
import type { Version } from "./research.js";

export const artifactExtension = (path: string) => path.split(".").at(-1)!.toLowerCase();
export const alignmentExtensions = ["fa", "faa", "fasta", "aln", "clustal"];
export const trackExtensions = ["bed", "bedgraph", "gff", "gff3", "gtf", "vcf"];
export const textExtensions = new Set(["csv", "tsv", "json", "md", "txt", "tex", "typ", "py", "r", "jl"]);
export const imageMime: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };

export const isImage = (path: string) => /\.(png|jpe?g|webp)$/iu.test(path);

export function artifactSeries(v: Version) {
  return v.series?.id ?? v.id;
}
export function artifactNumber(v: Version) {
  return v.series?.number ?? 0;
}
export function artifactName(v: Version) {
  return v.displayName ?? v.asset.path.split("/").at(-1) ?? v.title;
}
export function scriptName(v: Version) {
  return v.source?.path.split("/").at(-1) ?? (v.language === "python" ? "plot.py" : v.language === "r" ? "plot.R" : "source.txt");
}
export function latestArtifacts(versions: readonly Version[]) {
  return Array.from(Map.groupBy(versions, artifactSeries).values(), group => {
    const latest = group.reduce((a, b) => {
      const diff = artifactNumber(b) - artifactNumber(a);
      return diff > 0 || (diff === 0 && b.time > a.time) ? b : a;
    });
    return { ...latest, versionCount: group.length };
  });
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
export const digestId = /^sha256:[0-9a-f]{64}$/u;
const link = /\{\{artifact:([^{}\s]+)\}\}/gu;
// Claude's bundled examples include destinations with a single closing brace.
export const claudeDestination = /(?<=\]\()\{\{artifact:([\da-f-]+)\}\}?(?=\))/giu;
const archivedPath = /(?<=\]\()(?:[a-z](?:%3a|:))?\/(?!\/)[^()\s]*\/artifact-versions\/([\da-f-]+)\/[^/()\s]+(?=\))/giu;
const header = / — (image\/[a-z0-9.+-]+)(?: · env: ([^\r\n]+))?$/iu;
export const artifactQuoteNodeId = "science.artifact-quote";
export const artifactLinkNodeId = "science.artifact-link";

function isReferenceId(id: string) {
  return uuidPattern.test(id) || digestId.test(id);
}

function parseIdentity(text: string) {
  const match = /^(.+?) \(version_id: ([^\s()]+)\)$/u.exec(text);
  if (match && isReferenceId(match[2])) return match;
}

export function archivedArtifactLinks(text: string) {
  const single = [...text.matchAll(claudeDestination)].filter(m => !m[0].endsWith("}}"));
  return [...text.matchAll(link), ...single, ...text.matchAll(archivedPath)].filter(match => uuidPattern.test(match[1]));
}

export function displayArtifactText(text: string) {
  return text.replace(archivedPath, "Figure").replace(claudeDestination, "Figure")
    .replace(link, (token, id: string) => isReferenceId(id) ? "Figure" : token)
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
export function* artifactQuotes(text: string, from = 0) {
  const heading = /^(> )?Open artifacts:[ \t]*\r?\n/gmu;
  heading.lastIndex = from;
  for (const match of text.matchAll(heading)) {
    const prefix = match[1] ?? "";
    const line = /([^\n]*?)\r?(?:\n|$)/yu;
    line.lastIndex = match.index + match[0].length;
    let limit = 0;
    function next() {
      if (line.lastIndex >= text.length) return;
      const row = line.exec(text)!;
      limit = row.index + row[1].length;
      if (row[1].startsWith(prefix) || row[1] === ">") return row[1].slice(prefix.length);
    }
    let row = next();
    while (row === "") row = next();
    const info = row && header.exec(row);
    if (!row || !info) continue;
    const nameAndVersion = row.slice(0, info.index);
    const version = parseIdentity(nameAndVersion);
    if (!nameAndVersion.trim() || (!version && nameAndVersion.includes("(version_id:"))) continue;
    row = next();
    let overlay: ArtifactVersion | undefined;
    if (row?.startsWith("  Annotated overlay: ")) {
      const target = parseIdentity(row.slice("  Annotated overlay: ".length));
      if (!target) continue;
      overlay = { name: target[1], versionId: target[2] };
      row = next();
    }
    if (row !== "Annotations:") continue;
    const pins = new Map<number, ArtifactPin>();
    let last = 0;
    for (row = next(); row; row = next()) {
      const pin = parsePin(row);
      if (!pin || pins.has(pin.number)) break;
      pins.set(pin.number, pin);
      last = limit;
    }
    if (!pins.size || row?.match(/^ {2}(?:[①-⑳]|\d+) at /u)) continue;
    const data: ArtifactReference = {
      name: version?.[1] ?? nameAndVersion,
      versionId: version?.[2],
      mediaType: info[1], environment: info[2], overlay, pins: [...pins.values()],
    };
    yield { id: artifactQuoteNodeId, start: match.index, end: last, data };
  }
}

export function matchArtifactQuote(text: string, from: number) {
  return artifactQuotes(text, from).next().value ?? undefined;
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
  // Different versions with the same name make that name ambiguous for the entire message.
  const refs = new Map<string, string | undefined>();
  const add = ({ name, versionId }: ArtifactVersion) => {
    if (!versionId) return;
    if (!refs.has(name)) refs.set(name, versionId);
    else if (refs.get(name) !== versionId) refs.set(name, undefined);
  };
  const pairs = new Map<string, number | undefined>();
  for (const [i, block] of blocks.entries()) {
    if (block.type !== "text" || !block.text) continue;
    for (const {data} of artifactQuotes(block.text)) {
      add(data);
      if (data.overlay) add(data.overlay);
    }
    if (blocks[i + 1]?.type !== "image") continue;
    const name = /^\[System\] Attached file: ([^\r\n]+)(?:\r?\n|$)/u.exec(block.text)?.[1];
    if (name) pairs.set(name, pairs.has(name) ? undefined : i + 1);
  }
  const candidateFor = (file: ArtifactVersion) => {
    if (file.versionId && refs.get(file.name) === file.versionId) return pairs.get(file.name);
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
