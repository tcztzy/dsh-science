import type { InsertTypstQuote } from "./TypstFilePane";

import { artifactVersionToken, formatArtifactReference } from "../src/artifact-reference";

export type ImagePoint = { x: number; y: number };

export function imagePointAt(x: number, y: number, bounds: Pick<DOMRect, "left" | "top" | "width" | "height">): ImagePoint | undefined {
  if (!bounds.width || !bounds.height) return;
  const point = { x: (x - bounds.left) / bounds.width, y: (y - bounds.top) / bounds.height };
  return point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1 ? point : undefined;
}

export function imageQuoteText(path: string | undefined, point: ImagePoint, note: string, figureName: string, figureId?: string, mediaType = "image/png", recorded = false): string {
  const label = (path ?? "").replace(/[\\`*_[\]<>!&]/gu, "\\$&");
  const href = (path ?? "").split("/").map(part => encodeURIComponent(part)
    .replace(/[!'()*]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
  const reference = formatArtifactReference({
    name: figureName, versionId: figureId, mediaType,
    pins: [{ number: 1, ...point, note: note.trim() }],
  });
  const identity = figureId ? `\n\n${artifactVersionToken(figureId)}` : "";
  const source = path ? `Plot source: [${label}](./${href}).` : recorded ? "Plot source: recorded kernel cell." : "Plot source not recorded.";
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
  if (!ctx) throw new Error("Could not render the image as PNG.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(png => png
    ? resolve(new File([png], stem + ".png", { type: "image/png" }))
    : reject(new Error("Could not encode the image as PNG.")), "image/png"));
}

export interface ImageQuoteInput {
  addAttachments(ids: readonly string[]): boolean;
  removeAttachment(id: string): boolean;
  insertQuote: InsertTypstQuote;
}

export interface ImageQuoteConversation {
  createDrafts(sessionId: string, files: readonly File[]): readonly { id: string }[];
  releaseDraftAttachment(id: string): void;
}

export function addImageQuote(
  conversation: ImageQuoteConversation, input: ImageQuoteInput,
  sessionId: string, file: File, script: string | undefined, point: ImagePoint, note: string, displayName: string, figureId?: string, recorded = false,
): void {
  const ids = conversation.createDrafts(sessionId, [file]).map(draft => draft.id);
  if (ids.length !== 1) {
    for (const id of ids) conversation.releaseDraftAttachment(id);
    throw new Error("DSH could not prepare the image attachment.");
  }
  if (!input.addAttachments(ids)) {
    for (const id of ids) conversation.releaseDraftAttachment(id);
    throw new Error("The DSH input is busy. Try again when the draft is editable.");
  }
  const label = `Figure pin 1 · ${script ?? displayName}`;
  if (!input.insertQuote(imageQuoteText(script, point, note, file.name, figureId, file.type, recorded), {
    label, title: label, ...(note.trim() ? { detail: note.trim() } : {}), body: "",
  })) {
    for (const id of ids) {
      if (input.removeAttachment(id)) conversation.releaseDraftAttachment(id);
    }
    throw new Error("DSH could not add the figure quote. Try again when the draft is editable.");
  }
}
