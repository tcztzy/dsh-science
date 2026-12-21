import { digestId } from "../src/artifact-reference";

const SESSION_FILE_PREFIX = "dsh-resource://file/session/";

export function sessionFileAddress(sessionId: string, path: string) {
  return SESSION_FILE_PREFIX + encodeURIComponent(sessionId) + "/" + path.split("/").map(encodeURIComponent).join("/");
}

export function sessionFileTarget(address: string) {
  try {
    if (!address.startsWith(SESSION_FILE_PREFIX)) return undefined;
    const end = address.search(/[?#]/u);
    const [owner, ...segments] = address
      .slice(SESSION_FILE_PREFIX.length, end === -1 ? undefined : end)
      .split("/");
    if (!owner || segments.length === 0) return undefined;
    const path = segments.map((segment) => decodeURIComponent(segment)).join("/");
    return { sessionId: decodeURIComponent(owner), path };
  } catch {
    // A malformed escape is not a file this tab can open.
    return undefined;
  }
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
    throw new Error("The image is not available through DSH.");
  }
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Could not read the image.");
  return response.blob();
}

export function isArtifactAttachment(version: string, attachmentId: string): boolean {
  return digestId.test(version) && attachmentId === version;
}
