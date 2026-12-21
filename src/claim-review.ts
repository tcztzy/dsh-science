import { z } from "zod";
import { artifactExtension } from "./artifact-reference.js";
import { parseDelimited } from "./delimited.js";

const literal = z.string().max(512);
const excerpt = { before: literal, after: literal };
const metric = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cell_output"), ...excerpt }),
  z.object({ type: z.literal("json_value"), pointer: literal }),
  z.object({ type: z.literal("json_percent"), numerator: literal, denominator: literal }),
  z.object({ type: z.literal("table_rows"), where: z.record(z.string().min(1).max(160), literal).optional() }),
]);
export const claimSchema = z.object({
  evidence_version: z.uuid(),
  label: z.string().trim().min(1).max(160),
  ...excerpt,
  measure: metric, tolerance: z.number().refine(x => x >= 0, "Tolerance must be nonnegative.").optional(),
}).refine(x => x.before.length + x.after.length >= 4, "Provide an unambiguous report excerpt around the number.")
  .refine(x => x.measure.type !== "cell_output" || x.measure.before.length + x.measure.after.length >= 4,
    "Provide an unambiguous execution output excerpt around the number.");
export type Claim = z.infer<typeof claimSchema>;
export type ClaimResult = { label: string; status: "matched" | "mismatch" | "unverified"; reportVersion: string;
  evidenceVersion: string; reportHash?: string; evidenceHash?: string; before: string; after: string;
  reported?: number; observed?: number; tolerance: number; detail?: string; cellId?: string; evidenceExcerpt?: string };
export type ClaimAsset = { text: string; path: string; sha256: string; cell?: { id: string; output?: string } };
const numeric = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/u.source;
const leadingNumber = new RegExp(`^(${numeric})`, "u");
const trailingNumber = new RegExp(String.raw`(?:^|[^\w.])(${numeric})$`, "u");
const reportTypes = new Set(["txt", "md", "tex", "typ"]);

function locateClaim(raw: string, { before, after }: { before: string; after: string },
  message = "The archived excerpt did not identify exactly one number.") {
  const text = raw.replaceAll("\r\n", "\n");
  const needle = before || after;
  const pattern = before ? leadingNumber : trailingNumber;
  let start = -1;
  let found: string | undefined;
  while ((start = text.indexOf(needle, start + 1)) >= 0) {
    const end = start + before.length;
    const context = before ? text.slice(end, end + 120 + after.length)
      : text.slice(Math.max(0, start - 120), start);
    const fragment = pattern.exec(context)?.[1];
    if (!fragment) continue;
    if (before) {
      const rest = context.slice(fragment.length);
      if (after ? !rest.startsWith(after) : /^[\d.eE+-]/u.test(rest)) continue;
    }
    if (found || !Number.isFinite(Number(fragment))) throw new Error(message);
    found = fragment;
  }
  if (!found) throw new Error(message);
  return found;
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
function evaluate(asset: ClaimAsset, measure: Exclude<Claim["measure"], { type: "cell_output" }>): number {
  const ext = artifactExtension(asset.path);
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

export async function reviewClaim(reportVersion: string, input: Claim, load: (id: string, cellOutput?: boolean) => Promise<ClaimAsset>): Promise<ClaimResult> {
  const result: ClaimResult = { label: input.label, status: "unverified", reportVersion, evidenceVersion: input.evidence_version,
    before: input.before, after: input.after, tolerance: input.tolerance ?? 0 };
  try {
    const report = await load(reportVersion);
    result.reportHash = report.sha256;
    if (!reportTypes.has(artifactExtension(report.path))) throw new Error("Report must be text, Markdown, LaTeX or Typst.");
    result.reported = Number(locateClaim(report.text, input));
    const evidence = await load(input.evidence_version, input.measure.type === "cell_output");
    result.evidenceHash = evidence.sha256;
    if (input.measure.type === "cell_output") {
      if (typeof evidence.cell?.output !== "string") throw new Error("This exact artifact version has no captured output from its producing cell.");
      result.cellId = evidence.cell.id;
      const numericText = locateClaim(evidence.cell.output, input.measure, "The producing cell log did not identify exactly one number.");
      result.observed = Number(numericText);
      result.evidenceExcerpt = input.measure.before + numericText + input.measure.after;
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
