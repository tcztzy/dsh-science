import { markdownLabel, markdownPath } from "./typst-quote-link";
import { artifactVersionToken, formatArtifactReference } from "../src/artifact-reference";
import { LocalizedError } from "./locale";

export type ImagePoint = { x: number; y: number };

export function imagePointAt(x: number, y: number, bounds: Pick<DOMRect, "left" | "top" | "width" | "height">): ImagePoint | undefined {
  if (!bounds.width || !bounds.height) return;
  const point = { x: (x - bounds.left) / bounds.width, y: (y - bounds.top) / bounds.height };
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 ? point : undefined;
}

export function imageQuoteText(path: string | undefined, point: ImagePoint, note: string, figureName: string, figureId?: string, mediaType = "image/png", recorded = false, number = 1): string {
  const reference = formatArtifactReference({
    name: figureName, versionId: figureId, mediaType,
    pins: [{ number, ...point, note: note.trim() }],
  });
  const identity = figureId ? `\n\n${artifactVersionToken(figureId)}` : "";
  const source = path ? `Plot source: [${markdownLabel(path)}](./${markdownPath(path)}).`
    : recorded ? "Plot source: recorded kernel cell." : "Plot source not recorded.";
  return `${reference}${identity}\n\n${source}`;
}

// DSH accepts these formats as visual attachments, not SVG.
export async function figureAttachment(blob: Blob, name: string, image: HTMLImageElement): Promise<File> {
  const extension = /^image\/(png|jpeg|webp|gif)$/u.exec(blob.type)?.[1];
  const stem = name.replace(/\.(?:svg|png|jpe?g|webp|gif|avif|bmp|ico|tiff?)$/iu, "");
  if (extension) return new File([blob], stem + "." + (extension === "jpeg" ? "jpg" : extension), { type: blob.type });

  // Keep the same framing and draw no markers or text.
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new LocalizedError("imageAttachment.renderingFailed");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(png => png
    ? resolve(new File([png], stem + ".png", { type: "image/png" }))
    : reject(new LocalizedError("imageAttachment.encodingFailed")), "image/png"));
}

export interface ImageQuoteConversation {
  createDrafts(sessionId: string, files: readonly File[]): readonly { id: string }[];
  releaseDraftAttachment(id: string): void;
}
