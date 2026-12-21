import {
  Button, Checkbox, CodeBlock, DisclosureRow, IconCheckOutlineRegular, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular, IconCloseOutlineRegular,
  IconCompareSplitOutlineRegular, IconDownloadOutlineRegular, IconEllipsisOutlineRegular, IconLayersOutlineRegular,
  IconListPenOutlineRegular, Input, InspectButton, MarkdownText, Menu, MenuItemButton, Modal, Tag, Toast, UserMessageBubble,
} from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import type { ClaimReview, ResearchIndex, ReviewFinding, Source, Version, VersionRecord, RecordCell } from "../src/research";
import type { ProvenanceStep, ReviewRun } from "../src/reviewer";
import type { ClaudeMessage } from "../src/claude-import";
import { artifactNumber, artifactSeries, latestArtifacts, artifactVersionToken, archivedArtifactLinks, displayArtifactText, scriptName, uuidPattern, matchDisplayedArtifactQuote } from "../src/artifact-reference";
import type { TypstClientContext } from "./index";
import { Notebook } from "./Notebook";
import { ArtifactLibrary, type ArtifactSessions } from "./ArtifactLibrary";
import { Reviewer, ReviewerFindings, type ModelDirectorySource } from "./Reviewer";
import { ImportDialog, openImported } from "./Import";
import { followKernelCalls, turnVersions, type Chat, type ResearchSessions } from "./research-navigation";
import styles from "./research.css?inline";

type Sidebar = TypstClientContext["sidebarRight"] & {
  mounted: Parameters<typeof followKernelCalls>[0];
  openTabIn(session: string, kind: string, options?: { params: PreviewParams }): void;
};
const notebook = "science-notebook";
const artifacts = "science-artifacts";
const artifactPreview = "science-artifact-preview";
type PreviewParams = { version: string; owner?: string; title?: string; provenance?: boolean };
type TabInfo = { tab: { visible: boolean; actions?: { close(): void }; navigation: { params?: PreviewParams; revision: number } } };

function endpoint(session: string, params: Record<string, string> = {}) {
  return new URL("api/dsh-science/research?" + new URLSearchParams({ sessionId: session, ...params }), document.baseURI).href;
}

