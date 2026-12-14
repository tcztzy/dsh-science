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
  return /^sha256:[0-9a-f]{64}$/u.test(version) && attachmentId === version;
}
