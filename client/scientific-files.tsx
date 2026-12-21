import { Button, CodeBlock } from "@deepseek-ai/dsh-client-ui-primitives";
import { useCallback, useMemo, useState, type ComponentType } from "react";
import { parseFileAddress } from "@deepseek-ai/dsh-util-workspace-path";
import { codeLabels, registerSlot, type ClientServices, type DocumentBodyProps, type ClientContext } from "./slots";
import { parseDelimited } from "../src/delimited";
import { alignmentExtensions, artifactExtension, trackExtensions } from "../src/artifact-reference";
import { PdbFilePane } from "./PdbFilePane";
import { highlightTypst } from "./typst-highlight";
import { TypstFilePane } from "./TypstFilePane";
import { sessionFileAddress } from "./artifact-open";
import type { DocumentPreviewDefinition } from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client";
import codeClasses from "@deepseek-ai/dsh-client-ui-sidebar-documentpreview/src/client/code/CodeBody.module.css";

type FileProps = { text: string; ext: string };

const max = 2 * 1024 * 1024;

function Table({ text, ext }: FileProps) {
  const rows = useMemo(() => parseDelimited(text, ext === "tsv" ? "\t" : ",", 200), [text, ext]);
  return <div className="dsh-science-research">
    {!rows.length ? <p>Empty table.</p> : <table className="dsh-science-table">
      <thead><tr>{rows[0].slice(0, 40).map((v, i) => <th key={i} scope="col">{v}</th>)}</tr></thead>
      <tbody>{rows.slice(1, 200).map((row, r) => <tr key={r}>{row.slice(0, 40).map((v,i) => <td key={i}>{v}</td>)}</tr>)}</tbody>
    </table>}
    <p>Preview: up to 199 rows and 40 columns. The source file is unchanged.</p>
  </div>;
}

export function parseSequences(text: string, fasta: boolean) {
  const rows = new Map<string, string>();
  let name: string | undefined;
  for (const line of text.split(/\r?\n/u)) {
    if (fasta) {
      if (line.startsWith(">")) {
        name = line.slice(1).trim();
        if (rows.has(name)) throw new Error("This preview requires distinct FASTA headers.");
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
  const [start, setStart] = useState(0);
  const aligned = ext === "aln" || ext === "clustal";
  const data = useMemo(() => {
    try { return { rows: parseSequences(text, !aligned) }; }
    catch (error) { return { error: error instanceof Error ? error.message : "Could not parse sequence file." }; }
  }, [text, aligned]);
  if (data.error || !data.rows?.length) return <p role="status">{data.error ?? "No readable sequences."}</p>;
  const width = Math.max(...data.rows.map(r => r.sequence.length));
  return <div className="dsh-science-research">
    <h3>{aligned ? "Alignment" : "Sequence preview"}</h3>
    <div className="dsh-science-actions">
      <Button variant="outline" disabled={!start} onClick={() => setStart(s => Math.max(0, s - 80))}>Previous</Button>
      <span>Columns {start + 1}–{Math.min(start + 80, width)}</span>
      <Button variant="outline" disabled={start + 80 >= width} onClick={() => setStart(s => s + 80)}>Next</Button>
    </div>
    <table className="dsh-science-table"><tbody>{data.rows.map(row => <tr key={row.name}>
      <th scope="row">{row.name}</th>
      <td><code className="dsh-science-align">{Array.from(row.sequence.slice(start, start + 80), (base, i) =>
        <span key={i} data-base={base.toUpperCase()}>{base}</span>)}</code></td>
    </tr>)}</tbody></table>
  </div>;
}

type Feature = { seq: string; start: number; end: number; label: string };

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
    const label = vcf ? v[2] !== "." ? v[2] : "Variant" : bed ? v[3] : v[2];
    out.push({ seq: v[0], start, end, label: label || "Feature" });
    if (out.length === 10000) break;
  }
  return out;
}

function Genome({ text, ext }: FileProps) {
  const data = useMemo(() => parseTrack(text, ext), [text, ext]);
  const contigs = [...new Set(data.map(f => f.seq))];
  const [contig, setContig] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hit, setHit] = useState<Feature>();
  if (!contigs.length) return <p role="status">No readable genomic intervals.</p>;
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
    <h3>Genome track</h3>
    <div className="dsh-science-actions">
      <label>Sequence <select value={seq} onChange={ev => { setContig(ev.target.value); setFrom(""); setTo(""); setHit(undefined); }}>
        {contigs.map(v => <option key={v}>{v}</option>)}</select></label>
      <label>From {boundary(from, defaultStart + 1, setFrom)}</label>
      <label>To {boundary(to, hi, setTo)}</label>
    </div>
    {valid && shown.length ? <>
      <svg role="group" aria-label="Genomic intervals" className="dsh-science-track" viewBox={`0 0 800 ${Math.max(60, (shown.length + 1) * 14)}`}>
        <path d="M 0 2 H 800" stroke="currentColor" />
        {shown.map((f, i) => {
          const x = (Math.max(lo,f.start)-lo)/(hi-lo)*800;
          const w = (Math.min(hi,f.end)-Math.max(lo,f.start))/(hi-lo)*800;
          return <rect key={i} role="button" tabIndex={0} aria-label={`${f.label} ${f.start+1} to ${f.end}`}
            x={x} y={(i+1)*14} width={Math.max(2,w)} height={8} fill="currentColor"
            onClick={() => setHit(f)} onKeyDown={e => { if (["Enter"," "].includes(e.key)) { e.preventDefault(); setHit(f); } }}>
            <title>{f.label}: {f.start+1}–{f.end}</title>
          </rect>;
        })}
      </svg>
      {hit && hit.seq === seq && <p role="status">{hit.label}: {hit.seq}:{hit.start + 1}–{hit.end}</p>}
    </> : <p role="status">{valid ? "No intervals in this range." : "Enter a valid range."}</p>}
    <p>Coordinates shown as 1-based inclusive. Preview reads up to 10,000 intervals and displays up to 60 per range.</p>
  </div>;
}

