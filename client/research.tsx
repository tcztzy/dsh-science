import { Button, Checkbox, CodeBlock, Modal } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { ResearchIndex, ReviewFinding, Source, Version, RecordCell } from "../src/research";
import type { ClaudeMessage } from "../src/claude-import";
import { artifactNumber, artifactSeries, latestArtifacts, artifactVersionToken, matchArtifactQuote } from "../src/artifact-reference";
import type { TypstClientContext } from "./index";
import { Reviewer, type ModelDirectorySource } from "./Reviewer";
import { ImportDialog, openImported } from "./Import";
import styles from "./research.css?inline";

type TabParams = { sessionId: string; version?: string };
type Sidebar = TypstClientContext["sidebarRight"] & {
  openTabIn?: (session: string, kind: string, options: { params: TabParams }) => void;
};
const kind = "science-notebook";
const tabId = "@tcztzy/dsh-science/notebook";
const idPattern = /^(?:dshv_[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;

function endpoint(session: string, params: Record<string, string> = {}) {
  return new URL("api/dsh-science/research?" + new URLSearchParams({ sessionId: session, ...params }), document.baseURI).href;
}

async function updateArtifact(session: string, id: string, body: object) {
  const response = await fetch(endpoint(session, { version: id }), {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error((await response.json()).error ?? "Could not update this artifact.");
}

type Detail = Version & { code?: string; review: ReviewFinding[]; history: RecordCell[]; messages?: ClaudeMessage[] };
type Imported = { id: string; messages: ClaudeMessage[] };

function Code({ source, language }: { source: string; language: string }) {
  return <CodeBlock code={source} lang={language} wrap={true} lineNumbers
    toolbarLabels={{ codeLabel: language, wrapLabel: "Wrap lines", unwrapLabel: "Unwrap lines" }}
    copyLabel="Copy" copiedLabel="Copied" />;
}

function Files({ files }: { files: readonly Source[] }) {
  return files.length ? <ul>{files.map(file => <li key={file.path}>
    <strong>{file.path}</strong> <span>({file.bytes.toLocaleString()} bytes)</span>
    <code className="dsh-science-hash">SHA-256 {file.sha256}</code>
  </li>)}</ul> : <p>No files recorded.</p>;
}

function Rows({ rows, open }: { rows: readonly RecordCell[]; open(version: string): void }) {
  return rows.length ? <ol className="dsh-science-cells">{rows.map(row =>
    <li key={row.id}><details open={row.state === "running" || undefined}>
      <summary>{row.label} · {row.language === "r" ? "R" : "Python"} · {row.state}</summary>
      <p><time dateTime={row.time}>{new Date(row.time).toLocaleString()}</time> · <code>{row.cwd}</code></p>
      <Code source={row.code} language={row.language} />
      {row.output && <pre>{row.output}</pre>}
      {row.error && <pre role="status">{row.error}</pre>}
      {row.versions.map((version, i) => <Button key={version} variant="outline"
        onClick={() => open(version)}>Artifact {i + 1}</Button>)}
    </details></li>)}</ol> : <p>No recorded cells.</p>;
}

function ImportedText({ text, open }: { text: string; open(id: string): void }) {
  let start = 0;
  const pins = [];
  for (let match; (match = matchArtifactQuote(text, start)); start = match.end) pins.push(match);
  const links = [...text.matchAll(/\{\{artifact:([0-9a-f-]{36})\}\}/gu)];
  return <div className="dsh-science-imported-message">
    {pins.length ? pins.map(({ data, start }, i) => <div key={start}>
      <strong>{data.name}</strong>{" "}
      {data.versionId && idPattern.test(data.versionId) && <Button variant="outline" onClick={() => open(data.versionId!)}>Open exact version</Button>}
      <ol>{data.pins.map(pin => <li key={pin.number}>{pin.note} · ({(pin.x*100).toFixed(1)}%, {(pin.y*100).toFixed(1)}%)</li>)}</ol>
    </div>) : <>
      <p>{text}</p>
      {links.filter(m => idPattern.test(m[1])).map(m =>
        <Button key={m.index} variant="outline" onClick={() => open(m[1])}>Open exact version {m[1].slice(0,8)}</Button>)}
    </>}
  </div>;
}

function ArchivedText({ url, language }: { url: string; language: string }) {
  const [active, setActive] = useState(false);
  const [text, setText] = useState<string>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!active || text !== undefined) return;
    const controller = new AbortController();
    void fetch(url,{signal:controller.signal,credentials:"same-origin"}).then(async response => {
      if (!response.ok) throw new Error("Preview unavailable. Download the exact archived version instead.");
      return response.text();
    }).then(value => {
      if (!controller.signal.aborted) setText(value);
    }, reason => {
      if (!controller.signal.aborted) setError(String(reason.message));
    });
    return () => controller.abort();
  },[url,active,text]);
  return <details onToggle={e => setActive(e.currentTarget.open)}>
    <summary>Archived content</summary>
    {text !== undefined ? <Code source={text} language={language} /> : error ? <p role="status">{error}</p> : <p>Loading archived bytes…</p>}
  </details>;
}

const views = ["Code", "Execution Log", "Messages", "Environment", "Review"] as const;
function Provenance({ session, record, versions, open, openFile, refresh }: {
  session: string; record: Detail; versions: readonly Version[]; open(version: string): void; openFile?(path: string): void; refresh(): void;
}) {
  const [view, setView] = useState<(typeof views)[number]>("Code");
  const [compare, setCompare] = useState(false);
  const [rename, setRename] = useState<string>();
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState("");
  async function saveName() {
    if (!rename?.trim() || renaming) return;
    setRenaming(true);
    setRenameError("");
    try {
      await updateArtifact(session, record.id, { name: rename });
      setRename(undefined);
      refresh();
    } catch (error) { setRenameError((error as Error).message); }
    finally { setRenaming(false); }
  }
  const [flagError, setFlagError] = useState("");
  const [updatingFlag, setUpdatingFlag] = useState(false);
  async function toggle(flag: "starred" | "hidden") {
    setUpdatingFlag(true);
    setFlagError("");
    try {
      await updateArtifact(session, record.id, { flag, value: !record[flag] });
      refresh();
    } catch (error) { setFlagError((error as Error).message); }
    finally { setUpdatingFlag(false); }
  }
  const series = versions.filter(v => artifactSeries(v) === artifactSeries(record))
    .sort((a,b) => artifactNumber(a) - artifactNumber(b) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  const index = series.findIndex(v => v.id === record.id);
  const [comparison, setComparison] = useState("");
  const previous = series[index - 1];
  const reference = series.find(v => v.id === comparison && v.id !== record.id) ?? previous
    ?? series.find(v => v.id !== record.id);
  const url = (view: string) => endpoint(session, { version: record.id, view });
  const ext = record.asset.path.toLowerCase().split(".").at(-1) ?? "";
  const inline = ["png", "jpg", "jpeg", "webp"].includes(ext);
  let body: ReactNode;
  switch (view) {
    case "Code":
      body = record.code
        ? <><p>{record.origin ? "Reconstructed code from Claude Science; not an execution log." : record.cell ? "Original executed cell." : "Source supplied at publication; execution was not observed."}</p>
          <Code source={record.code} language={record.language ?? record.source?.path.split(".").at(-1) ?? "text"} /></>
        : <p>No source code was captured.</p>;
      break;
    case "Execution Log": body = <Rows rows={record.history} open={open} />; break;
    case "Messages":
      if (record.messages?.length) {
        body = record.messages.map(m => <ImportedText key={m.index} text={m.text} open={open} />);
        break;
      }
      body = <p>{record.cell ? "This version belongs to a kernel cell in this DSH conversation."
        : "This version was archived from the workspace in this DSH conversation."}
        {" "}The original messages remain in the native conversation. Reference this exact version with{" "}
        <code>{artifactVersionToken(record.id)}</code>.</p>;
      break;
    case "Environment":
      body = <><h4>Version files</h4><Files files={[record.asset, ...(record.source ? [record.source] : [])]} />
        <h4>Environment fingerprints</h4><Files files={record.environment} />
        <h4>Declared inputs</h4><Files files={record.inputs} /></>;
      break;
    case "Review":
      body = <><p>Deterministic checks. No background model call.</p>
        <ul>{record.review.map(finding => <li key={finding.message}>
          <strong>{finding.level === "pass" ? "Pass" : "Not verified"}:</strong> {finding.message}
        </li>)}</ul></>;
      break;
  }
  return <section>
    <h3>{record.title}</h3>
    <p><code>{record.asset.path}</code> · {new Date(record.time).toLocaleString()}
      {record.origin && <> · Claude Science v{record.origin.versionNumber}</>}</p>
    {series.length > 1 && index >= 0 && <div className="dsh-science-actions">
      <Button variant="ghost" disabled={!index} onClick={() => open(series[index-1].id)}>Previous version</Button>
      <span>{record.origin ? "v" + record.origin.versionNumber : `Version ${index + 1} of ${series.length}`}</span>
      <Button variant="ghost" disabled={index + 1 >= series.length} onClick={() => open(series[index+1].id)}>Next version</Button>
      <Button variant={compare ? "outline" : "ghost"} onClick={() => setCompare(v => !v)}>Compare versions</Button>
    </div>}
    <div className="dsh-science-actions">
      <a href={url("file")} download>Download version</a>
      <a href={url("metadata")} download>Export metadata</a>
      <Button variant="ghost" disabled={updatingFlag} onClick={() => void toggle("starred")}>{record.starred ? "Unstar" : "Star"}</Button>
      <Button variant="ghost" disabled={updatingFlag} onClick={() => void toggle("hidden")}>{record.hidden ? "Unhide" : "Hide"}</Button>
      <Button variant="ghost" onClick={() => { setRenameError(""); setRename(record.displayName ?? record.asset.path.split("/").at(-1) ?? record.title); }}>Rename</Button>
      {record.language && <a href={url("notebook")} download>Download notebook</a>}
      {!record.cell && openFile && <Button variant="ghost" onClick={() => openFile(record.asset.path)}>Open workspace file</Button>}
    </div>
    {flagError && <p role="alert">{flagError}</p>}
    {rename !== undefined && <Modal open title="Rename artifact" closeLabel="Cancel" onClose={() => { if (!renaming) setRename(undefined); }}
      footer={<><Button variant="outline" disabled={renaming} onClick={() => setRename(undefined)}>Cancel</Button>
        <Button variant="primary" disabled={renaming || !rename.trim()} onClick={() => void saveName()}>Rename</Button></>}>
      <form onSubmit={event => { event.preventDefault(); void saveName(); }}>
        <input aria-label="Artifact name" value={rename} maxLength={160} disabled={renaming} data-modal-autofocus
          onChange={event => setRename(event.currentTarget.value)} />
        {renameError && <p role="alert">{renameError}</p>}
      </form>
    </Modal>}
    {["csv","tsv","json","md","txt","tex","typ","py","r","jl"].includes(ext) &&
      <ArchivedText url={url("text")} language={ext === "py" ? "python" : ext} />}
    {inline && <img className="dsh-science-artifact-image" src={url("image")} alt={record.title}
      data-science-artifact-version={record.id} data-science-artifact-session={session}
      data-science-artifact-sha256={record.asset.sha256} />}
    {compare && reference && <section>
      <label>Compare against <select value={reference.id} onChange={e => setComparison(e.target.value)}>{series.filter(v => v.id !== record.id).map(v =>
        <option key={v.id} value={v.id}>{v.origin ? "v" + v.origin.versionNumber : v.title + " · " + new Date(v.time).toLocaleTimeString()}</option>)}</select></label>
      <p>{reference.asset.sha256 === record.asset.sha256 ? "Identical archived bytes." : "Archived bytes differ."}</p>
      {inline && <img className="dsh-science-artifact-image" src={endpoint(session,{ version: reference.id, view: "image" })} alt="Comparison version" />}
      <a href={endpoint(session,{ version: reference.id, view: "file" })} download>Download comparison version</a>
    </section>}
    <div aria-label="Provenance" className="dsh-science-actions">
      {views.map(item => <Button key={item} variant={view === item ? "outline" : "ghost"}
        aria-pressed={view === item} onClick={() => setView(item)}>{item}</Button>)}
    </div>
    {body}
  </section>;
}

function DownloadArtifacts({ session, versions }: { session: string; versions: Version[] }) {
  const [open, setOpen] = useState(false);
  const [ids, setIds] = useState<string[]>([]);
  const all = latestArtifacts(versions);
  const selected = ids.filter(id => all.some(v => v.id === id));
  const url = new URL(endpoint(session, { view: "download-artifacts" }));
  selected.forEach(id => url.searchParams.append("id", id));
  if (!open) return <Button variant="ghost" onClick={() => {
    const visible = all.filter(v => !v.hidden);
    setIds(visible.length <= 50 ? visible.map(v => v.id) : []);
    setOpen(true);
  }}>Download artifacts</Button>;
  return <section aria-label="Download artifacts">
    {all.map(v => <label key={v.id} style={{display:"block"}}>
      <Checkbox checked={selected.includes(v.id)} onChange={checked => setIds(current =>
        checked ? [...current, v.id] : current.filter(id => id !== v.id))} /> {v.title}{v.hidden ? " (hidden)" : ""}
    </label>)}
    {selected.length > 0 && selected.length <= 50 && <a href={url.href} download>Download ({selected.length})</a>}
    {selected.length > 50 && <p role="status">Select at most 50 artifacts.</p>}
    <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
  </section>;
}

function request<T>(url: string, signal: AbortSignal): Promise<T> {
  return fetch(url, { signal, credentials: "same-origin" }).then(async response => {
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error ?? "Science data is not available in this DSH session.");
    }
    return response.json() as Promise<T>;
  });
}

