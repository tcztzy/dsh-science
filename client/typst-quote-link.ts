import type { TypstQuoteLocation } from "../src/typst-preview";

export type TypstSourceRange = Omit<TypstQuoteLocation, "path" | "context">;

export interface TypstQuoteLink {
  readonly excerpt: string;
  readonly path: string;
  readonly range: TypstSourceRange;
  readonly note: string;
}

export const typstQuoteNodeId = "science.typst-quote";

export function quoteSummary(label: string, detail: string) {
  return { label, title: label, ...(detail ? { detail } : {}), body: "" };
}

export function markdownPath(path: string) {
  return path.split("/").map(part => encodeURIComponent(part)
    .replace(/[!'()*]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
}

export function markdownLabel(text: string) {
  return text.replace(/[\\`*_[\]<>!&]/gu, "\\$&");
}

export function typstQuoteMarkdown(source: TypstSourceRange & { path: string }, selectedText: string, note: string): string {
  const path = markdownPath(source.path);
  const lines = source.line === source.endLine ? `L${source.line}` : `L${source.line}-L${source.endLine}`;
  const label = markdownLabel(selectedText.trim().replace(/\s+/gu, " "));
  const range = `#L${source.line},${source.column}-L${source.endLine},${source.endColumn}`;
  const comment = note.trim().replace(/\s*\r?\n\s*/gu, " ").replace(/[\\"&]/gu, "\\$&");
  return `[${label}](./${path}#${lines} "${range}${comment ? ` ${comment}` : ""}")`;
}

/** A plain quote or a file link without an exact Typst range title stays native. */
export function parseTypstQuote(markdown: string): TypstQuoteLink | undefined {
  const match = /^\[((?:\\[^\r\n]|[^\\\]\r\n])+)\]\(\.\/([^\s()#]+)#L(\d+)(?:-L(\d+))? "#L(\d+),(\d+)-L(\d+),(\d+)(?: ((?:\\[^\r\n]|[^\\"\r\n])*))?"\)$/u.exec(markdown);
  if (!match) return;
  const [, label, encodedPath, first, last, a, b, c, d, comment] = match;
  const [line, column, endLine, endColumn] = [a, b, c, d].map(Number);
  if (![line, column, endLine, endColumn].every(n => Number.isSafeInteger(n) && n > 0) ||
    line !== Number(first) || endLine !== Number(last ?? first) ||
    endLine < line || (line === endLine && endColumn <= column)) return;

  let segments: string[];
  try {
    segments = encodedPath!.split("/").map(part => decodeURIComponent(part));
  } catch {
    return;
  }
  if (segments.some(part => !part || part === "." || part === ".." || /[/\\\u0000-\u001f\u007f]/u.test(part))) return;
  const path = segments.join("/");
  if (!/\.(?:typ|typst)$/iu.test(path)) return;
  const unescape = (text: string) => text.replace(/\\([\\`*_[\]<>!&"])/gu, "$1");
  return {
    excerpt: unescape(label!), path, range: { line, column, endLine, endColumn }, note: unescape(comment ?? ""),
  };
}

export function matchTypstQuote(text: string, from: number) {
  for (const match of text.matchAll(/^ {0,3}>[ \t]?([^\r\n]+)$/gmu)) {
    if (match.index < from) continue;
    const data = parseTypstQuote(match[1]!);
    if (data) return { id: typstQuoteNodeId, start: match.index, end: match.index + match[0].length, data };
  }
}