function Notebook({ text }: FileProps) {
  let data: { cells?: { cell_type?: string; source?: string | string[]; outputs?: { text?: string | string[] }[] }[];
    metadata?: { kernelspec?: { language?: string } } };
  try { data = JSON.parse(text); }
  catch { return <p role="alert">Could not parse this Jupyter notebook.</p>; }
  const asText = (src: unknown) => Array.isArray(src) ? src.filter(x => typeof x === "string").join("") : typeof src === "string" ? src : "";
  if (!Array.isArray(data?.cells)) return <p role="alert">No notebook cells found.</p>;
  const lang = data.metadata?.kernelspec?.language || "text";
  return <div className="dsh-science-research">
    {data.cells.slice(0, 100).map((cell, i) => {
      const source = asText(cell?.source);
      const code = cell?.cell_type === "code";
      return <section key={i}><h4>{i + 1}. {code ? "Code" : "Text"}</h4>
        {code ? <CodeBlock code={source} lang={lang} wrap {...codeLabels(lang, "Wrap", "Unwrap")} /> : <pre>{source}</pre>}
        {Array.isArray(cell?.outputs) && cell.outputs.slice(0, 20).map((out, j) => {
          const text = asText(out?.text);
          return text ? <pre key={j}>{text}</pre> : null;
        })}
      </section>;
    })}
    <p>Read-only. HTML and JavaScript notebook outputs are not executed.</p>
  </div>;
}

export function registerScientificFiles(scope: ClientContext & Pick<ClientServices, "documentPreviews">) {
  function register(definition: DocumentPreviewDefinition, body: ComponentType<DocumentBodyProps>) {
    scope.effect(() => scope.documentPreviews.register(definition), definition.id);
    registerSlot(scope, { name: "sidebar.right.tab.document", key: definition.id }, body);
  }

  function source(language: "typst" | "pdb", extensions: string[], Preview: ComponentType<DocumentBodyProps>) {
    const typst = language === "typst";
    const id = "@tcztzy/dsh-science/" + language;
    register({ id: id + "-preview", title: () => "Preview", extensions, loading: typst ? "renderer" : "bytes-complete" }, Preview);
    register({
      id: id + "-code", title: () => "Code", extensions, loading: "text-pages", ...(typst && { sourceLines: true }), wrap: true,
    }, function CodeBody({ content, wrap, scrollportRef }) {
      const text = content.kind === "text" ? content.text : undefined;
      const highlight = useCallback((source: HTMLDivElement | null) => {
        if (typst && text && source) return highlightTypst(source);
      }, [text]);
      if (content.kind !== "text") return null;
      const className = "dsh-science-source-code " + codeClasses.renderer + (typst ? " dsh-science-typst-native-code" : "");
      return <div ref={highlight} className={className} data-wrap={wrap}>
        <CodeBlock className={codeClasses.code} code={content.text} lang={typst ? "typst" : "text"} streaming={!content.eof} wrap={wrap} lineNumbers
          contentRef={scrollportRef} {...codeLabels(language)} />
      </div>;
    });
  }

  const structures = ["pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz"];
  source("pdb", structures, function PdbPreviewBody({ content, resourceAddress }) {
    if (content.kind !== "bytes") return null;
    if (content.data.length > 16 * 1024 * 1024) return <p role="status">This structure exceeds the 16 MiB preview limit.</p>;
    const ext = artifactExtension(resourceAddress?.split(/[?#]/u)[0] ?? "pdb");
    const format = ext === "mmcif" ? "cif" : ext === "mol" ? "sdf" : ext;
    return <PdbFilePane data={content.data} format={format} />;
  });
  for (const [id, title, extensions, Content] of [
    ["table", "Table", ["csv", "tsv"], Table],
    ["alignment", "Alignment", alignmentExtensions, Alignment],
    ["track", "Track", trackExtensions, Genome],
    ["ipynb", "Notebook", ["ipynb"], Notebook],
  ] as const) {
    register({
      id: "@tcztzy/dsh-science/" + id, title: () => title, extensions, loading: "bytes-complete",
    }, function Body({ resourceAddress, content }) {
      if (content.kind !== "bytes") return null;
      if (content.data.byteLength > max) return <p role="status">This preview supports up to 2 MiB. Open the file with its original viewer for the full data.</p>;
      return <Content key={resourceAddress} ext={artifactExtension(parseFileAddress(resourceAddress)?.path ?? "")} text={new TextDecoder().decode(content.data)} />;
    });
  }

  source("typst", ["typ", "typst"], function TypstPreviewBody({ resourceAddress, content, inputActions, useTabInfo }) {
    const { tab } = useTabInfo();
    if (content.kind !== "renderer") return null;
    return <TypstFilePane key={resourceAddress} address={resourceAddress} visible={tab.visible}
      content={content}
      insertQuote={(text, summary) => inputActions.insertQuote(text, summary)}
      openImage={(sessionId, path) => scope.sidebarRight.openResourceIn(sessionId, sessionFileAddress(sessionId, path))} />;
  });
}