function ResearchPane({ session, visible, selected, openFile, openSession, modelSource }: {
  session: string; visible: boolean; selected?: string; openFile(path: string): void; openSession?(id:string):void|Promise<void>; modelSource?:ModelDirectorySource;
}) {
  const [index, setIndex] = useState<ResearchIndex>();
  const [detail, setDetail] = useState<Detail>();
  const [version, setVersion] = useState<string | undefined>(selected);
  const [error, setError] = useState("");
  const [reviewer,setReviewer] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [imports, setImports] = useState<Imported[]>();
  const [tab, setTab] = useState<"notebook" | "artifacts" | "imported">(selected ? "artifacts" : "notebook");
  const [nonce, refresh] = useState(0);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const load = () => request<ResearchIndex>(endpoint(session), controller.signal).then(value => {
      if (!controller.signal.aborted) setIndex(value);
    }, error => {
      if (!controller.signal.aborted) setError(String(error.message));
    });
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 2500);
    return () => { controller.abort(); clearInterval(timer); };
  }, [session, visible, nonce]);
  useEffect(() => {
    setDetail(undefined);
    setError("");
    if (!version || !idPattern.test(version) || !visible) return;
    const controller = new AbortController();
    void request<Detail>(endpoint(session, { version }), controller.signal).then(value => {
      if (!controller.signal.aborted) setDetail(value);
    }, error => {
      if (!controller.signal.aborted) setError(String(error.message));
    });
    return () => controller.abort();
  }, [session, version, visible, nonce]);
  useEffect(() => {
    if (tab !== "imported" || !visible) return;
    const controller = new AbortController();
    void request<Imported[]>(endpoint(session,{ view: "imports" }),controller.signal).then(
      result => { if (!controller.signal.aborted) setImports(result); },
      reason => { if (!controller.signal.aborted) setError(String(reason.message)); },
    );
    return () => controller.abort();
  },[session,tab,visible,nonce]);
  function show(id: string) { setVersion(id); setTab("artifacts"); }
  const visibleVersions = (index?.versions ?? []).filter(v => !!v.hidden === hidden)
    .sort((a,b) => Number(!!b.starred) - Number(!!a.starred));
  return <div className="dsh-science-research">
    <div className="dsh-science-actions">
      <Button variant={tab === "notebook" ? "outline" : "ghost"} aria-pressed={tab === "notebook"} onClick={() => setTab("notebook")}>Notebook</Button>
      <Button variant={tab === "artifacts" ? "outline" : "ghost"} aria-pressed={tab === "artifacts"} onClick={() => setTab("artifacts")}>Artifacts</Button>
      <Button variant={tab === "imported" ? "outline" : "ghost"} aria-pressed={tab === "imported"} onClick={() => setTab("imported")}>Imported</Button>
      <Button variant="ghost" onClick={() => setReviewer(true)}>Reviewer settings</Button>
      <Button variant="ghost" onClick={() => { setError(""); refresh(v => v + 1); }}>Refresh</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {reviewer && <Reviewer session={session} source={modelSource} close={() => setReviewer(false)} />}
    {tab === "notebook" && <>
      {index?.moreCells && <p>Showing the latest 100 cells.</p>}
      {index && <div className="dsh-science-actions">{index.moreCells || index.cells.some(cell => cell.state !== "running")
        ? <a href={endpoint(session, { view: "notebooks" })} download>.ipynb</a>
        : <Button variant="ghost" disabled title="No execution records to export">.ipynb</Button>}
      </div>}
      {index ? <Rows rows={index.cells} open={show} /> : !error && <p>Loading notebook…</p>}
    </>}
    {tab === "imported" && <>{openSession && <Button variant="outline" onClick={() => setImportOpen(true)}>Import conversations</Button>}
      {importOpen && openSession && <ImportDialog close={() => setImportOpen(false)} open={openSession} />}
      {imports?.length ? imports.map(item => <details key={item.id} open>
      <summary>Claude Science · {item.messages.length} messages · {item.id.slice(0,8)}</summary>
      <p>Read-only imported context. Nothing is injected into the active model conversation.</p>
      {item.messages.map(m => <section key={m.index}><h4>{m.role === "user" ? "User" : "Assistant"}</h4>
        <ImportedText text={m.text} open={show} /></section>)}
    </details>) : <p>{imports ? "No imported Claude Science sessions." : "Loading imported sessions…"}</p>}</>}
    {tab === "artifacts" && <>
      {!!index?.versions.length && <DownloadArtifacts session={session} versions={index.versions} />}
      {!!index?.versions.length && <label>Show <select aria-label="Artifact visibility" value={hidden ? "hidden" : "all"}
        onChange={event => setHidden(event.currentTarget.value === "hidden")}>
        <option value="all">All artifacts</option><option value="hidden">Hidden</option>
      </select></label>}
      {visibleVersions.length ? <ul className="dsh-science-versions">{visibleVersions.map(item => <li key={item.id}>
        <Button variant={item.id === version ? "outline" : "ghost"} onClick={() => show(item.id)}>{item.title}</Button>
        {item.starred && <span aria-label="Starred"> ★</span>}
        <small>{item.asset.path} · {new Date(item.time).toLocaleString()}</small>
      </li>)}</ul> : <p>{hidden ? "No hidden artifacts." : "No visible artifacts."}</p>}
      {detail && (detail.id === version || detail.origin?.versionId === version) &&
        <Provenance key={detail.id} session={session} record={detail} versions={index?.versions ?? []} open={show} openFile={openFile} refresh={() => refresh(v => v + 1)} />}
    </>}
  </div>;
}

