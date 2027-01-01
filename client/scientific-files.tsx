import { localized, useT, displayError, errorText, LocalizedError } from "./locale";
import { Button, CodeBlock } from "@deepseek-ai/dsh-client-ui-primitives";
import { useCallback, useLayoutEffect, useMemo, useState, type ComponentType } from "react";
import { parseFileAddress } from "@deepseek-ai/dsh-util-workspace-path";
import { codeLabels, delegateSlot, registerSlot, type ClientServices, type DocumentBodyProps, type ClientContext } from "./slots";
import { alignmentExtensions, artifactExtension, trackExtensions } from "../src/artifact-reference";
import { PdbFilePane } from "./PdbFilePane";
import { highlightTypst } from "./typst-language";
import { TypstFilePane } from "./TypstFilePane";
import { sessionFileAddress } from "./artifact-open";
import type { DocumentPreviewDefinition } from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";

type FileProps = { text: string; ext: string };

const max = 2 * 1024 * 1024;

export function parseSequences(text: string, fasta: boolean) {
  const rows = new Map<string, string>();
  let name: string | undefined;
  for (const line of text.split(/\r?\n/u)) {
    if (fasta) {
      if (line.startsWith(">")) {
        name = line.slice(1).trim();
        if (rows.has(name)) throw new LocalizedError("sequencePreview.duplicateHeaders");
        if (rows.size >= 200) break;
        rows.set(name, "");
      } else if (name !== undefined) rows.set(name, (rows.get(name) + line.replace(/\s/gu, "")).slice(0, 40_000));
    } else {
      const parts = /^(\S+)\s+([A-Za-z.*?-]+)(?:\s+\d+)?\s*$/u.exec(line);
      if (!parts || /^(?:CLUSTAL|MUSCLE)$/iu.test(parts[1])) continue;
      if (!rows.has(parts[1]) && rows.size >= 200) continue;
      rows.set(parts[1], ((rows.get(parts[1]) ?? "") + parts[2]).slice(0, 40_000));
    }
  }
  return Array.from(rows, ([name, sequence]) => ({ name, sequence }));
}

function Alignment({ text, ext }: FileProps) {
  const t = useT();
  const [start, setStart] = useState(0);
  const aligned = ext === "aln" || ext === "clustal";
  const data = useMemo(() => {
    try { return { rows: parseSequences(text, !aligned) }; }
    catch (error) { return { error: displayError(error) }; }
  }, [text, aligned]);
  if (data.error || !data.rows?.length) return <p role="status">{data.error ? errorText(t, data.error) : t("sequencePreview.noReadableSequences")}</p>;
  const width = Math.max(...data.rows.map(r => r.sequence.length));
  return <div className="dsh-science-research">
    <h3>{t(aligned ? "sequencePreview.alignment" : "sequencePreview.title")}</h3>
    <div className="dsh-science-actions">
      <Button variant="outline" disabled={!start} onClick={() => setStart(s => Math.max(0, s - 80))}>{t("previous")}</Button>
      <span>{t("sequencePreview.columnRange", { from: start + 1, to: Math.min(start + 80, width) })}</span>
      <Button variant="outline" disabled={start + 80 >= width} onClick={() => setStart(s => s + 80)}>{t("next")}</Button>
    </div>
    <table className="dsh-science-table"><tbody>{data.rows.map(row => <tr key={row.name}>
      <th scope="row">{row.name}</th>
      <td><code className="dsh-science-align">{Array.from(row.sequence.slice(start, start + 80), (base, i) =>
        <span key={i} data-base={base.toUpperCase()}>{base}</span>)}</code></td>
    </tr>)}</tbody></table>
  </div>;
}

type Feature = { seq: string; start: number; end: number; label?: string };

function validInterval(start: number, end: number) {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end > start;
}