async function updateArtifact(session: string, id: string, body: object) {
  const response = await fetch(endpoint(session, { version: id }), {
    method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error((await response.json()).error ?? "Could not update this artifact.");
  return response.json();
}

type Detail = VersionRecord & { review: ReviewFinding[]; claims: ClaimReview[]; findings: ReviewRun["findings"] };
type Imported = { id: string; messages: ClaudeMessage[] };

const markdownLabels = {
  code: { copyLabel: "Copy", copiedLabel: "Copied", toolbarLabels: { codeLabel: "Code", wrapLabel: "Wrap lines", unwrapLabel: "Unwrap lines" } },
  footnotes: "Footnotes",
};

function Code({ source, language }: { source: string; language: string }) {
  return <CodeBlock code={source} lang={language} wrap={true} lineNumbers {...markdownLabels.code}
    toolbarLabels={{ ...markdownLabels.code.toolbarLabels, codeLabel: language }} />;
}

// Keep the archival identifiers in the wire transcript, outside the chat disclosure.
function ArtifactTool({ toolName, phase, block, useDisclosure, inspect }: {
  toolName: string; phase: string;
  block: { args: { text(key: string): string | undefined }; content?: { type: string; text?: string }[]; isError?: boolean };
  useDisclosure: () => { expanded: boolean; toggle: () => void }; inspect?: () => void;
}) {
  const { expanded, toggle } = useDisclosure();
  const title = toolName === "python" ? "Python" : toolName === "r" ? "R" : "Publish artifact";
  const label = block.args.text("human_description") ?? block.args.text("path");
  const code = block.args.text("code");
  const output = block.content?.filter(part => part.type === "text").map(part => part.text).join("\n");
  return <DisclosureRow icon={<IconListPenOutlineRegular size={16} />} title={title}
    running={phase !== "result"} open={expanded} expandable={!!code || !!output || !!inspect}
    expandOnRowClick keepContentWhenOpen onToggle={toggle}
    collapsedContent={block.isError ? " · Failed" : label && " · " + displayArtifactText(label)}>
    {expanded && <>
      {code && <Code source={code} language={toolName} />}
      {output && <pre className="dsh-science-imported-message" role={block.isError ? "alert" : undefined}>
        {displayArtifactText(output.replace(/\n\nEnvironment: [^\n]+(?:\nArtifact: [^\n]*)*$/u, ""))}
      </pre>}
      {inspect && <InspectButton label="Inspect" onClick={inspect} />}
    </>}
  </DisclosureRow>;
}

function Files({ files }: { files: readonly Source[] }) {
  return files.length ? <ul>{files.map(file => <li key={file.path}>
    <strong>{file.path}</strong> <span>({file.bytes.toLocaleString()} bytes)</span>
    <code className="dsh-science-hash">SHA-256 {file.sha256}</code>
  </li>)}</ul> : <p>No files recorded.</p>;
}

function Rows({ session, rows, open, producer }: { session: string; rows: readonly RecordCell[]; open: (version: string) => void; producer?: Version }) {
  return rows.length ? <ol className="dsh-science-cells">{rows.map((row,i) =>
    <li key={row.id}><details open={row.state === "running" || row === rows.at(-1) || undefined}>
      <summary>{producer ? <>
        <code>[{i}]</code>{" "}<Tag tone="neutral">{row.language}</Tag>{" "}{displayArtifactText(row.label)}
        {row.id === producer.cell && <small> · Produced this version</small>}
      </> : <>{row.label} · {row.language === "r" ? "R" : "Python"} · {row.state}</>}</summary>
      <p><time dateTime={row.time}>{new Date(row.time).toLocaleString()}</time> · {row.cwd === "." ? "Workspace root" : <code>{row.cwd}</code>}
        {producer && " · " + row.state}</p>
      <Code source={row.code} language={row.language} />
      {row.output && <pre>{row.output}</pre>}
      {row.error && <pre role="status">{row.error}</pre>}
      {producer && row.id === producer.cell && row.state === "success" && <small>→ wrote {producer.asset.path}</small>}
      {!producer && row.versions.map((version, i) => <div key={version}>
        <img loading="lazy" className="dsh-science-artifact-image" alt={row.label + " · " + (i + 1)}
          src={endpoint(session,{version,view:"image"})} />
        <Button variant="outline" onClick={() => open(version)}>Artifact {i + 1}</Button>
      </div>)}
    </details></li>)}</ol> : <p>No recorded cells.</p>;
}

function MessageText({ text, open }: { text: string; open?: (id: string) => void }) {
  let start = 0;
  const parts: ReactNode[] = [];
  for (let match; (match = matchDisplayedArtifactQuote(text, start)); start = match.end) {
    const { data } = match;
    parts.push(displayArtifactText(text.slice(start, match.start)), <div key={match.start}>
      <strong>{data.name}</strong>{" "}
      {open && data.versionId && uuidPattern.test(data.versionId) && <Button variant="outline" onClick={() => open(data.versionId!)}>Open exact version</Button>}
      <ol>{data.pins.map(pin => <li key={pin.number}>{displayArtifactText(pin.note)} · ({(pin.x*100).toFixed(1)}%, {(pin.y*100).toFixed(1)}%)</li>)}</ol>
    </div>);
  }
  return <div className="dsh-science-imported-message">
    {parts}{displayArtifactText(start ? text.slice(start).trimStart() : text)}
    {open && archivedArtifactLinks(text).map(m =>
      <Button key={m.index} variant="outline" onClick={() => open(m[1])}>Open exact version</Button>)}
  </div>;
}

function MessageStep({step}: {step:ProvenanceStep}) {
  const [expanded,setExpanded] = useState(false);
  const [showOutput,setShowOutput] = useState(false);
  const lines = step.output && step.output.trimEnd().split("\n").length;
  const summary = step.artifacts ? step.artifacts + (step.artifacts === 1 ? " artifact" : " artifacts")
    : lines ? lines + (lines === 1 ? " line of output" : " lines of output") : step.language;
  return <DisclosureRow icon={<IconCheckOutlineRegular size={16} />} title={displayArtifactText(step.title)}
    className="dsh-science-step" contentClassName="dsh-science-step-content"
    expandable expandOnRowClick open={expanded} onToggle={() => setExpanded(v => !v)} keepContentWhenOpen
    collapsedContent={<small>{summary}</small>}>
    {step.file && <small>{step.environment && <>Environment <strong>{step.environment}</strong> · </>}
      File <strong>{step.file}</strong></small>}
    <Code source={displayArtifactText(step.code)} language={step.language} />
    {step.output && <DisclosureRow icon={<IconChevronRightOutlineRegular size={16} />}
      title={showOutput ? "Hide output" : "Show output"} expandable expandOnRowClick
      open={showOutput} onToggle={() => setShowOutput(v => !v)}>
      <pre className="dsh-science-imported-message">{displayArtifactText(step.output)}</pre>
    </DisclosureRow>}
  </DisclosureRow>;
}

type ProvenanceMessage = ClaudeMessage | ProvenanceStep;
function Messages({url,children}: {url:string; children:ReactNode}) {
  const [messages,setMessages] = useState<ProvenanceMessage[]>();
  const [error,setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => request<{messages:ProvenanceMessage[];pending:boolean}>(url,controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setMessages(result.messages);
      if (result.pending) timer = setTimeout(() => void load(),2500);
    }, reason => { if (!controller.signal.aborted) setError(reason.message); });
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  },[url]);
  if (error) return <p role="alert">{error}</p>;
  if (!messages) return <p role="status">Loading messages…</p>;
  if (!messages.length) return <p>No conversation was recorded with this version.</p>;
  return <div className="dsh-science-messages">
    {messages.map(m => m.role === "tool" ? <MessageStep key={m.index} step={m} />
      : m.role === "user" ? <UserMessageBubble key={m.index} aria-label="User" className="dsh-science-user">
          <MessageText text={m.text} />
        </UserMessageBubble>
      : <section key={m.index} aria-label="Assistant">{m.text.includes("![") ? <MessageText text={m.text} />
          : <MarkdownText text={displayArtifactText(m.text)} labels={markdownLabels} />}</section>)}
    {children}
  </div>;
}

