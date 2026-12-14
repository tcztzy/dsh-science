import { z } from "zod";

const titleSchema = z.string().trim().min(1).max(160);
const sha256DigestSchema = z.string().regex(/^sha256:[0-9a-f]{64}$/u);
const canonicalBase64Shape = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u;

export const MAX_TYPST_SOURCE_BYTES = 1024 * 1024;
export const MAX_TYPST_PDF_BYTES = 32 * 1024 * 1024;

export const typstRelativePathSchema = z
  .string()
  .min(1)
  .max(4_096)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !/^[a-z]:[\\/]/iu.test(path) &&
      !path.includes("\\") &&
      !path.includes("\0") &&
      path.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== ".."),
    "Typst paper path must be traversal-free and workspace-relative",
  )
  .refine((path) => /\.(?:typ|typst)$/iu.test(path), "Typst paper path must end in .typ or .typst");

export const previewTypstDocumentRequestSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
});

export const resolveTypstSourceAtPointRequestSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
  pdfRevision: sha256DigestSchema,
  page: z.number().int().positive().max(100_000),
  x: z.number().finite().min(0).max(1),
  y: z.number().finite().min(0).max(1),
});

export const typstPointGeometrySchema = z.strictObject({
  width: z.number().positive().max(1_000_000),
  height: z.number().positive().max(1_000_000),
});

export const locateTypstImageRequestSchema = resolveTypstSourceAtPointRequestSchema.extend({
  geometry: typstPointGeometrySchema,
});

export const locateTypstQuoteRequestSchema = resolveTypstSourceAtPointRequestSchema.extend({
  text: z.string().trim().min(1).max(8000),
  geometry: typstPointGeometrySchema.optional(),
});

export type LocateTypstQuoteRequest = z.input<typeof locateTypstQuoteRequestSchema>;

export const updateTypstSourceRequestSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
  expectedSourceRevision: sha256DigestSchema,
  source: z.string().max(MAX_TYPST_SOURCE_BYTES),
});

export const typstSourceUpdateSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
  title: titleSchema,
  source: z.string().max(MAX_TYPST_SOURCE_BYTES),
  sourceRevision: sha256DigestSchema,
});

export const typstSourceTargetSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
  title: titleSchema,
  source: z.string().max(MAX_TYPST_SOURCE_BYTES),
  sourceRevision: sha256DigestSchema,
  offset: z.number().int().nonnegative().max(MAX_TYPST_SOURCE_BYTES),
});

export const typstDocumentPreviewSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
  title: titleSchema,
  source: z.string().max(MAX_TYPST_SOURCE_BYTES),
  sourceRevision: sha256DigestSchema,
  status: z.enum(["compiling", "ready", "stale", "error", "unavailable"]),
  diagnostics: z.array(z.string().max(4_096)).max(100),
  pdfBase64: z
    .string()
    .max(Math.ceil(MAX_TYPST_PDF_BYTES / 3) * 4)
    .regex(canonicalBase64Shape, "Typst PDF bytes must use canonical base64 shape")
    .nullable(),
  pdfRevision: sha256DigestSchema.nullable(),
  pdfSourceRevision: sha256DigestSchema.nullable(),
  pdfSize: z.number().int().nonnegative().max(MAX_TYPST_PDF_BYTES).nullable(),
  compiledAt: z.number().int().nonnegative().nullable(),
});

export type PreviewTypstDocumentRequest = z.infer<typeof previewTypstDocumentRequestSchema>;
export type ResolveTypstSourceAtPointRequest = z.infer<
  typeof resolveTypstSourceAtPointRequestSchema
>;
export type UpdateTypstSourceRequest = z.infer<typeof updateTypstSourceRequestSchema>;
export type TypstSourceUpdate = z.infer<typeof typstSourceUpdateSchema>;
export type TypstSourceTarget = z.infer<typeof typstSourceTargetSchema>;
export type TypstDocumentPreview = z.infer<typeof typstDocumentPreviewSchema>;
