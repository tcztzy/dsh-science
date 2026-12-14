/** Read CSV/TSV with escaped quotes, quoted newlines and a bounded row budget. */
export function parseDelimited(source: string, separator: string, limit: number, strict = false): string[][] {
  source = source.replace(/^\ufeff/u, "");
  const rows: string[][] = [];
  let row: string[] = [], value = "", quoted = false, closed = false, seen = false;
  const push = () => { row.push(value); value = ""; closed = false; seen = false; };
  const finish = () => { push(); rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch === '"' && source[i+1] === '"') { value += ch; i++; }
      else if (ch === '"') { quoted = false; closed = true; }
      else value += ch;
    } else if (ch === separator) push();
    else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && source[i+1] === "\n") i++;
      finish();
      if (rows.length === limit) {
        if (strict && i + 1 < source.length) throw new Error("Table exceeds the review row limit.");
        return rows;
      }
    } else if (ch === '"' && !seen && !closed) { seen = true; quoted = true; }
    else {
      if (strict && (closed || ch === '"')) throw new Error("Malformed quoted table field.");
      seen = true; value += ch;
    }
  }
  if (strict && quoted) throw new Error("Unclosed quoted table field.");
  if (row.length || seen || closed) finish();
  if (strict && rows.length > limit) throw new Error("Table exceeds the review row limit.");
  return rows.slice(0,limit);
}