function ImportedActivity({ session }: { session:string }) {
  type Activity = {events: {frame:string; index:number; role:string; blocks:unknown[]}[];
    images: {sha256:string; versionId?:string}[]; missing:number };
  const [activity, setActivity] = useState<Activity>();
  const [error, setError] = useState("");
  return <details onToggle={event => {
    if (event.currentTarget.open && !activity) {
      void request<Activity>(endpoint(session,{view:"claude-activity"}))
        .then(setActivity, reason => setError(reason.message));
    }
  }}>
    <summary>Images, tool calls, results and delegated conversations</summary>
    {error && <p role="alert">{error}</p>}
    {!!activity?.missing && <p>{activity.missing} source files unavailable at import.</p>}
    {activity?.images.map(({sha256,versionId}, i) => <p key={i}>
      <a download href={endpoint(session, versionId ? {view:"file", version:versionId} : {view:"claude-image", sha256})}>
        Download image {i + 1} · {sha256.slice(0,12)}
      </a>
    </p>)}
    {activity?.events.length === 0 && <p>No tools or delegated messages recorded.</p>}
    {activity?.events.map(row => <details key={row.frame + ":" + row.index}>
      <summary>{row.frame === session ? "Main" : row.frame} · {row.role} · #{row.index}</summary>
      <pre>{JSON.stringify(row.blocks, null, 2)}</pre>
    </details>)}
  </details>;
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

const views = [
  {value:"code",label:"Code"}, {value:"log",label:"Execution Log"}, {value:"messages",label:"Messages"},
  {value:"environment",label:"Environment"}, {value:"review",label:"Review"},
] as const;
type View = (typeof views)[number]["value"];
type FileActions = {
  save(source: { name: string; read(signal: AbortSignal): Promise<Blob> }, mode: "download"):
    Promise<{ status: "cancelled" | "requested" | "saved" }>;
};
type GetClientService = { get?<T>(name: string): T | undefined };

function browserDownload(href:string, name:string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
}

function ArtifactBack({onBack}: {onBack: () => void}) {
  return <Button variant="ghost" size="sm" className="dsh-science-preview-icon" aria-label="All artifacts"
    title="All artifacts" onClick={onBack}><IconChevronLeftOutlineRegular size={16} /></Button>;
}

function Provenance({ session, record, versions, open, openFile, refresh, onBack, fileActions, view, setView, renderFactorySlot }: {
  session: string; record: Detail; versions: readonly Version[]; open: (version: string) => void; openFile?: (path: string) => void; refresh: () => void; onBack: () => void; fileActions?: FileActions;
  view?: View; setView: (view: View | undefined) => void; renderFactorySlot: RenderFactory;
}) {
  const [menu, setMenu] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState("");
  const tabs = useId();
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
  async function restore() {
    setUpdatingFlag(true);
    setFlagError("");
    try {
      const result = await updateArtifact(session, record.id, { restore: true });
      refresh();
      open((result as Version).id);
    } catch (error) { setFlagError((error as Error).message); }
    finally { setUpdatingFlag(false); }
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
  const [comparisonMenu, setComparisonMenu] = useState(false);
  const previous = series[index - 1];
  const reference = series.find(v => v.id === comparison && v.id !== record.id) ?? previous
    ?? series.find(v => v.id !== record.id);
  const url = (view: string) => endpoint(session, { version: record.id, view });
  const filename = record.displayName ?? record.asset.path.split("/").at(-1) ?? record.title;
  const original = url("file");
  async function downloadVersion(href = original, name = filename) {
    if (downloading) return;
    if (!fileActions) return browserDownload(href,name);
    setDownloading(true);
    setDownloadNotice("");
    try {
      const {status} = await fileActions.save({name, async read(signal) {
        const response = await fetch(href,{signal,credentials:"same-origin"});
        if (!response.ok) throw new Error("Archived version unavailable");
        return response.blob();
      }},"download");
      if (status !== "cancelled") setDownloadNotice(status === "saved" ? "Downloaded" : "Download started");
    } catch { setDownloadNotice("Download failed"); }
    finally { setDownloading(false); }
  }
  function download(kind:string, name:string, label:string, run?:string) {
    const href = run ? endpoint(session, { view:kind, version:record.id, run }) : url(kind);
    const primary = kind === "script" || kind === "notebook";
    const content = <>{primary && <IconDownloadOutlineRegular size={16} />}{label}</>;
    return fileActions ? <Button size="sm" variant={primary ? "primary" : "ghost"} disabled={downloading}
      onClick={() => void downloadVersion(href,name)}>{content}</Button>
      : <a href={href} download={name}>{content}</a>;
  }
  const ext = record.asset.path.toLowerCase().split(".").at(-1) ?? "";
  const inline = ["png", "jpg", "jpeg", "webp"].includes(ext);
  let body: ReactNode;
  switch (view) {
    case "code":
      body = record.code
        ? <><div className="dsh-science-download">
            {download("script",scriptName(record),"Download script")}
            <small>{record.origin ? "Reconstructed code from Claude Science" : record.cell ? "Recorded cell" : "Source supplied at publication. Execution was not recorded."}
              {!!record.history.length && <> · <button type="button" onClick={() => setView("log")}>Execution Log</button></>}
              {record.cell && record.history.some(c => c.id !== record.cell && c.state === "success") &&
                " · Script includes earlier successful cells"}
            </small>
          </div>
          {record.truncatedHistory && <p role="status">Earlier cells are outside the capture limit.</p>}
          <Code source={record.code} language={record.language ?? record.source?.path.split(".").at(-1) ?? "text"} /></>
        : <p>No source code was captured.</p>;
      break;
    case "log":
      body = record.history.length ? <>
        {record.language && <div className="dsh-science-download">
          {download("notebook",record.language+".ipynb","Download notebook")}
        </div>}
        {record.truncatedHistory && <p role="status">Earlier cells are outside the capture limit.</p>}
        <Rows session={session} rows={record.history} open={open} producer={record} />
      </> : <p>No execution log was recorded for this version.</p>;
      break;
    case "messages":
      body = <Messages url={url("messages")}>
        {inline && !record.origin && <SavedArtifact session={session} version={record.id}
          renderFactorySlot={renderFactorySlot} open={() => { setView(undefined); return true; }} />}
      </Messages>;
      break;
    case "environment":
      body = <>
        {record.runtime ? <>
          <div className="dsh-science-runtime">
            <Tag>Environment <strong>{record.runtime.name}</strong></Tag>
            <Tag>{record.language === "r" ? "R" : "Python"} <strong>{record.runtime.version}</strong></Tag>
            <Tag>Packages <strong>{record.runtime.packages.length}</strong></Tag>
          </div>
          <table aria-label="Installed packages after the producing cell" className="dsh-science-table">
            <thead><tr><th>Package</th><th>Version</th></tr></thead>
            <tbody>{record.runtime.packages.map(([name,version],i) => <tr key={i}><td>{name}</td><td>{version}</td></tr>)}</tbody>
          </table>
          <small>Installed packages after the producing cell. Package operations were not recorded.</small>
        </> : <p>No installed package inventory was recorded for this version.</p>}
        <details><summary>Environment files · {record.environment.length}</summary><Files files={record.environment} /></details>
        <details><summary>Version files and declared inputs</summary><Files files={[record.asset, ...(record.source ? [record.source] : []), ...record.inputs]} /></details>
        <div className="dsh-science-actions">{download("bundle",filename+".tar.gz","Download replay bundle")}</div>
      </>;
      break;
    case "review":
      body = <div className="dsh-science-review">
        {record.findings?.length ? <><h4>Independent reviewer</h4><ReviewerFindings findings={record.findings} /></>
          : <div className="dsh-science-unreviewed">No reviews</div>}
        {record.claims.map(run => <section key={run.id}>
          <h4>Numeric claims · {run.state}</h4>
          {run.results?.map((finding, i) => <p key={i}>
            <strong>{finding.label} · {finding.status}</strong>{" "}
            {finding.reported !== undefined && <>Reported {finding.reported}. </>}
            {finding.observed !== undefined && <>Observed {finding.observed}. </>}
            {finding.detail}{" "}
            <Button variant="ghost" onClick={() => open(finding.evidenceVersion)}>Open evidence</Button>
          </p>)}
          {run.state === "complete" && download("review-packet", "review.tar.gz", "Download evidence", run.id)}
        </section>)}</div>;
      break;
  }
  return <section className={view ? "dsh-science-provenance" : undefined}>
    <header className="dsh-science-preview-header">
      <ArtifactBack onBack={onBack} />
      <strong title={filename}>{filename}</strong>
      {series.length > 1 && index >= 0 && <div className="dsh-science-version-stepper" aria-label="Artifact versions">
        <Button size="sm" variant="ghost" className="dsh-science-preview-icon" aria-label="Previous version" title="Previous version" disabled={index === 0}
          onClick={() => open(series[index-1].id)}><IconChevronLeftOutlineRegular size={16} /></Button>
        <span aria-label={`Version ${index + 1} of ${series.length}`}>v{artifactNumber(record) || index + 1}</span>
        <Button size="sm" variant="ghost" className="dsh-science-preview-icon" aria-label="Next version" title="Next version" disabled={index + 1 >= series.length}
          onClick={() => open(series[index+1].id)}><IconChevronRightOutlineRegular size={16} /></Button>
      </div>}
      {view && <time dateTime={record.time} title={new Date(record.time).toLocaleString()}>
        Saved {new Date(record.time).toLocaleTimeString()}
      </time>}
      <div className="dsh-science-preview-actions">
      {reference && <Button variant="ghost" size="sm" className="dsh-science-preview-icon" title="Compare versions"
        aria-label="Compare versions" aria-pressed={compare} onClick={() => { setView(undefined); setCompare(v => !v); }}><IconCompareSplitOutlineRegular size={16} /></Button>}
      {fileActions
        ? <Button variant="ghost" size="sm" className="dsh-science-preview-icon" aria-label="Download version"
            title="Download version" disabled={downloading} onClick={() => void downloadVersion()}><IconDownloadOutlineRegular size={16} /></Button>
        : <a className="dsh-science-preview-icon" href={original} download={filename} aria-label="Download version"
            title="Download version"><IconDownloadOutlineRegular size={16} /></a>}
      <Menu open={menu} onClose={() => setMenu(false)} align="end" portal compact
        anchor={<Button variant="ghost" size="sm" className="dsh-science-preview-icon" title="Artifact actions" aria-label="Artifact actions" aria-haspopup="menu" aria-expanded={menu}
          onClick={() => setMenu(open => !open)}><IconEllipsisOutlineRegular size={16} /></Button>}>
        <MenuItemButton onSelect={() => { setMenu(false); setCompare(false); setView(view ? undefined : "code"); }}>
          {view ? "Hide provenance" : "Provenance"}
        </MenuItemButton>
        <MenuItemButton separatorBefore onSelect={() => { setMenu(false); setRenameError(""); setRename(record.displayName ?? record.asset.path.split("/").at(-1) ?? record.title); }}>Rename</MenuItemButton>
        <MenuItemButton onSelect={() => { setMenu(false); void navigator.clipboard.writeText(artifactVersionToken(record.id)).catch(error => setFlagError(error.message)); }}>Copy version reference</MenuItemButton>
        <MenuItemButton disabled={downloading} onSelect={() => {
          setMenu(false);
          void downloadVersion(url("metadata"),filename+".json");
        }}>Export metadata</MenuItemButton>
        <MenuItemButton disabled={updatingFlag} onSelect={() => { setMenu(false); void restore(); }}>Restore as new version</MenuItemButton>
        <MenuItemButton disabled={updatingFlag} onSelect={() => { setMenu(false); void toggle("starred"); }}>{record.starred ? "Unstar" : "Star"}</MenuItemButton>
        <MenuItemButton disabled={updatingFlag} onSelect={() => { setMenu(false); void toggle("hidden"); }}>{record.hidden ? "Unhide" : "Hide"}</MenuItemButton>
        {record.workspaceHash && openFile && <MenuItemButton onSelect={() => { setMenu(false); openFile(record.asset.path); }}>Open workspace file</MenuItemButton>}
      </Menu>
      </div>
    </header>
    {downloadNotice && <Toast text={downloadNotice} onDone={() => setDownloadNotice("")} />}
    {flagError && <p role="alert">{flagError}</p>}
    {rename !== undefined && <Modal open title="Rename artifact" closeLabel="Cancel" onClose={() => { if (!renaming) setRename(undefined); }}
      footer={<><Button variant="outline" disabled={renaming} onClick={() => setRename(undefined)}>Cancel</Button>
        <Button variant="primary" disabled={renaming || !rename.trim()} onClick={() => void saveName()}>Rename</Button></>}>
      <form onSubmit={event => { event.preventDefault(); void saveName(); }}>
        <Input aria-label="Artifact name" value={rename} maxLength={160} disabled={renaming} data-modal-autofocus
          onChange={event => setRename(event.currentTarget.value)} />
        {renameError && <p role="alert">{renameError}</p>}
      </form>
    </Modal>}
    {!view && ["csv","tsv","json","md","txt","tex","typ","py","r","jl"].includes(ext) &&
      <ArchivedText url={url("text")} language={ext === "py" ? "python" : ext} />}
    {compare && reference && <section className="dsh-science-compare-controls" aria-label="Version comparison">
      <Menu open={comparisonMenu} onClose={() => setComparisonMenu(false)} align="start" portal compact
        anchor={<Button variant="ghost" size="sm" aria-haspopup="menu" aria-expanded={comparisonMenu}
          onClick={() => setComparisonMenu(v => !v)}>Compare with v{artifactNumber(reference) || 1}</Button>}
        items={series.filter(v => v.id !== record.id).map(v => ({id:v.id,label:"v" + (artifactNumber(v) || 1)}))}
        selectedId={reference.id} onSelect={id => { setComparison(id); setComparisonMenu(false); }} />
      <small>{reference.asset.sha256 === record.asset.sha256 ? "Identical files" : "Different files"}</small>
    </section>}
    {inline && !view && <div className={compare && reference ? "dsh-science-compare-images" : undefined}>
      <div>
        {compare && reference && <small>v{artifactNumber(record) || 1} · Current</small>}
        <img className="dsh-science-artifact-image" src={url("image")} alt={record.title}
          data-science-artifact-name={filename} data-science-artifact-title={record.title}
          data-science-artifact-version={record.id} data-science-artifact-session={session}
          data-science-recorded={!!record.cell && !!record.code}
          data-science-artifact-sha256={record.asset.sha256} />
      </div>
      {compare && reference && /\.(png|jpe?g|webp)$/iu.test(reference.asset.path) && <div>
        <small>v{artifactNumber(reference) || 1} · Reference</small>
        <img className="dsh-science-artifact-image" src={endpoint(session,{version:reference.id,view:"image"})} alt="Comparison version" />
      </div>}
    </div>}
    {view && <>
      <div className="dsh-science-tabs">
        <div role="tablist" aria-label="Provenance">
          {views.map(({value, label}, index) => <button key={value} id={tabs+"-"+value} type="button" role="tab"
            aria-selected={view === value} aria-controls={tabs+"-"+value+"-panel"}
            tabIndex={view === value ? 0 : -1} onClick={() => setView(value)} onKeyDown={event => {
              const count = views.length;
              const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1
                : event.key === "ArrowRight" ? (index + 1) % count
                : event.key === "ArrowLeft" ? (index + count - 1) % count : undefined;
              if (next === undefined) return;
              event.preventDefault();
              event.stopPropagation();
              document.getElementById(tabs+"-"+views[next].value)?.focus();
              setView(views[next].value);
            }}>{label}</button>)}
        </div>
        <Button variant="ghost" size="sm" className="dsh-science-preview-icon" aria-label="Close provenance"
          title="Close provenance" onClick={() => setView(undefined)}><IconCloseOutlineRegular size={16} /></Button>
      </div>
      <div key={view} role="tabpanel" aria-labelledby={tabs+"-"+view} id={tabs+"-"+view+"-panel"}>{body}</div>
    </>}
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
    {all.map(v => <div key={v.id}>
      <Checkbox label={v.title + (v.hidden ? " (hidden)" : "")} checked={selected.includes(v.id)}
        onChange={checked => setIds(current => checked ? [...current, v.id] : current.filter(id => id !== v.id))} />
    </div>)}
    {selected.length > 0 && selected.length <= 50 && <a href={url.href} download>Download ({selected.length})</a>}
    {selected.length > 50 && <p role="status">Select at most 50 artifacts.</p>}
    <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
  </section>;
}

function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  return fetch(url, { signal, credentials: "same-origin" }).then(async response => {
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error ?? "Science data is not available in this DSH session.");
    }
    return response.json() as Promise<T>;
  });
}

