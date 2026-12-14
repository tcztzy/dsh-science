import { z } from "zod";
import { parseDelimited } from "./delimited.js";

const token = /^(?:dshv_[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
const delimiter = "\n";
const finite = z.number().refine(Number.isFinite, "Expected a finite value.");
const metric = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cell_output"), before: z.string().max(512), after: z.string().max(512) }),
  z.object({ type: z.literal("json_value"), pointer: z.string().max(512) }),
  z.object({ type: z.literal("json_percent"), numerator: z.string().max(512), denominator: z.string().max(512) }),
  z.object({ type: z.literal("table_rows"), where: z.record(z.string().min(1).max(160), z.string().max(512)).optional() }),
]);
export const claimSchema = z.object({
  evidence_version: z.string().regex(token),
  label: z.string().trim().min(1).max(160),
  before: z.string().max(512), after: z.string().max(512),
  measure: metric, tolerance: finite.refine(x => x >= 0, "Tolerance must be nonnegative.").optional(),
}).refine(x => x.before.length + x.after.length >= 4, "Provide an unambiguous report excerpt around the number.")
  .refine(x => x.measure.type !== "cell_output" || x.measure.before.length + x.measure.after.length >= 4,
    "Provide an unambiguous execution output excerpt around the number.");
export type Claim = z.infer<typeof claimSchema>;
export type ClaimResult = { label: string; status: "matched" | "mismatch" | "unverified"; reportVersion: string;
  evidenceVersion: string; reportHash?: string; evidenceHash?: string; before: string; after: string;
  reported?: number; observed?: number; tolerance: number; detail?: string; cellId?: string; evidenceExcerpt?: string };
type Asset = { text: string; path: string; sha256: string; cell?: { id: string; output: string } };
const numeric = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/u;
const reportTypes = new Set(["txt", "md", "tex", "typ"]);

function locateClaim(text: string, before: string, after: string): string {
  const needle = before || after;
  let start = -1;
  const candidates = [];
  while ((start = text.indexOf(needle, start+1)) >= 0) {
    let fragment: string | undefined;
    if (before) {
      const tail = text.slice(start + before.length, start + before.length + 120 + after.length);
      fragment = numeric.exec(tail)?.[0];
      if (fragment && (!tail.slice(fragment.length).startsWith(after) ||
        !after && /^[\d.eE+-]/u.test(tail.slice(fragment.length)))) fragment = undefined;
    } else {
      const head = text.slice(Math.max(0,start-120),start);
      const match = /(?:^|[^\w.])([+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?)$/u.exec(head);
      fragment = match?.[1];
    }
    if (fragment) candidates.push(fragment);
    if (candidates.length > 1) break;
  }
  if (candidates.length !== 1 || !Number.isFinite(Number(candidates[0]))) {
    throw new Error("The archived excerpt did not identify exactly one number.");
  }
  return candidates[0];
}

function jsonNumber(value: unknown, pointer: string): number {
  if (pointer && !pointer.startsWith("/")) throw new Error("Use RFC 6901 JSON Pointer syntax.");
  for (const raw of pointer ? pointer.slice(1).split("/") : []) {
    if (/~(?:[^01]|$)/u.test(raw)) throw new Error("Invalid JSON Pointer escape.");
    const part = raw.replace(/~1/gu,"/").replace(/~0/gu,"~");
    if (Array.isArray(value) && !/^(?:0|[1-9]\d*)$/u.test(part) ||
      !value || typeof value !== "object" || !Object.hasOwn(value,part)) throw new Error("JSON evidence field was not found.");
    value = (value as Record<string,unknown>)[part];
  }
  if (typeof value !== "number" || !Number.isFinite(value)) throw new Error("Evidence field is not a finite number.");
  return value;
}
function evaluate(asset: Asset, measure: Exclude<Claim["measure"], { type: "cell_output" }>): number {
  const ext = asset.path.split(".").at(-1)?.toLowerCase();
  if (measure.type === "table_rows") {
    if (ext !== "csv" && ext !== "tsv") throw new Error("Row-count evidence must be CSV or TSV.");
    const [columns, ...rows] = parseDelimited(asset.text,ext === "tsv" ? "\t" : ",",100_001,true);
    if (!columns?.length || columns.some(v => !v.trim()) || columns.length !== new Set(columns).size) {
      throw new Error("Evidence table must have distinct nonempty column names.");
    }
    const filters = Object.entries(measure.where ?? {}).map(([key,value]) => {
      const i = columns.indexOf(key);
      if (i < 0) throw new Error("Filter column was not found in the evidence table.");
      return [i,value] as const;
    });
    return rows.filter(row => {
      if (row.length !== columns.length) throw new Error("Evidence table has inconsistent column counts.");
      return filters.every(([i,value]) => row[i] === value);
    }).length;
  }
  if (ext !== "json") throw new Error("Numeric field evidence must be JSON.");
  const data = JSON.parse(asset.text) as unknown;
  if (measure.type === "json_value") return jsonNumber(data,measure.pointer);
  const numerator = jsonNumber(data,measure.numerator), denominator = jsonNumber(data,measure.denominator);
  if (denominator <= 0 || !Number.isFinite(numerator / denominator * 100)) {
    throw new Error("Percentage evidence has an invalid denominator.");
  }
  return numerator / denominator * 100;
}

export async function reviewClaim(reportVersion: string, input: Claim, load: (id: string, cellOutput?: boolean) => Promise<Asset>): Promise<ClaimResult> {
  const result: ClaimResult = { label: input.label, status: "unverified", reportVersion, evidenceVersion: input.evidence_version,
    before: input.before, after: input.after, tolerance: input.tolerance ?? 0 };
  try {
    const report = await load(reportVersion);
    result.reportHash = report.sha256;
    if (!reportTypes.has(report.path.split(".").at(-1)?.toLowerCase() ?? "")) throw new Error("Report must be text, Markdown, LaTeX or Typst.");
    result.reported = Number(locateClaim(report.text.replaceAll("\r\n",delimiter),input.before,input.after));
    const evidence = await load(input.evidence_version, input.measure.type === "cell_output");
    result.evidenceHash = evidence.sha256;
    if (input.measure.type === "cell_output") {
      if (!evidence.cell) throw new Error("This exact artifact version has no captured output from its producing cell.");
      result.cellId = evidence.cell.id;
      const {before,after} = input.measure;
      let numericText;
      try { numericText = locateClaim(evidence.cell.output.replaceAll("\r\n",delimiter),before,after); }
      catch { throw new Error("The producing cell log did not identify exactly one number."); }
      result.observed = Number(numericText);
      result.evidenceExcerpt = before + numericText + after;
      result.detail = "Compared with the recorded output of the cell that produced this artifact. This does not prove the code applied the printed value.";
    } else result.observed = evaluate(evidence,input.measure);
    result.status = Math.abs(result.reported - result.observed) <= result.tolerance ? "matched" : "mismatch";
  } catch (error) {
    result.detail = error instanceof SyntaxError ? "Evidence JSON is malformed." :
      (error as NodeJS.ErrnoException).code === "ENOENT" ? "An exact archived version is missing from this session." :
      error instanceof Error ? error.message : "Unable to read the archived evidence.";
  }
  return result;
}
