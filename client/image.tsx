import { useT, errorText, LocalizedError, type DisplayError } from "./locale";
import { QuotePreview } from "@deepseek-ai/dsh-client-ui-primitives";
import { useCallback, useEffect, useReducer, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { figureAttachment, imagePointAt, imageQuoteText, type ImagePoint, type ImageQuoteConversation } from "./image-quote";
import { QuoteComment, observeQuoteLayout, useQuoteDismiss, useQuoteRequest } from "./QuoteComment";
import { artifactSha256, galleryImageName, isArtifactAttachment, readPreviewBlob, sessionFileTarget, type Attachment, type GalleryImage } from "./artifact-open";
import { artifactLinkNodeId, artifactQuoteNodeId, uuidPattern, matchArtifactLink, matchDisplayedArtifactQuote } from "../src/artifact-reference";
import { readFigureSource } from "../src/figure-source";
import { SavedArtifact, type OpenScience, type RenderFactory } from "./research";
import { registerSlot, registerUserText, type ClientContext } from "./slots";
import { nextNumber, useAnnotations, type Annotation } from "./annotations";
import { loadUntilUnmount } from "./science-api";

type Composer = { sessionId: string };
type ImageLocation = { point: ImagePoint; title: string; filename: string; script?: string; recorded: boolean; mediaType: string; address?: string };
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

export function registerImageQuote(ctx: ClientContext & { conversation: ImageQuoteConversation }, openScience: OpenScience): void {
  const galleries = new Set<Pick<GalleryProps, "sessionId" | "images" | "loadImage">>();

  async function openVersion(sessionId: string, version: string, signal: AbortSignal) {
    for (const gallery of galleries) {
      if (gallery.sessionId !== sessionId) continue;
      const { images, loadImage } = gallery;
      for (const image of images) {
        if (!("attachment" in image) || !isArtifactAttachment(version, image.attachment.attachmentId)) continue;
        signal.throwIfAborted();
        const src = await loadImage(image.attachment);
        const blob = await readPreviewBlob(src, signal);
        if (`sha256:${await artifactSha256(new Uint8Array(await blob.arrayBuffer()))}` !== version) {
          throw new LocalizedError("image.checksumMismatch");
        }
        // DSH owns this URL for the lifetime of the session.
        return { name: image.attachment.name, url: src };
      }
    }
    throw new LocalizedError("image.notInChatHistory");
  }

  registerUserText(ctx, artifactQuoteNodeId, matchDisplayedArtifactQuote, function SentArtifactQuote({
    node, sessionId, interactive,
  }) {
    const t = useT();
    const { name, versionId, pins } = node.data;
    const label = t("figure.name", { name });
    const detail = pins.map(pin => `${pin.number}. ${pin.note}`.trim()).join("\n");
    const preview = <QuotePreview text={label} summary={{ label, title: label, detail, body: "" }} />;
    if (interactive && sessionId && versionId && uuidPattern.test(versionId)) {
      return <button type="button" className="dsh-science-typst-sent-quote" onClick={() => openScience(sessionId, versionId)}>{preview}</button>;
    }
    return <span data-science-artifact-version={versionId}>{preview}</span>;
  });
  registerUserText(ctx, artifactLinkNodeId, matchArtifactLink, function InlineArtifactVersion({
    node, sessionId, interactive, renderFactorySlot,
  }) {
    const t = useT();
    const { versionId } = node.data;
    const [preview, setPreview] = useState<{ url: string; name?: string }>();
    const [error, setError] = useState<DisplayError>("");
    useEffect(() => {
      if (!interactive || !sessionId || uuidPattern.test(versionId)) return;
      // Wait for the galleries in this render to register their attachments.
      return loadUntilUnmount(signal => Promise.resolve().then(() => openVersion(sessionId, versionId, signal)), setPreview, setError);
    }, [sessionId, versionId, interactive]);
    if (!interactive || !sessionId) return <span>{t("figure.reference")}</span>;
    if (uuidPattern.test(versionId)) return <SavedArtifact key={versionId} session={sessionId}
      version={versionId} open={openScience} renderFactorySlot={renderFactorySlot} />;
    return preview ? renderFactorySlot("conversation.images.content",{images:[{preview}],align:"end",thumbnail:true})
      : <span role="status">{error ? errorText(t, error) : t("figure.reference")}</span>;
  });

  function useImageQuote({ sessionId }: Composer) {
    const t = useT();
    const draft = useAnnotations(sessionId);
    const { edit } = draft;
    const [pin, setPin] = useState<Pin>();
    const [note, setNote] = useState("");
    const [active, setActive] = useState<Annotation>();
    const [surfaces, setSurfaces] = useState<{ image: HTMLImageElement; src: string; target: string }[]>([]);
    const preparedImage = useRef<{src:string; image:HTMLImageElement; result:Awaited<ReturnType<typeof prepareFigure>>} | null>(null);
    const identities = useRef(new WeakMap<HTMLImageElement, { src: string; target: string }>());
    const { pending, setError, reset, run, ...status } = useQuoteRequest(sessionId);
    const [, refresh] = useReducer(value => value + 1, 0);
    const close = useCallback((reason?: "superseded") => {
      reset();
      setPin(undefined);
      setActive(undefined);
      setNote("");
      if (reason !== "superseded") edit();
    }, [reset, edit]);

    const open = useCallback((image: HTMLImageElement, x: number, y: number, name: string | undefined) => {
      if (!image.complete || !image.naturalWidth || pending.current) return;
      const point = imagePointAt(x, y, image.getBoundingClientRect());
      if (!point) return;
      const src = displayedSource(image);
      if (pin?.image !== image || pin.src !== src) {
        setNote("");
        setActive(undefined);
        edit();
      }
      setError("");
      setPin({ image, src, point, name: name || "figure" });
    }, [pin, pending, setError, edit]);

    useEffect(() => {
      if (!draft.notes.some(entry => entry.kind === "image")) {
        setSurfaces([]);
        preparedImage.current = null;
        return;
      }
      let disposed = false;
      let queued = false;
      async function scan() {
        queued = false;
        const found: typeof surfaces = [];
        for (const image of document.querySelectorAll<HTMLImageElement>("img[data-science-artifact-session], [data-image-preview] img, dialog img")) {
          if (!image.complete || !image.naturalWidth || !image.getClientRects().length) continue;
          const owner = image.closest<HTMLElement>("[data-sidebar-right-session]");
          if (owner && owner.dataset.sidebarRightSession !== sessionId) continue;
          const src = displayedSource(image);
          if (!owner && image.dataset.scienceArtifactSession !== sessionId && ![...galleries].some(gallery =>
            gallery.sessionId === sessionId && gallery.images.some(item => ("attachment" in item ? gallery.loadImage.peek?.(item.attachment) : item.preview.url) === src))) continue;
          let identity = identities.current.get(image);
          if (!identity || identity.src !== src) {
            try {
              const blob = await readPreviewBlob(src);
              const digest = await artifactSha256(new Uint8Array(await blob.arrayBuffer()));
              const version = image.dataset.scienceArtifactVersion;
              identity = { src, target: "image:" + (version && uuidPattern.test(version) && digest === image.dataset.scienceArtifactSha256 ? version : `sha256:${digest}`) };
              identities.current.set(image, identity);
            } catch { continue; }
          }
          if (draft.notes.some(entry => entry.kind === "image" && entry.target === identity.target)) found.push({ image, ...identity });
        }
        if (!disposed) setSurfaces(previous => previous.length === found.length &&
          previous.every((item,index) => item.image === found[index].image && item.src === found[index].src && item.target === found[index].target)
          ? previous : found);
      }
      const schedule = () => { if (!queued) { queued = true; queueMicrotask(() => { if (!disposed) void scan(); }); } };
      const observer = new MutationObserver(records => {
        if (records.some(record => !(record.target instanceof Element) || !record.target.closest(".dsh-science-image-overlay, .dsh-science-image-pin"))) schedule();
      });
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "hidden", "style", "class"] });
      document.addEventListener("load", schedule, true);
      schedule();
      return () => { disposed = true; observer.disconnect(); document.removeEventListener("load", schedule, true); };
    }, [sessionId, draft.notes]);

    useEffect(() => {
      const update = () => refresh();
      window.addEventListener("scroll", update, true);
      window.addEventListener("resize", update);
      const observer = new ResizeObserver(update);
      for (const surface of surfaces) observer.observe(surface.image);
      return () => { observer.disconnect(); window.removeEventListener("scroll", update, true); window.removeEventListener("resize", update); };
    }, [surfaces]);

    useEffect(() => {
      if (active && !draft.notes.some(item => item.id === active.id)) { close(); return; }
      const entry = draft.notes.find(item => item.id === draft.editing && item.kind === "image");
      if (!entry || entry.id === active?.id) return;
      const surface = surfaces.find(item => item.target === entry.target && item.image.isConnected);
      if (!surface) return;
      const location = entry.location as ImageLocation;
      setActive(entry);
      setNote(entry.note);
      setPin({ image: surface.image, src: surface.src, name: location.title, point: location.point });
    }, [draft.editing, draft.notes, surfaces, active, sessionId, close]);

    const popup = useQuoteDismiss(pin, close);
    useEffect(() => {
      if (!pin) return;
      return observeQuoteLayout([pin.image], refresh, () => displayedSource(pin.image) === pin.src, close);
    }, [pin, close]);

    function quote() {
      if (!pin) return;
      void run(async signal => {
        const cached = preparedImage.current;
        const prepared = cached?.src === pin.src && cached.image === pin.image ? cached.result : await prepareFigure(pin);
        if (signal.aborted || !pin.image.isConnected || displayedSource(pin.image) !== pin.src) return;
        if (!prepared.id) throw new LocalizedError("image.verificationFailed");
        preparedImage.current = {src:pin.src,image:pin.image,result:prepared};
        const target = `image:${prepared.id}`;
        if (active && active.target !== target) throw new LocalizedError("image.revisionChanged");
        const title = pin.image.dataset.scienceArtifactTitle ?? pin.name;
        const recorded = prepared.id === pin.image.dataset.scienceArtifactVersion && pin.image.dataset.scienceRecorded === "true";
        const number = active?.number ?? nextNumber(draft.notes, target);
        const location: ImageLocation = { point: pin.point, title, filename: prepared.file.name, script: prepared.script, recorded, mediaType: prepared.file.type, address: pin.image.closest<HTMLElement>("[data-textpreview-url]")?.dataset.textpreviewUrl };
        draft.save({ id: active?.id ?? crypto.randomUUID(), kind: "image", target, number, note,
          label: t("figure.name", { name: prepared.script ?? title }),
          text: imageQuoteText(prepared.script, pin.point, note, prepared.file.name, prepared.id, prepared.file.type, recorded, number),
          location }, prepared.file);
        close();
      });
    }

    const markers = surfaces.flatMap(surface => {
      const bounds = surface.image.getBoundingClientRect();
      const entries = draft.notes.filter(entry => entry.kind === "image" && entry.target === surface.target);
      const positioned: { x: number; y: number }[] = [];
      return entries.map(entry => {
        const point = (entry.location as ImageLocation).point;
        const x = bounds.left + bounds.width * point.x;
        let y = bounds.top + bounds.height * point.y;
        while (positioned.some(other => Math.abs(other.x - x) < 22 && Math.abs(other.y - y) < 22)) y += 24;
        positioned.push({ x, y });
        return createPortal(<button type="button" key={entry.id} className="dsh-science-image-pin"
          aria-label={t("figure.annotationWithNote", { number: entry.number, note: entry.note })} style={{ position: "fixed", zIndex: 2147483646, left: x, top: y, pointerEvents: "auto", cursor: "grab", touchAction: "none" }}
          onPointerDown={event => {
            if (event.button !== 0) return;
            event.preventDefault(); event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            if (active?.id !== entry.id) { setActive(entry); setNote(entry.note); }
            setPin({ image: surface.image, src: surface.src, name: (entry.location as ImageLocation).title, point });
            edit(entry.id);
          }}
          onPointerMove={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            const moved = imagePointAt(event.clientX, event.clientY, surface.image.getBoundingClientRect());
            if (moved) setPin(current => current && { ...current, point: moved });
          }}
          onPointerUp={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }}
          onClick={event => { event.preventDefault(); event.stopPropagation(); edit(entry.id); }}>{entry.number}</button>, surface.image.closest("dialog") ?? document.body);
      });
    });
    let editor: ReactNode = null;
    if (pin?.image.isConnected) {
      const bounds = pin.image.getBoundingClientRect();
      const x = bounds.left + bounds.width * pin.point.x;
      const y = bounds.top + bounds.height * pin.point.y;
      const width = Math.min(300, window.innerWidth - 16);
      const below = y < window.innerHeight - 100;
      const panelLeft = Math.max(8, Math.min(x + 10, bounds.right - width, window.innerWidth - width - 8));
      editor = createPortal(<div className="dsh-science-image-overlay">
        <span className="dsh-science-image-pin" style={{ position: "fixed", left: x, top: y }} aria-hidden="true">{active?.number ?? "+"}</span>
        <div ref={popup} className="dsh-science-image-popover" data-above={!below}
          style={{ left: panelLeft, top: Math.max(8, y + (below ? 12 : -12)), width }}
          onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()}>
          <QuoteComment label={t("figure.annotation")} note={note} onChange={setNote} onSubmit={quote}
            onCancel={close} onDelete={active ? () => { draft.remove(active.id); close(); } : undefined} {...status} />
        </div></div>, pin.image.closest("dialog") ?? document.body);
    }
    return { overlay: <>{markers}{editor}</>, open };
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
      const galleryClick = (event: Event) => { const detail = (event as CustomEvent<{ sessionId: string; image: HTMLImageElement; x: number; y: number; name?: string }>).detail; if (detail.sessionId === props.sessionId) open(detail.image, detail.x, detail.y, detail.name); };
      document.addEventListener("science:image-quote", galleryClick);
      document.addEventListener("click", click, true);
      return () => { document.removeEventListener("click", click, true); document.removeEventListener("science:image-quote", galleryClick); };
    }, [open, props.sessionId]);
    return overlay;
  });

  for (const name of ["conversation.chat.user.images", "conversation.chat.message.images"]) {
    registerSlot(ctx, { name, priority: 90 },
      function ChatImageQuote({ images, loadImage, align, compact, thumbnail, renderFactorySlot, ...composer }: GalleryProps) {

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
            document.dispatchEvent(new CustomEvent("science:image-quote", { detail: { sessionId: composer.sessionId, image, x: event.clientX, y: event.clientY, name: galleryImageName(images, displayedSource(image), loadImage.peek) } }));
          }
        };
        return <div style={{ display: "contents" }} onClickCapture={click}>
          {renderFactorySlot("conversation.images.content", { images, loadImage, align, compact, thumbnail })}
        </div>;
      });
  }
}