function ResearchPane({ session, visible, selected, page, revision, open, openFile, openSession, modelSource, fileActions, back, initialProvenance, renderFactorySlot }: {
  renderFactorySlot: RenderFactory;
  page: string; revision: number; open: OpenScience;
  session: string; visible: boolean; selected?: string; openFile: (path: string) => void; openSession: (id:string) => void|Promise<void>; modelSource?:ModelDirectorySource; fileActions?: FileActions; back?: () => void; initialProvenance?: boolean;
}) {
  const [index, setIndex] = useState<ResearchIndex>();
  const [detail, setDetail] = useState<Detail>();
  const [version, setVersion] = useState<string | undefined>(selected);
  const [view,setView] = useState<View | undefined>(initialProvenance ? "code" : undefined);
  const [error, setError] = useState("");
  const [reviewer,setReviewer] = useState(false);
  const [importOpen,setImportOpen] = useState(false);
  const [imports, setImports] = useState<Imported[]>();
  const [importRevision, setImportRevision] = useState<number>();
  const imported = importRevision === revision;
  const [nonce, refresh] = useState(0);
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
    if (!version || !uuidPattern.test(version) || !visible) return;
    const controller = new AbortController();
    void request<Detail>(endpoint(session, { version }), controller.signal).then(value => {
      if (!controller.signal.aborted) setDetail(value);
    }, error => {
      if (!controller.signal.aborted) setError(String(error.message));
    });
    return () => controller.abort();
  }, [session, version, visible, nonce]);
  useEffect(() => {
    if (!imported || !visible) return;
    const controller = new AbortController();
    void request<Imported[]>(endpoint(session,{ view: "imports" }),controller.signal).then(
      result => { if (!controller.signal.aborted) setImports(result); },
      reason => { if (!controller.signal.aborted) setError(String(reason.message)); },
    );
    return () => controller.abort();
  },[session,imported,visible,nonce]);
  function show(id: string) {
    if (page === artifactPreview) setVersion(id);
    else open(session, id);
  }
  if (page === artifactPreview) return <div className="dsh-science-research dsh-science-preview">
    {detail && detail.id === version && !error
      ? <Provenance key={detail.id} session={session} record={detail} versions={index?.versions ?? []}
          open={show} openFile={openFile} refresh={() => refresh(v => v + 1)} renderFactorySlot={renderFactorySlot}
          onBack={back ?? (() => setVersion(undefined))} fileActions={fileActions} view={view} setView={setView} />
      : <><ArtifactBack onBack={back ?? (() => setVersion(undefined))} />
          {error ? <p role="alert">{error}</p> : <p role="status">{version && uuidPattern.test(version)
            ? "Loading version…" : "Select a saved version from the conversation or All artifacts."}</p>}</>}
  </div>;
  return <div className="dsh-science-research">
    <div className="dsh-science-actions">
      {page === notebook && <Button variant="ghost" onClick={() => setImportRevision(imported ? undefined : revision)}>
        {imported ? "Back to notebook" : "Imported"}
      </Button>}
      <Button variant="ghost" onClick={() => setReviewer(true)}>Reviewer settings</Button>
      <Button variant="ghost" onClick={() => { setError(""); refresh(v => v + 1); }}>Refresh</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {reviewer && <Reviewer session={session} source={modelSource} close={() => setReviewer(false)} />}
    {page === notebook && <div hidden={imported}>
      <Notebook session={session} refresh={() => refresh(v => v + 1)}>
        {index && (index.moreCells || index.cells.some(cell => cell.state !== "running")
          ? <a href={endpoint(session, { view: "notebooks" })} download>Download .ipynb</a>
          : <Button variant="ghost" disabled title="No execution records to export">Download .ipynb</Button>)}
      </Notebook>
      {index?.moreCells && <p>Showing the latest 100 cells.</p>}
      {index ? <Rows session={session} rows={index.cells} open={show} /> : !error && <p>Loading notebook…</p>}
    </div>}
    {imported && <><Button variant="outline" onClick={() => setImportOpen(true)}>Import conversations</Button>
      {importOpen && <ImportDialog close={() => setImportOpen(false)} open={openSession} />}
      {imports?.length ? imports.map(item => <details key={item.id} open>
      <summary>Claude Science · {item.messages.length} messages · {item.id.slice(0,8)}</summary>
      {item.id === session ? <>
        <p>Visible messages were copied into this chat. Archived tool calls are never replayed.</p>
        <ImportedActivity session={session} />
      </> : <p>This read-only transcript is separate from the active chat.</p>}
      {item.messages.map(m => <section key={m.index}><h4>{m.role === "user" ? "User" : "Assistant"}</h4>
        <MessageText text={m.text} open={show} /></section>)}
    </details>) : <p>{imports ? "No imported Claude Science sessions." : "Loading imported sessions…"}</p>}</>}

  </div>;
}

