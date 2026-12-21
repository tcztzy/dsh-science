import { QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useCallback, useEffect, useReducer, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addImageQuote, figureAttachment, imagePointAt, type ImagePoint, type ImageQuoteConversation, type ImageQuoteInput } from "./image-quote";
import { QuoteComment, observeQuoteLayout, useQuoteDismiss, useQuoteRequest } from "./QuoteComment";
import { artifactSha256, galleryImageName, isArtifactAttachment, readPreviewBlob, sessionFileTarget, type Attachment, type GalleryImage } from "./artifact-open";
import { artifactLinkNodeId, artifactQuoteNodeId, digestId, uuidPattern, matchArtifactLink, matchDisplayedArtifactQuote } from "../src/artifact-reference";
import { readFigureSource } from "../src/figure-source";
import { SavedArtifact, type OpenScience, type RenderFactory } from "./research";
import { registerSlot, registerUserText } from "./slots";
import { loadUntilUnmount } from "./science-api";
import type { TypstClientContext } from "./index";

type Composer = { sessionId: string; inputActions: ImageQuoteInput };
type Pin = { image: HTMLImageElement; src: string; point: ImagePoint; name: string };
const displayedSource = (image: HTMLImageElement) => image.currentSrc || image.src;

function clickedImage(event: globalThis.MouseEvent | MouseEvent) {
  if (event.button === 0 && !event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey &&
      event.target instanceof HTMLImageElement) return event.target;
}

async function prepareFigure({ image, src, name }: Pin) {
  const blob = await readPreviewBlob(src);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const script = readFigureSource(bytes, blob.type === "image/svg+xml" ? "svg" : "png");
  const sha256 = crypto.subtle ? await artifactSha256(bytes) : undefined;
  const version = image.dataset.scienceArtifactVersion;
  const id = version && uuidPattern.test(version) && sha256 && sha256 === image.dataset.scienceArtifactSha256
    ? version : sha256 ? `sha256:${sha256}` : undefined;
  return { file: await figureAttachment(blob, name, image), script, id };
}

type ImageLoader = ((attachment: Attachment) => Promise<string>) & { peek?: (attachment: Attachment) => string | undefined };

interface GalleryProps extends Composer {
  images: readonly GalleryImage[];
  loadImage: ImageLoader;
  align: "start" | "end";
  compact?: boolean;
  thumbnail?: boolean;
  renderFactorySlot: RenderFactory;
}

