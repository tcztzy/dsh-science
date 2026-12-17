import { ImageLightbox, QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addImageQuote, figureAttachment, imagePointAt, type ImagePoint, type ImageQuoteConversation, type ImageQuoteInput } from "./image-quote";
import { QuoteComment } from "./QuoteComment";
import { artifactSha256, galleryImageName, isArtifactAttachment, readPreviewBlob, sessionFileTarget, type Attachment, type GalleryImage } from "./artifact-open";
import { artifactLinkNodeId, artifactQuoteNodeId, uuidPattern, matchArtifactLink, matchArtifactQuote, type ArtifactReference } from "../src/artifact-reference";
import { readFigureSource } from "../src/figure-source";
import type { OpenScience } from "./research";
import type { TypstClientContext } from "./index";

type Composer = { sessionId: string; inputActions: ImageQuoteInput };
type Pin = { image: HTMLImageElement; src: string; point: ImagePoint; name: string };

function imageSource(bytes: Uint8Array, mediaType: string): string | undefined {
  if (mediaType === "image/svg+xml") return readFigureSource(bytes, "svg");
  if (mediaType === "image/png" || bytes[0] === 0x89 && bytes[1] === 0x50) return readFigureSource(bytes, "png");
}

async function prepareFigure(pin: Pin): Promise<{ file: File; script?: string; id?: string }> {
  const blob = await readPreviewBlob(pin.src);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const script = imageSource(bytes, blob.type);
  const sha256 = crypto.subtle ? await artifactSha256(bytes) : undefined;
  const version = pin.image.dataset.scienceArtifactVersion;
  const id = version && uuidPattern.test(version) && sha256 && sha256 === pin.image.dataset.scienceArtifactSha256
    ? version : sha256 ? `sha256:${sha256}` : undefined;
  return { file: await figureAttachment(blob, pin.name, pin.image), script, id };
}