function LibraryTab({session, visible, sessions, open, source, fileActions, modelSource}: {
  session: string; visible: boolean; sessions: ArtifactSessions;
  open: Parameters<typeof ArtifactLibrary>[0]["open"]; source: (id:string) => Promise<void>; fileActions?: FileActions; modelSource?: ModelDirectorySource;
}) {
  const [notice,setNotice] = useState("");
  const [reviewer,setReviewer] = useState(false);
  const [exporting,setExporting] = useState(false);
  const [versions,setVersions] = useState<Version[]>([]);
  async function exportSession() {
    try {
      setVersions((await request<ResearchIndex>(endpoint(session))).versions);
      setExporting(true);
    } catch { setNotice("Could not load the session's artifacts"); }
  }
  async function saveFile(url: string, name: string) {
    setNotice("");
    try {
      if (!fileActions) return browserDownload(url,name);
      const {status} = await fileActions.save({name,async read(signal) {
        const response = await fetch(url,{signal,credentials:"same-origin"});
        if (!response.ok) throw new Error();
        return response.blob();
      }},"download");
      if (status !== "cancelled") setNotice(status === "saved" ? "Downloaded" : "Download started");
    } catch { setNotice("Download failed"); }
  }
  return <>
    <ArtifactLibrary session={session} visible={visible} sessions={sessions} open={open}
      source={id => { void source(id).catch(() => setNotice("Could not open the source session")); }}
      download={(owner,file) => saveFile(endpoint(owner,{version:file.id,view:"file"}),file.name)}
      onExportSession={() => void exportSession()} onReviewerSettings={() => setReviewer(true)}
      onExportWorkspace={url => saveFile(url,"workspace-artifacts.zip")} />
    {reviewer && <Reviewer session={session} source={modelSource} close={() => setReviewer(false)} />}
    {notice && <Toast text={notice} onDone={() => setNotice("")} />}
    {exporting && <Modal open title="Download session artifacts" closeLabel="Close" onClose={() => setExporting(false)}
      footer={<Button variant="ghost" onClick={() => setExporting(false)}>Close</Button>}>
      {versions.length ? <DownloadArtifacts session={session} versions={versions} /> : <p>No saved session artifacts.</p>}
    </Modal>}
  </>;
}