export function parseTrack(text: string, ext: string) {
  const out: Feature[] = [];
  const bed = ext === "bed" || ext === "bedgraph";
  const vcf = ext === "vcf";
  for (const line of text.split(/\r?\n/u)) {
    if (/^#|^(?:track|browser)(?:\s|$)/u.test(line)) continue;
    const v = line.split("\t");
    const start = Number(bed || vcf ? v[1] : v[3]) - (bed ? 0 : 1);
    const end = vcf ? start + (v[3]?.length ?? 0) : Number(bed ? v[2] : v[4]);
    if (!v[0] || !validInterval(start, end)) continue;
    const label = bed ? v[3] : v[2];
    out.push({ seq: v[0], start, end, label: vcf && label === "." ? undefined : label });
    if (out.length === 10000) break;
  }
  return out;
}

function Genome({ text, ext }: FileProps) {
  const t = useT();
  const label = (f: Feature) => f.label || t(ext === "vcf" ? "genomeTrack.variant" : "genomeTrack.feature");
  const data = useMemo(() => parseTrack(text, ext), [text, ext]);
  const contigs = [...new Set(data.map(f => f.seq))];
  const [contig, setContig] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hit, setHit] = useState<Feature>();
  if (!contigs.length) return <p role="status">{t("genomeTrack.noReadableIntervals")}</p>;
  const seq = contigs.includes(contig) ? contig : contigs[0];
  const selected = data.filter(feature => feature.seq === seq);
  const defaultStart = Math.min(...selected.map(f => f.start));
  const lo = from ? Math.max(0, Number(from) - 1) : defaultStart;
  const hi = to ? Number(to) : Math.max(...selected.map(f => f.end));
  const valid = validInterval(lo, hi);
  const shown = valid ? selected.filter(f => f.end > lo && f.start < hi).slice(0, 60) : [];
  const boundary = (value: string, placeholder: number, set: (value: string) => void) =>
    <input type="number" min="1" value={value} placeholder={String(placeholder)} onChange={ev => set(ev.target.value)} />;
  return <div className="dsh-science-research">
    <h3>{t("genomeTrack.title")}</h3>
    <div className="dsh-science-actions">
      <label>{t("genomeTrack.sequence")} <select value={seq} onChange={ev => { setContig(ev.target.value); setFrom(""); setTo(""); setHit(undefined); }}>
        {contigs.map(v => <option key={v}>{v}</option>)}</select></label>
      <label>{t("genomeTrack.from")} {boundary(from, defaultStart + 1, setFrom)}</label>
      <label>{t("genomeTrack.to")} {boundary(to, hi, setTo)}</label>
    </div>
    {valid && shown.length ? <>
      <svg role="group" aria-label={t("genomeTrack.intervals")} className="dsh-science-track" viewBox={`0 0 800 ${Math.max(60, (shown.length + 1) * 14)}`}>
        <path d="M 0 2 H 800" stroke="currentColor" />
        {shown.map((f, i) => {
          const x = (Math.max(lo,f.start)-lo)/(hi-lo)*800;
          const w = (Math.min(hi,f.end)-Math.max(lo,f.start))/(hi-lo)*800;
          return <rect key={i} role="button" tabIndex={0} aria-label={t("genomeTrack.intervalRange", { label: label(f), from: f.start + 1, to: f.end })}
            x={x} y={(i+1)*14} width={Math.max(2,w)} height={8} fill="currentColor"
            onClick={() => setHit(f)} onKeyDown={e => { if (["Enter"," "].includes(e.key)) { e.preventDefault(); setHit(f); } }}>
            <title>{label(f)}: {f.start+1}–{f.end}</title>
          </rect>;
        })}
      </svg>
      {hit && hit.seq === seq && <p role="status">{label(hit)}: {hit.seq}:{hit.start + 1}–{hit.end}</p>}
    </> : <p role="status">{t(valid ? "genomeTrack.noIntervalsInRange" : "genomeTrack.invalidRange")}</p>}
    <p>{t("genomeTrack.coordinateGuide")}</p>
  </div>;
}

function Notebook({ text }: FileProps) {
  const t = useT();
  const codeTitle = useT("sidebarCodePreview")("title");
  let data: { cells?: { cell_type?: string; source?: string | string[]; outputs?: { text?: string | string[] }[] }[];
    metadata?: { kernelspec?: { language?: string } } };
  try { data = JSON.parse(text); }
  catch { return <p role="alert">{t("notebookPreview.parsingFailed")}</p>; }
  const asText = (src: unknown) => Array.isArray(src) ? src.filter(x => typeof x === "string").join("") : typeof src === "string" ? src : "";
  if (!Array.isArray(data?.cells)) return <p role="alert">{t("notebookPreview.noCells")}</p>;
  const lang = data.metadata?.kernelspec?.language || "text";
  return <div className="dsh-science-research">
    {data.cells.slice(0, 100).map((cell, i) => {
      const source = asText(cell?.source);
      const code = cell?.cell_type === "code";
      return <section key={i}><h4>{i + 1}. {code ? codeTitle : t("notebookPreview.textCell")}</h4>
        {code ? <CodeBlock code={source} lang={lang} wrap {...codeLabels(t, lang)} /> : <pre>{source}</pre>}
        {Array.isArray(cell?.outputs) && cell.outputs.slice(0, 20).map((out, j) => {
          const text = asText(out?.text);
          return text ? <pre key={j}>{text}</pre> : null;
        })}
      </section>;
    })}
    <p>{t("notebookPreview.readOnlyNotice")}</p>
  </div>;
}

