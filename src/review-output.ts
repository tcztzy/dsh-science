import { z } from "zod";
import type { Call } from "./kernel-tools.js";
import type { ResearchStore } from "./research.js";
import { parameters, stringType, textOutput } from "./research-tools.js";

const operations = ["sum", "product", "mean", "median", "min", "max", "difference", "ratio", "sample_variance", "sample_sd"] as const;
const calculation = z.object({
  operation: z.enum(operations),
  values: z.array(z.number().finite()).min(1),
}).strict();
const publication = z.object({
  name: z.string().min(1).refine(name => !/[\\/]/u.test(name) && name.split("").every(char => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127) && !/^\.+$/u.test(name), "Use a file name without directories."),
  title: z.string().min(1).optional(),
  content: z.string().min(1),
}).strict();

async function publish(store: ResearchStore, id: string, args: z.infer<typeof publication>) {
  const record = await store.writeVersion(id, {path: args.name, title: args.title ?? args.name, bytes: Buffer.from(args.content)});
  return {id: record.id, title: record.title, path: record.asset.path, sha256: record.asset.sha256,
    artifact_id: record.series?.id ?? record.id, version_number: record.series?.number ?? 1};
}

export function publishReport(store: ResearchStore, id: string, text: string) {
  return publish(store, id, publication.parse({name: "review-report.md", title: "Review report", content: text}));
}

/** Trusted host publication; no model code or workspace file is executed or read. */
export function reviewOutputs(store: ResearchStore, id: string) {
  function check(call: Call) {
    call.signal.throwIfAborted();
    if (call.agent?.session.id !== id) throw new Error("Review output belongs to a different session.");
  }
  return [{
    name: "review_calculate",
    description: "Independently recompute basic arithmetic or summary statistics on supplied finite numbers. Difference and ratio require two values; variance and standard deviation use the sample denominator n−1. Executes no code and accesses no files.",
    parameters: parameters({operation: {enum: operations}, values: {type: "array", minItems: 1, items: {type: "number"}}}, ["operation", "values"]),
    output: textOutput,
    async execute(args: unknown, call: Call) {
      check(call);
      const {operation, values} = calculation.parse(args);
      if ((operation === "difference" || operation === "ratio") && values.length !== 2) throw new Error("Difference and ratio require exactly two values.");
      if ((operation === "sample_variance" || operation === "sample_sd") && values.length < 2) throw new Error("Sample statistics require at least two values.");
      const sum = values.reduce((total, value) => total + value, 0);
      let result: number;
      switch (operation) {
        case "sum": result = sum; break;
        case "product": result = values.reduce((total, value) => total * value, 1); break;
        case "mean": result = sum / values.length; break;
        case "min": result = values.reduce((a, b) => Math.min(a, b)); break;
        case "max": result = values.reduce((a, b) => Math.max(a, b)); break;
        case "median": {
          const sorted = values.toSorted((a, b) => a - b), middle = Math.floor(sorted.length / 2);
          result = sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
          break;
        }
        case "difference": result = values[0]! - values[1]!; break;
        case "ratio": result = values[0]! / values[1]!; break;
        case "sample_variance":
        case "sample_sd": {
          const mean = sum / values.length;
          const variance = values.reduce((total, value) => total + (value - mean) ** 2, 0) / (values.length - 1);
          result = operation === "sample_sd" ? Math.sqrt(variance) : variance;
        }
      }
      if (!Number.isFinite(result)) throw new Error("Calculation has no finite result.");
      return {text: JSON.stringify({operation, count: values.length, result})};
    },
  }, {
    name: "review_publish",
    description: "Publish review text, SVG chart, source code, data or report from supplied text as an ordinary artifact owned by this Review Session. The host archives the bytes; no code is executed and no workspace file is read.",
    parameters: parameters({name: stringType, title: stringType, content: stringType}, ["name", "content"]),
    output: {
      schema: {type: "object", properties: {id: stringType, title: stringType, path: stringType, sha256: stringType, artifact_id: stringType, version_number: {type: "integer"}},
        required: ["id", "title", "path", "sha256", "artifact_id", "version_number"]},
      render: (_: unknown, value: {id: string; title: string}) => [{type: "text" as const, text: `Published ${value.title} as {{artifact:${value.id}}}.`}],
      presentationMeta: (_: unknown, value: {id: string}) => ({versions: [value.id]}),
    },
    async execute(args: unknown, call: Call) {
      check(call);
      return publish(store, id, publication.parse(args));
    },
  }] as const;
}