export type OpenScience = (session: string, version?: string) => boolean;

export type RenderFactory = (name:string, props:object) => ReactNode;

export function SavedArtifact({session,version,open,renderFactorySlot}: {
  session:string; version:string; open:OpenScience; renderFactorySlot: RenderFactory;
}) {
  const [file,setFile] = useState<Version | null>();
  useEffect(() => {
    const controller = new AbortController();
    void request<Version>(endpoint(session,{version,view:"summary"}),controller.signal)
      .then(value => { if (!controller.signal.aborted) setFile(value); },
        () => { if (!controller.signal.aborted) setFile(null); });
    return () => controller.abort();
  },[session,version]);
  if (!file) return file === null ? <span>Version unavailable</span> : null;
  const name = file.title + " · v" + (artifactNumber(file) || 1);
  if (!/\.(?:png|jpe?g|webp)$/iu.test(file.asset.path)) {
    return <Button variant="ghost" onClick={() => open(session,version)}><IconLayersOutlineRegular size={16} />{name}</Button>;
  }
  const preview = {url:endpoint(session,{version,view:"image"}),name};
  return <span onClickCapture={event => {
    if (event.button === 0 && open(session,version)) event.stopPropagation();
  }}>{renderFactorySlot("conversation.images.content",{images:[{preview}],align:"start",thumbnail:true})}</span>;
}

