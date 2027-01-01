import { parseFileAddress } from "@deepseek-ai/dsh-util-workspace-path";
import { digestId } from "../src/artifact-reference";
import { LocalizedError } from "./locale";

// Keep literal backslashes in POSIX artifact names. DSH’s address builder normalizes them.
export function sessionFileAddress(sessionId: string, path: string) {
  return "dsh-resource://file/session/" + encodeURIComponent(sessionId) + "/" + path.split("/").map(encodeURIComponent).join("/");
}

export function sessionFileTarget(address: string) {
  const file = parseFileAddress(address);
  if (file?.scope === "session") return { sessionId: file.sessionId, path: file.path };
}

export type Attachment = { attachmentId: string; name?: string };
export type GalleryImage = { attachment: Attachment } | { preview: { url: string; name?: string } };

export function galleryImageName(images: readonly GalleryImage[], src: string, peek?: (attachment: Attachment) => string | undefined) {
  // Two attachments with the same bytes may share a cached URL but have different names.
  const matches = images.length === 1 ? images : images.filter(image =>
    ("attachment" in image ? peek?.(image.attachment) : image.preview.url) === src);
  if (matches.length !== 1) return;
  const image = matches[0];
  return "attachment" in image ? image.attachment.name : image.preview.name;
}

export async function artifactSha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Read only browser-local or DSH-authorized image URLs. */
export async function readPreviewBlob(src: string, signal?: AbortSignal): Promise<Blob> {
  const url = new URL(src, document.baseURI);
  if (url.protocol !== "blob:" && url.protocol !== "data:" && url.origin !== location.origin) {
    throw new LocalizedError("image.unavailable");
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new LocalizedError("image.readFailed");
  return response.blob();
}

export function isArtifactAttachment(version: string, attachmentId: string): boolean {
  return digestId.test(version) && attachmentId === version;
}