function useImageQuote(conversation: ImageQuoteConversation, { sessionId, inputActions }: Composer,
  coordinator: { dismiss?: () => void },
) {
  const [pin, setPin] = useState<Pin>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [, refresh] = useState(0);
  const popup = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const pending = useRef(false);
  const close = useCallback(() => {
    generation.current++;
    if (coordinator.dismiss === close) coordinator.dismiss = undefined;
    pending.current = false;
    setPin(undefined);
    setNote("");
    setError("");
    setBusy(false);
  }, [coordinator]);

  const open = useCallback((image: HTMLImageElement, x: number, y: number, name: string | undefined) => {
    if (!image.complete || !image.naturalWidth || pending.current) return;
    const point = imagePointAt(x, y, image.getBoundingClientRect());
    if (!point) return;
    if (coordinator.dismiss !== close) coordinator.dismiss?.();
    coordinator.dismiss = close;
    const src = image.currentSrc || image.src;
    if (pin?.image !== image || pin.src !== src) setNote("");
    setError("");
    setPin({ image, src, point, name: name || "figure" });
  }, [pin, close, coordinator]);

  useEffect(() => () => {
    generation.current++;
    if (coordinator.dismiss === close) coordinator.dismiss = undefined;
  }, [sessionId, close, coordinator]);
  useEffect(() => {
    if (!pin) return;
    const contextMenu = (event: Event) => {
      if (popup.current?.contains(event.target as Node)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.isComposing) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
    };
    const update = () => {
      if (!pin.image.isConnected || !pin.image.getClientRects().length || (pin.image.currentSrc || pin.image.src) !== pin.src) close();
      else refresh(value => value + 1);
    };
    // Only watch for the clicked preview being removed while the popover is open.
    const mutations = new MutationObserver(() => {
      if (!pin.image.isConnected || !pin.image.getClientRects().length || (pin.image.currentSrc || pin.image.src) !== pin.src) close();
    });
    mutations.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "src"] });
    const size = new ResizeObserver(update);
    size.observe(pin.image);
    window.addEventListener("contextmenu", contextMenu, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      mutations.disconnect();
      size.disconnect();
      window.removeEventListener("contextmenu", contextMenu, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [pin, close]);

  async function quote() {
    if (!pin || pending.current) return;
    const current = generation.current;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const { file, script, id } = await prepareFigure(pin);
      if (generation.current !== current || !pin.image.isConnected || (pin.image.currentSrc || pin.image.src) !== pin.src) return;
      const title = pin.image.dataset.scienceArtifactTitle ?? pin.name;
      addImageQuote(conversation, inputActions, sessionId, file, script, pin.point, note, title, id);
      close();
    } catch (reason) {
      if (generation.current === current) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      if (generation.current === current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }

  let overlay: ReactNode = null;
  if (pin?.image.isConnected) {
    const bounds = pin.image.getBoundingClientRect();
    const x = bounds.left + bounds.width * pin.point.x;
    const y = bounds.top + bounds.height * pin.point.y;
    const width = Math.min(300, window.innerWidth - 16);
    const below = y < window.innerHeight - 100;
    const panelLeft = Math.max(8, Math.min(x + 10, bounds.right - width, window.innerWidth - width - 8));
    const markerVisible = x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight;
    if (markerVisible) overlay = createPortal(
      <div className="dsh-science-image-overlay">
        <span className="dsh-science-image-pin" style={{ left: x, top: y }} aria-hidden="true">1</span>
        <div ref={popup} className="dsh-science-image-popover" data-above={!below}
          style={{ left: panelLeft, top: Math.max(8, y + (below ? 12 : -12)), width }}
          onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
          <QuoteComment label="Figure annotation" note={note} onChange={setNote} onSubmit={() => void quote()} busy={busy} error={error} />
        </div>
      </div>, pin.image.closest("dialog") ?? document.body,
    );
  }
  return { overlay, open };
}

type ImageLoader = ((attachment: Attachment) => Promise<string>) & { peek?: (attachment: Attachment) => string | undefined };

interface GalleryProps extends Composer {
  images: readonly GalleryImage[];
  loadImage: ImageLoader;
  align: "start" | "end";
  compact?: boolean;
  thumbnail?: boolean;
  renderFactorySlot: (name: string, props: object) => ReactNode;
}

export function registerImageQuote(ctx: TypstClientContext & { conversation: ImageQuoteConversation }, openScience?: OpenScience): void {
  type LoadedGallery = { images: GalleryProps["images"]; loadImage: ImageLoader };
  const galleries = new Map<string, Set<LoadedGallery>>();
  const rememberGallery = (sessionId: string, gallery: LoadedGallery) => {
    const set = galleries.get(sessionId) ?? new Set<LoadedGallery>();
    set.add(gallery);
    galleries.set(sessionId, set);
    return () => {
      set.delete(gallery);
      if (!set.size && galleries.get(sessionId) === set) galleries.delete(sessionId);
    };
  };

  async function openVersion(sessionId: string, version: string, signal: AbortSignal) {
    if (!/^sha256:[0-9a-f]{64}$/u.test(version)) {
      throw new Error("This version is not linked to a verified DSH attachment.");
    }
    for (const { images, loadImage } of galleries.get(sessionId) ?? []) {
      for (const image of images) {
        if (!("attachment" in image) || !isArtifactAttachment(version, image.attachment.attachmentId)) continue;
        signal.throwIfAborted();
        const src = await loadImage(image.attachment);
        const blob = await readPreviewBlob(src, signal);
        if (`sha256:${await artifactSha256(new Uint8Array(await blob.arrayBuffer()))}` !== version) {
          throw new Error("The stored image does not match the referenced SHA-256.");
        }
        return { name: image.attachment.name || "Original image", blob };
      }
    }
    throw new Error("This exact image is not in the loaded chat history. Load the original message and try again.");
  }

  ctx.effect(() => ctx.uiConversation.userText.register({
    id: artifactQuoteNodeId, order: -11, match: matchArtifactQuote,
  }), "science: artifact quote recognition");
  ctx.effect(() => ctx.slots.inject("conversation.user.text.node", () => ctx.slots.register({
    name: "conversation.user.text.node", key: artifactQuoteNodeId,
  }, function SentArtifactQuote({ node, sessionId, interactive }: { node: { data: ArtifactReference }; sessionId?: string; interactive?: boolean }) {
    const { name, versionId, overlay, pins } = node.data;
    const label = `Figure ${name}`;
    const detail = pins.map(pin => `${pin.number}. (${(pin.x * 100).toFixed(1)}%, ${(pin.y * 100).toFixed(1)}%)${pin.note ? ` ${pin.note}` : ""}`).join("\n");
    const identity = [versionId && `version_id: ${versionId}`, overlay && `overlay: ${overlay.name} (${overlay.versionId})`].filter(Boolean).join(" · ");
    const preview = <QuotePreview text={label} summary={{ label, title: label, detail, body: identity }} />;
    if (interactive && sessionId && versionId && uuidPattern.test(versionId)) {
      return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => openScience?.(sessionId, versionId)}>{preview}</button>;
    }
    return <span data-science-artifact-version={versionId}>{preview}</span>;
  })), "science: artifact quote display");
  ctx.effect(() => ctx.uiConversation.userText.register({
    id: artifactLinkNodeId, order: -11, match: matchArtifactLink,
  }), "science: inline artifact version recognition");
  ctx.effect(() => ctx.slots.inject("conversation.user.text.node", () => ctx.slots.register({
    name: "conversation.user.text.node", key: artifactLinkNodeId,
  }, function InlineArtifactVersion({ node, sessionId, interactive }: {
    node: { data: { versionId: string } }; sessionId: string; interactive: boolean;
  }) {
    const { versionId } = node.data;
    const [image, setImage] = useState<{ src: string; name: string }>();
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const pending = useRef<AbortController | undefined>(undefined);
    const close = useCallback(() => setImage(undefined), []);
    useEffect(() => () => pending.current?.abort(), [sessionId, versionId]);
    useEffect(() => () => { if (image) URL.revokeObjectURL(image.src); }, [image]);
    const open = async () => {
      if (pending.current) return;
      if (openScience?.(sessionId, versionId)) return;
      const controller = new AbortController();
      pending.current = controller;
      setLoading(true);
      setError("");
      try {
        const result = await openVersion(sessionId, versionId, controller.signal);
        if (!controller.signal.aborted) setImage({ src: URL.createObjectURL(result.blob), name: result.name });
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
      } finally {
        pending.current = undefined;
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    const canOpen = interactive && sessionId;
    const code = <code data-science-artifact-ref={versionId} title={versionId}>{`{{artifact:${versionId}}}`}</code>;
    return <span>{canOpen ? <button type="button" disabled={loading} onClick={() => void open()}>{code}</button> : code}
      {error && <span role="status"> {error}</span>}
      {image && <ImageLightbox src={image.src} alt={image.name} onClose={close}
        labels={{ dialog: "Artifact image version", close: "Close image preview" }} />}
    </span>;
  })), "science: inline artifact version display");
  const coordinator: { dismiss?: () => void } = {};
  ctx.effect(() => ctx.slots.inject("conversation.input.overlay", () => ctx.slots.register({
    name: "conversation.input.overlay", id: "science:sidebar-image-quote",
  }, function SidebarImageQuote(props: Composer) {
    const { open, overlay } = useImageQuote(ctx.conversation, props, coordinator);
    useEffect(() => {
      const click = (event: globalThis.MouseEvent) => {
        const image = event.target;
        if (event.button !== 0 || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
          !(image instanceof HTMLImageElement)) return;
        if (image.dataset.scienceArtifactSession === props.sessionId) {
          open(image, event.clientX, event.clientY, image.dataset.scienceArtifactName);
          return;
        }
        const sidebar = image.closest<HTMLElement>("[data-sidebar-right-session]");
        if (!image.closest("[data-image-preview]") || sidebar?.dataset.sidebarRightSession !== props.sessionId) return;
        const address = image.closest<HTMLElement>("[data-textpreview-url]")?.dataset.textpreviewUrl;
        const target = sessionFileTarget(address ?? "");
        if (target && target.sessionId !== props.sessionId) return;
        open(image, event.clientX, event.clientY, target?.path.split("/").at(-1));
      };
      document.addEventListener("click", click, true);
      return () => document.removeEventListener("click", click, true);
    }, [open, props.sessionId]);
    return overlay;
  })), "science: native sidebar image quotes");

  for (const name of ["conversation.chat.user.images", "conversation.chat.message.images"]) {
    ctx.effect(() => ctx.slots.inject(name, () => ctx.slots.register({ name, priority: 90 },
      function ChatImageQuote({ images, loadImage, align, compact, thumbnail, renderFactorySlot, ...composer }: GalleryProps) {
        const { open, overlay } = useImageQuote(ctx.conversation, composer, coordinator);
        useEffect(() => rememberGallery(composer.sessionId, { images, loadImage }), [composer.sessionId, images, loadImage]);
        const click = (event: MouseEvent<HTMLDivElement>) => {
          const image = event.target;
          // The native gallery's lightbox is a portal: its clicks bubble through
          // React to this gallery, but the thumbnail stays inside the DOM wrapper.
          if (event.button === 0 && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
            image instanceof HTMLImageElement && !event.currentTarget.contains(image)) {
            open(image, event.clientX, event.clientY, galleryImageName(images, image.currentSrc || image.src, loadImage.peek));
          }
        };
        return <div style={{ display: "contents" }} onClickCapture={click}>
          {renderFactorySlot("conversation.images.content", { images, loadImage, align, compact, thumbnail })}
          {overlay}
        </div>;
      })), "science: native chat image quotes");
  }
}
