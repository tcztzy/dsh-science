import { localized, useT, displayError, errorText, type DisplayError } from "./locale";
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { QuoteComment, useQuoteDismiss } from "./QuoteComment";
import { pageLocations, PdfAnnotations, PdfComment, pdfLocation, readPdfSelection, trackSelection, type PdfSelection } from "./pdf-selection";
import { artifactSha256, sessionFileTarget } from "./artifact-open";
import { delegateSlot, type DocumentBodyProps, type ClientContext } from "./slots";
import { nextNumber, useAnnotations, type Annotation } from "./annotations";

export function officeQuoteText(path: string, locations: string[], selected: string, note: string) {
  const comment = note.trim();
  const format = /\.pptx?$/iu.test(path) ? "PowerPoint presentation" : /\.pdf$/iu.test(path) ? "PDF document" : "Word document";
  return [format + ": " + path, ...locations.map(loc => loc + " (from top left)"),
    "Selected text: " + selected, ...(comment ? ["Comment: " + comment] : [])].join("\n");
}

/** Retain the native PDF view and derive annotations from this session's editable draft. */
export function DocumentPdfAnnotations({ sessionId, path, address, data, children }: {
  sessionId:string; path:string; address:string; data:Uint8Array<ArrayBuffer>; children:ReactNode;
}) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const {notes,editing,edit,save,remove} = useAnnotations(sessionId);
  const [fingerprint,setFingerprint] = useState<{data:Uint8Array<ArrayBuffer>;revision:string}>();
  const revision = fingerprint?.data === data ? fingerprint.revision : "";
  const [storedSelection,setSelected] = useState<PdfSelection & {revision:string}>();
  const [active,setActive] = useState<Annotation>();
  const selected = storedSelection?.revision === revision && (!active || editing === active.id) ? storedSelection : undefined;
  const [note,setNote] = useState("");
  const [error,setError] = useState<DisplayError>("");
  useEffect(() => {
    let current = true;
    void artifactSha256(data).then(value => { if (current) setFingerprint({data,revision:value}); },reason => {
      if (current) setError(displayError(reason));
    });
    return () => { current = false; };
  },[data]);
  const target = `pdf:${JSON.stringify([address,revision])}`;
  const dismiss = useCallback((reason?: "superseded") => {
    if (host.current?.contains(document.getSelection()?.anchorNode ?? null)) document.getSelection()?.removeAllRanges();
    setSelected(undefined); setActive(undefined); setNote(""); setError("");
    if (reason !== "superseded") edit();
  },[edit]);
  const popup = useQuoteDismiss(selected,dismiss,true);
  useEffect(() => {
    const root = host.current;
    if (!root || !revision) return;
    const {signal,begin,update,dispose} = trackSelection(surface => {
      const next = readPdfSelection(surface);
      if (!next) return;
      edit(); if (active) setNote(""); setActive(undefined); setSelected({...next,revision}); setError("");
    });
    root.addEventListener("pointerdown",event => {
      if (event.button !== 0 || !(event.target instanceof Element) || event.target.closest(".dsh-science-document-marker")) return;
      begin(event.pointerId,root);
      setSelected(undefined);
    },{signal});
    window.addEventListener("keyup",event => {
      const focus = document.getSelection()?.focusNode;
      if ((event.shiftKey || event.key === "Shift") && focus && root.contains(focus)) update(root);
    },{capture:true,signal});
    return dispose;
  },[revision,edit,active]);
  const requested = notes.find(item => item.id === editing);
  const requestedLocation = requested?.location as {address?:string} | undefined;
  const revisionError = requested?.kind === "document" && requestedLocation?.address === address && requested.target !== target && revision
    ? t("documentPreview.revisionChanged") : "";
  const open = useCallback((annotation:Annotation,selection:PdfSelection) => {
    edit(annotation.id); setActive(annotation); setSelected({...selection,revision}); setNote(annotation.note); setError("");
  },[edit,revision]);
  return <>
    <div ref={host} style={{height:"100%",minHeight:0}}>{children}</div>
    <PdfAnnotations preview={host} target={target} notes={notes} editing={editing} onOpen={open} onError={setError} />
    {!selected && (revisionError || error) && <p role="alert">{errorText(t, revisionError || error)}</p>}
    {revision && selected && <PdfComment selected={selected} popup={popup} dismiss={dismiss}>
      <QuoteComment label={/\.pdf$/iu.test(path) ? t("documentPreview.annotation") : /\.pptx?$/iu.test(path) ? t("powerPoint.annotation") : t("wordDocument.annotation")}
        selection={selected} note={note} onChange={setNote} error={error} onCancel={dismiss}
        onDelete={active ? () => { try { remove(active.id); dismiss(); } catch (reason) { setError(displayError(reason)); } } : undefined}
        onSubmit={() => {
          const locations = pageLocations(selected.pages);
          if (!revision || !selected.preview.isConnected || locations.length !== selected.pages.length)
            return setError(["annotation.previewChanged"]);
          try {
            const number = active?.number ?? nextNumber(notes,target);
            save({id:active?.id ?? crypto.randomUUID(),kind:"document",target,number,note:note.trim(),
              label:selected.text,text:`Annotation ${number}\n` + officeQuoteText(path,locations,selected.text,note),
              location:pdfLocation(selected,address,revision)});
            dismiss();
          } catch (reason) { setError(displayError(reason)); }
        }} />
    </PdfComment>}
  </>;
}

export function registerWordQuote(ctx: ClientContext) {
  const builtin = "@deepseek-ai/dsh-client-ui-sidebar-documentpreview";
  for (const [name,key] of [["sidebar.right.tab.document",builtin + "/pdf"],
    ["sidebar.right.tab.document.office.pdf",builtin + "/office"]]) {
    delegateSlot(ctx,name,() => ctx.slots.entries(name).find(entry => entry.module !== "@tcztzy/dsh-science" && entry.options.key === key),
      ({component,store,inject,locale}) => {
        if (!store || typeof inject !== "function" || locale !== "sidebarPdf") return;
        const Pdf = component as ComponentType<DocumentBodyProps>;
        return ctx.slots.register({name,key,priority:-1,store,inject,locale},localized(ctx, function AnnotatedPdf(props:DocumentBodyProps) {
          const file = sessionFileTarget(props.resourceAddress);
          const {tab} = props.useTabInfo();
          const native = <Pdf {...props} />;
          if (!file || !tab.visible || props.content.kind !== "bytes" || !/\.(?:pdf|docx?|pptx?)$/iu.test(file.path)) return native;
          return <DocumentPdfAnnotations key={props.resourceAddress} {...file}
            address={props.resourceAddress} data={props.content.data}>{native}</DocumentPdfAnnotations>;
        }));
      });
  }
}
