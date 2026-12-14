import { z } from "zod";
import { matchArtifactQuote } from "./artifact-reference.js";
import { checksum } from "./capsule.js";

export const claudeUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const hex = /^[0-9a-f]{64}$/u;
const message = z.object({ role: z.enum(["user","assistant"]), text: z.string().max(32_768), index: z.number().int().nonnegative() });
const entry = z.object({
  versionId: z.string().regex(claudeUuid), seriesId: z.string().regex(claudeUuid),
  versionNumber: z.number().int().positive(), name: z.string().min(1).max(225),
  file: z.string().min(1).max(1024), sha256: z.string().regex(hex),
  bytes: z.number().int().positive().max(16 * 1024 * 1024),
  createdAt: z.iso.datetime().optional(), language: z.string().max(50).optional(),
  reconstructedCode: z.string().max(128 * 1024).optional(),
});
export const claudeBundle = z.object({ format: z.literal("claude-science-local-v1"),
  session: z.string().regex(claudeUuid), versions: z.array(entry).max(60),
  messages: z.array(message).max(200),
}).superRefine((value, ctx) => {
  const ids = new Set<string>(), numbers = new Set<string>();
  for (const v of value.versions) {
    const n = v.seriesId + ":" + v.versionNumber;
    if (ids.has(v.versionId) || numbers.has(n)) ctx.addIssue({ code: "custom", message: "Duplicate Claude artifact version." });
    ids.add(v.versionId); numbers.add(n);
  }
});
export type ClaudeBundle = z.infer<typeof claudeBundle>;
export type ClaudeMessage = z.infer<typeof message>;
export type ClaudeOrigin = { provider: "claude-science"; versionId: string; seriesId: string; versionNumber: number; session: string };
export function localClaudeId(version: string) {
  if (!claudeUuid.test(version)) throw new Error("Invalid Claude Science version ID.");
  return "dshv_" + checksum(Buffer.from("claude-science:" + version)).slice(0,32);
}

export function versionMessages(messages: readonly ClaudeMessage[], version: string) {
  const plain = `{{artifact:${version}}}`;
  return messages.filter(m => {
    if (m.text.includes(plain)) return true;
    let from = 0;
    for (let match; (match = matchArtifactQuote(m.text, from)); from = match.end) {
      // Overlay and original are different versions. Never fall back to the other.
      if (match.data.versionId === version || match.data.overlay?.versionId === version) return true;
    }
    return false;
  });
}