export function registerImageQuote(ctx: TypstClientContext & { conversation: ImageQuoteConversation }, openScience?: OpenScience): void {
  const galleries = new Set<Pick<GalleryProps, "sessionId" | "images" | "loadImage">>();

  async function openVersion(sessionId: string, version: string, signal: AbortSignal) {
    if (!digestId.test(version)) {
      throw new Error("This version is not linked to a verified DSH attachment.");
    }
    for (const gallery of galleries) {
      if (gallery.sessionId !== sessionId) continue;
      const { images, loadImage } = gallery;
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

  registerUserText(ctx, artifactQuoteNodeId, matchDisplayedArtifactQuote, "science: artifact quote", function SentArtifactQuote({
    node, sessionId, interactive,
  }) {
    const { name, versionId, pins } = node.data;
    const label = `Figure ${name}`;
    const detail = pins.map(pin => `${pin.number}. ${pin.note}`.trim()).join("\n");
    const preview = <QuotePreview text={label} summary={{ label, title: label, detail, body: "" }} />;
    if (interactive && sessionId && versionId && uuidPattern.test(versionId)) {
      return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => openScience?.(sessionId, versionId)}>{preview}</button>;
    }
    return <span data-science-artifact-version={versionId}>{preview}</span>;
  });
  registerUserText(ctx, artifactLinkNodeId, matchArtifactLink, "science: inline artifact version", function InlineArtifactVersion({
    node, sessionId, interactive, renderFactorySlot,
  }) {
    const { versionId } = node.data;
    const [preview, setPreview] = useState<{ url: string; name: string }>();
    const [error, setError] = useState("");
    useEffect(() => {
      if (!interactive || !sessionId || uuidPattern.test(versionId)) return;
      return loadUntilUnmount(
        signal => Promise.resolve().then(() => openVersion(sessionId, versionId, signal)),
        result => setPreview({ url: URL.createObjectURL(result.blob), name: result.name }),
        setError,
      );
    }, [sessionId, versionId, interactive]);
    useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
    if (!interactive || !sessionId) return <span>Figure reference</span>;
    if (openScience && uuidPattern.test(versionId)) return <SavedArtifact key={versionId} session={sessionId}
      version={versionId} open={openScience} renderFactorySlot={renderFactorySlot} />;
    return preview ? renderFactorySlot("conversation.images.content",{images:[{preview}],align:"end",thumbnail:true})
      : <span role="status">{error || "Figure reference"}</span>;
  });
  let dismiss: (() => void) | undefined;

  function useImageQuote({ sessionId, inputActions }: Composer) {
    const [pin, setPin] = useState<Pin>();
    const [note, setNote] = useState("");
    const { pending, setError, reset, run, ...status } = useQuoteRequest(sessionId);
    const [, refresh] = useReducer(value => value + 1, 0);
    const close = useCallback(() => {
      if (dismiss === close) dismiss = undefined;
      reset();
      setPin(undefined);
      setNote("");
    }, [reset]);

    const open = useCallback((image: HTMLImageElement, x: number, y: number, name: string | undefined) => {
      if (!image.complete || !image.naturalWidth || pending.current) return;
      const point = imagePointAt(x, y, image.getBoundingClientRect());
      if (!point) return;
      if (dismiss !== close) dismiss?.();
      dismiss = close;
      const src = displayedSource(image);
      if (pin?.image !== image || pin.src !== src) setNote("");
      setError("");
      setPin({ image, src, point, name: name || "figure" });
    }, [pin, close, pending, setError]);

    useEffect(() => () => {
      if (dismiss === close) dismiss = undefined;
    }, [sessionId, close]);
    const popup = useQuoteDismiss(pin, close);
    useEffect(() => {
      if (!pin) return;
      const { image, src } = pin;
      return observeQuoteLayout([image], refresh, () => displayedSource(image) === src, close);
    }, [pin, close]);

    function quote() {
      if (!pin) return;
      void run(async signal => {
        const { file, script, id } = await prepareFigure(pin);
        if (signal.aborted || !pin.image.isConnected || displayedSource(pin.image) !== pin.src) return;
        const title = pin.image.dataset.scienceArtifactTitle ?? pin.name;
        const recorded = id === pin.image.dataset.scienceArtifactVersion && pin.image.dataset.scienceRecorded === "true";
        addImageQuote(ctx.conversation, inputActions, sessionId, file, script, pin.point, note, title, id, recorded);
        close();
      });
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
            <QuoteComment label="Figure annotation" note={note} onChange={setNote} onSubmit={quote} {...status} />
          </div>
        </div>, pin.image.closest("dialog") ?? document.body,
      );
    }
    return { overlay, open };
  }


  registerSlot(ctx, {
    name: "conversation.input.overlay", id: "science:sidebar-image-quote",
  }, function SidebarImageQuote(props: Composer) {
    const { open, overlay } = useImageQuote(props);
    useEffect(() => {
      const click = (event: globalThis.MouseEvent) => {
        const image = clickedImage(event);
        if (!image) return;
        if (image.dataset.scienceArtifactSession === props.sessionId) {
          return open(image, event.clientX, event.clientY, image.dataset.scienceArtifactName);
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
  }, "science: native sidebar image quotes");

  for (const name of ["conversation.chat.user.images", "conversation.chat.message.images"]) {
    registerSlot(ctx, { name, priority: 90 },
      function ChatImageQuote({ images, loadImage, align, compact, thumbnail, renderFactorySlot, ...composer }: GalleryProps) {
        const { open, overlay } = useImageQuote(composer);
        useEffect(() => {
          const gallery = { sessionId: composer.sessionId, images, loadImage };
          galleries.add(gallery);
          return () => { galleries.delete(gallery); };
        }, [composer.sessionId, images, loadImage]);
        const click = (event: MouseEvent<HTMLDivElement>) => {
          const image = clickedImage(event);
          // The native gallery's lightbox is a portal: its clicks bubble through
          // React to this gallery, but the thumbnail stays inside the DOM wrapper.
          if (image && !event.currentTarget.contains(image)) {
            open(image, event.clientX, event.clientY, galleryImageName(images, displayedSource(image), loadImage.peek));
          }
        };
        return <div style={{ display: "contents" }} onClickCapture={click}>
          {renderFactorySlot("conversation.images.content", { images, loadImage, align, compact, thumbnail })}
          {overlay}
        </div>;
      }, "science: native chat image quotes");
  }
}
