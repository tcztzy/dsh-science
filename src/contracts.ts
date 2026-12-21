import { z } from "zod";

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
      !/^[a-z]:\//iu.test(path) &&
      !path.includes("\\") &&
      !path.includes("\0") &&
      path.split("/").every((segment) => segment.length > 0 && segment !== "." && segment !== ".."),
    "Typst paper path must be traversal-free and workspace-relative",
  )
  .refine((path) => /\.(?:typ|typst)$/iu.test(path), "Typst paper path must end in .typ or .typst");

export const previewTypstDocumentRequestSchema = z.strictObject({
  relativePath: typstRelativePathSchema,
});

const coordinate = z.number().finite().min(0).max(1);
const dimension = z.number().positive().max(1_000_000);

export const resolveTypstSourceAtPointRequestSchema = previewTypstDocumentRequestSchema.extend({
  pdfRevision: sha256DigestSchema,
  page: z.number().int().positive().max(100_000),
  x: coordinate,
  y: coordinate,
});

export const typstPointGeometrySchema = z.strictObject({
  width: dimension,
  height: dimension,
});

export const locateTypstImageRequestSchema = resolveTypstSourceAtPointRequestSchema.extend({
  geometry: typstPointGeometrySchema,
});

export const locateTypstQuoteRequestSchema = resolveTypstSourceAtPointRequestSchema.extend({
  text: z.string().trim().min(1).max(8000),
  geometry: typstPointGeometrySchema.optional(),
});

export type LocateTypstImageRequest = z.infer<typeof locateTypstImageRequestSchema>;
export type LocateTypstQuoteRequest = z.input<typeof locateTypstQuoteRequestSchema>;

const source = z.string().max(MAX_TYPST_SOURCE_BYTES);

export const updateTypstSourceRequestSchema = previewTypstDocumentRequestSchema.extend({
  expectedSourceRevision: sha256DigestSchema,
  source,
});

export const typstSourceUpdateSchema = previewTypstDocumentRequestSchema.extend({
  title: z.string().trim().min(1).max(160),
  source,
  sourceRevision: sha256DigestSchema,
});

export const typstSourceTargetSchema = typstSourceUpdateSchema.extend({
  offset: z.number().int().nonnegative().max(MAX_TYPST_SOURCE_BYTES),
});

export const typstDocumentPreviewSchema = typstSourceUpdateSchema.extend({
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