export function registerResearch(ctx: TypstClientContext): OpenScience {
  const sidebar = ctx.sidebarRight as Sidebar;
  const open: OpenScience = (sessionId, version) => {
    if (version !== undefined && !uuidPattern.test(version)) return false;
    if (version) sidebar.openTabIn(sessionId, artifactPreview, { params: { version } });
    else sidebar.openTabIn(sessionId, notebook);
    return true;
  };
  const root = ctx as unknown as { inject(names: string[], apply: (scope: typeof ctx & Parameters<typeof openImported>[0] & {
    sidebarRightTabs: { register(definition: object): () => void };
    sessions: ResearchSessions & {list:ArtifactSessions};
  }) => void): void };
  root.inject(["sidebarRightTabs", "sessions", "uiWorkspace"], scope => {
    for (const key of ["python", "r", "publish_artifact"]) {
      scope.effect(() => scope.slots.inject("tool.call.toolview", () => scope.slots.register({
        name: "tool.call.toolview", key,
      }, ArtifactTool)), "science: " + key + " tool view");
    }
    scope.effect(() => followKernelCalls(sidebar.mounted, scope.sessions, open), "science: follow live kernel calls");
    for (const [kind, label, Icon, order, description] of [
      [notebook, "Notebook", IconListPenOutlineRegular, 40, "Run Python or R in this session"],
      [artifacts, "Artifacts", IconLayersOutlineRegular, 50, "Browse saved results in this workspace"],
      [artifactPreview, "Artifact preview", IconLayersOutlineRegular, 0, ""],
    ] as const) {
      const id = "@tcztzy/dsh-science/" + label.toLowerCase();
      const title = () => label;
      scope.effect(() => scope.sidebarRightTabs.register({
        id, kind, title, keepMounted: kind !== artifactPreview,
        guide: kind === artifactPreview ? [] : [{ id: kind, order, title, icon: Icon, description: () => description }],
      }), "science: " + label + " tab");
      scope.effect(() => scope.slots.inject("sidebar.right.pane.tab.title", () => scope.slots.register({
        name: "sidebar.right.pane.tab.title", key: id,
      }, ({useTabInfo}: {useTabInfo: () => TabInfo}) => {
        const {tab} = useTabInfo();
        return <><Icon size={16} />{kind === artifactPreview ? tab.navigation.params?.title ?? label : label}</>;
      })), "science: " + label + " title");
      scope.effect(() => scope.slots.inject("sidebar.right.pane.tab", () => scope.slots.register({
        name: "sidebar.right.pane.tab", key: id,
      }, function Tab({ sessionId, useTabInfo, renderFactorySlot }: {sessionId: string; useTabInfo: () => TabInfo; renderFactorySlot: RenderFactory}) {
        const { tab: { visible, navigation, actions } } = useTabInfo();
        const fileActions = (scope as GetClientService).get?.<FileActions>("fileActions");
        if (kind === artifacts) return <LibraryTab key={sessionId} session={sessionId} visible={visible} sessions={scope.sessions.list}
          fileActions={fileActions} modelSource={(scope as GetClientService).get?.<ModelDirectorySource>("modelDirectories")}
          open={(owner,file,provenance) => sidebar.openTabIn(sessionId,artifactPreview,{
            params:{owner,version:file.id,title:file.name,provenance},
          })} source={id => openImported(scope,id)} />;
        const owner = navigation.params?.owner ?? sessionId;
        return <ResearchPane key={kind === artifactPreview ? navigation.revision : sessionId} page={kind}
          session={owner} selected={navigation.params?.version} revision={navigation.revision} visible={visible} open={open} renderFactorySlot={renderFactorySlot}
          back={() => {
            sidebar.openTabIn(sessionId,artifacts);
            actions?.close();
          }} initialProvenance={navigation.params?.provenance}
          openSession={id => openImported(scope,id)}
          modelSource={(scope as GetClientService).get?.<ModelDirectorySource>("modelDirectories")}
          fileActions={fileActions}
          openFile={path => {
            if (path.split("/").some(part => !part || part === "." || part === "..")) return;
            const address = `dsh-resource://file/session/${encodeURIComponent(owner)}/${path.split("/").map(encodeURIComponent).join("/")}`;
            sidebar.openResourceIn(sessionId, address);
          }} />;
      })), "science: " + label + " body");
    }
    scope.effect(() => scope.slots.inject("conversation.chat.turnTail", () => scope.slots.register({
      name: "conversation.chat.turnTail", id: "science:artifacts",
    }, function Results({ sessionId, turn, useChat, renderFactorySlot }: {
      sessionId: string; turn: { turn: number }; useChat: (select: (chat: Chat) => string) => string; renderFactorySlot: RenderFactory;
    }) {
      const ids = useChat(chat => turnVersions(chat, turn.turn));
      return ids ? <div className="dsh-science-actions">{ids.split(" ").map(id =>
        <SavedArtifact key={id} session={sessionId} version={id} open={open} renderFactorySlot={renderFactorySlot} />)}</div> : null;
    })), "science: open exact results from chat");
    scope.effect(() => {
      const style = document.createElement("style");
      style.textContent = styles;
      document.head.append(style);
      return () => style.remove();
    }, "science: notebook layout");
  });
  return open;
}