export type OpenScience = (session: string, version?: string) => boolean;

export function registerResearch(ctx: TypstClientContext & { sidebarRight: Sidebar }): OpenScience {
  const open: OpenScience = (sessionId, version) => {
    if (!ctx.sidebarRight.openTabIn || !sessionId || (version && !idPattern.test(version))) return false;
    ctx.sidebarRight.openTabIn(sessionId, kind, { params: { sessionId, version } });
    return true;
  };
  const root = ctx as unknown as { inject?: (names: string[], apply: (scope: typeof ctx & {
    sidebarRightTabs: { register(definition: object): () => void };
  }) => void) => void };
  const navigation = ctx as unknown as Parameters<typeof openImported>[0];
  const openNative = (id:string) => openImported(navigation,id);
  root.inject?.(["sidebarRightTabs"], scope => {
    scope.effect(() => scope.sidebarRightTabs.register({ id: tabId, kind, title: () => "Science" }), "science: native sidebar tab");
    scope.effect(() => scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({
      name: "sidebar.right.pane.tab", key: tabId,
    }, function Tab({ useTabInfo }: { useTabInfo: () => { tab: { visible: boolean; navigation: { params?: TabParams; revision: number } } } }) {
      const { tab } = useTabInfo();
      const { sessionId, version } = tab.navigation.params ?? {};
      if (!sessionId) return null;
      return <ResearchPane key={sessionId + ":" + tab.navigation.revision} session={sessionId} selected={version} visible={tab.visible} openSession={openNative}
        modelSource={(scope as unknown as {get?(name:string):ModelDirectorySource|undefined}).get?.("modelDirectories")}
        openFile={path => {
          if (path.split("/").some(part => !part || part === "." || part === "..")) return;
          const address = `dsh-resource://file/session/${encodeURIComponent(sessionId)}/${path.split("/").map(encodeURIComponent).join("/")}`;
          scope.sidebarRight.openResourceIn(sessionId, address);
        }} />;
    })), "science: native notebook and artifact body");
    scope.effect(() => scope.slots.inject("conversation.input.left", () => scope.slots.register({
      name: "conversation.input.left", id: "science:notebook-button", order: 30,
    }, function NotebookButton({ sessionId }: { sessionId?: string }) {
      return sessionId ? <Button variant="toolbar" title="Open the session’s live notebook and artifacts"
        onClick={() => open(sessionId)}>Notebook</Button> : null;
    })), "science: notebook composer action");
    scope.effect(() => scope.slots.inject("tool.call.toolview", () => scope.slots.register({
      name: "tool.call.toolview", key: "publish_artifact",
    }, function PublishedArtifact({ sessionId, phase, inspect, block }: {
      sessionId?: string; phase: string; inspect?: () => void;
      block?: { isError?: boolean; meta?: { versions?: string[] }; content?: { text?: string }[] };
    }) {
      const version = block?.meta?.versions?.[0];
      return <div className="dsh-science-actions">
        <span>{phase !== "result" ? "Publishing artifact…" : block?.content?.[0]?.text ?? "Artifact"}</span>
        {!block?.isError && sessionId && version && <Button variant="outline" onClick={() => open(sessionId, version)}>Provenance</Button>}
        {inspect && <Button variant="ghost" onClick={inspect}>Details</Button>}
      </div>;
    })), "science: publish artifact result");
    scope.effect(() => {
      const style = document.createElement("style");
      style.textContent = styles;
      document.head.append(style);
      return () => style.remove();
    }, "science: notebook layout");
  });
  return open;
}