export function registerScientificFiles(scope: ClientContext & Pick<ClientServices, "documentPreviews">) {
  const t = scope.locale.bind("science");
  const codeTitle = scope.locale.bind("sidebarCodePreview");
  const name = "sidebar.right.tab.document";
  const host = "@deepseek-ai/dsh-client-ui-sidebar-documentpreview";
  function register(definition: DocumentPreviewDefinition, body: ComponentType<DocumentBodyProps>) {
    scope.effect(() => scope.documentPreviews.register(definition), definition.id);
    registerSlot(scope, { name, key: definition.id }, body);
  }

  const pendingLine = new WeakMap<AbortSignal, number>();
  function code(language: "typst" | "pdb", extensions: string[]) {
    const typst = language === "typst";
    const id = "@tcztzy/dsh-science/" + language;
    register({
      id: id + "-code", title: () => codeTitle("title"), extensions, loading: "text-pages", ...(typst && { sourceLines: true }), wrap: true,
    }, function CodeBody({ content, wrap, scrollportRef, renderFactorySlot, resourceAddress, useTabInfo }) {
      const { tab } = useTabInfo();
      const [failed, setFailed] = useState(false);
      const attach = useCallback<DocumentBodyProps["scrollportRef"]>((port, navigation) => {
        scrollportRef(port, navigation);
        if (!port || !typst) return;
        highlightTypst(scope, port);
        const line = pendingLine.get(tab.signal);
        if (line !== undefined) {
          pendingLine.delete(tab.signal);
          tab.actions.openResource(resourceAddress, { params: { line } });
        }
      }, [scrollportRef, tab.signal, tab.actions, resourceAddress]);
      if (content.kind !== "text") return null;
      const fallback = <pre>{content.text}</pre>;
      if (failed) return fallback;
      return renderFactorySlot("code.viewer", {
        code: content.text, path: parseFileAddress(resourceAddress)?.path, wrap,
        partial: !content.eof, scrollportRef: attach, onLoadFailure: () => setFailed(true),
      }, { fallback });
    });
  }

  const structures = ["pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz"];
  register({
    id: "@tcztzy/dsh-science/pdb-preview", title: () => t("structurePreview.title"), extensions: structures, loading: "bytes-complete",
  }, function PdbPreviewBody({ content, resourceAddress }) {
    if (content.kind !== "bytes") return null;
    if (content.data.length > 16 * 1024 * 1024) return <p role="status">{t("structurePreview.fileTooLarge")}</p>;
    const ext = artifactExtension(resourceAddress?.split(/[?#]/u)[0] ?? "pdb");
    const format = ext === "mmcif" ? "cif" : ext === "mol" ? "sdf" : ext;
    return <PdbFilePane data={content.data} format={format} />;
  });
  code("pdb", structures);
  for (const [id, title, extensions, Content] of [
    ["alignment", "sequencePreview.alignment", alignmentExtensions, Alignment],
    ["track", "genomeTrack.shortTitle", trackExtensions, Genome],
    ["ipynb", "notebook.title", ["ipynb"], Notebook],
  ] as const) {
    register({
      id: "@tcztzy/dsh-science/" + id, title: () => t(title), extensions, loading: "bytes-complete",
    }, function Body({ resourceAddress, content }) {
      if (content.kind !== "bytes") return null;
      if (content.data.byteLength > max) return <p role="status">{t("filePreview.fileTooLarge")}</p>;
      return <Content key={resourceAddress} ext={artifactExtension(parseFileAddress(resourceAddress)?.path ?? "")} text={new TextDecoder().decode(content.data)} />;
    });
  }

  const extensions = ["typ", "typst"];
  const key = "@tcztzy/dsh-science/typst-preview";
  scope.effect(() => scope.documentPreviews.register({
    id: key, title: () => "Typst", extensions, binaryExtensions: extensions, loading: "renderer",
  }), key);
  code("typst", extensions);
  delegateSlot(scope, name, () => scope.slots.entriesOfSlot(name).find(entry => entry.options.key === host + "/pdf"),
    ({ store, inject, locale, component: Pdf }) => {
      if (!store || locale !== "sidebarPdf" || typeof inject !== "function" || typeof Pdf !== "function") return;
      return scope.slots.register({ name, key, store, inject, locale }, localized(scope, function TypstPreviewBody(props: DocumentBodyProps) {
        const { resourceAddress, content, useTabInfo } = props;
        const { tab } = useTabInfo();
        if (content.kind !== "renderer") return null;
        return <TypstFilePane key={resourceAddress} address={resourceAddress} visible={tab.visible}
          content={content} renderPdf={data => <Pdf {...props} content={{ kind: "bytes", data }} />}
          openImage={(sessionId, path) => scope.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path))} />;
      }));
    });

  // TextPreview consumes line navigation even when Preview cannot reveal it.
  // Switch through its own store, then replay once the native code scrollport exists.
  const tabSlot = "sidebar.right.pane.tab";
  delegateSlot(scope, tabSlot, () => scope.slots.entriesOfSlot(tabSlot).find(entry => entry.options.key === host),
    ({ store }) => store ? scope.slots.register({ name: name + ".action", key, store }, function RevealSource({
      useTabInfo, actions, useStore,
    }: Pick<DocumentBodyProps, "useTabInfo"> & {
      actions: { selected(tab: string, id: string): void };
      useStore: (read: (state: { byTab: Record<string, { revision?: number }> }) => boolean) => boolean;
    }) {
      const { tab } = useTabInfo();
      const line = tab.navigation.params?.line;
      const answered = useStore(state => state.byTab[tab.id]?.revision === tab.navigation.revision);
      useLayoutEffect(() => {
        if (!line || answered || typeof actions.selected !== "function") return;
        pendingLine.set(tab.signal, line);
        actions.selected(tab.id, "@tcztzy/dsh-science/typst-code");
      }, [line, answered, tab.signal, tab.id, actions]);
      return null;
    }) : undefined);
}
