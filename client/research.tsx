import {
  Button, CodeBlock, DisclosureRow, IconCheckOutlineRegular, IconChevronLeftOutlineRegular, IconChevronRightOutlineRegular, IconCloseOutlineRegular,
  IconCompareSplitOutlineRegular, IconDownloadOutlineRegular, IconLayersOutlineRegular,
  IconListPenOutlineRegular, Input, InspectButton, MarkdownText, Menu, Modal, SegmentedTabs, Tag, UserMessageBubble,
} from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useReducer, useState } from "react";
import type { ReactNode } from "react";
import type { ClaimReview, ResearchIndex, ImportedHistory, ImportedActivity as ImportedActivityData, Source, Version, VersionRecord, RecordCell } from "../src/research";
import type { ProvenanceStep, ReviewRun } from "../src/reviewer";
import type { ClaudeMessage } from "../src/claude-import";
import { artifactExtension, artifactName, artifactNumber, artifactSeries, isImage, imageMime, textExtensions, artifactVersionToken, archivedArtifactLinks, displayArtifactText, scriptName, uuidPattern, matchDisplayedArtifactQuote } from "../src/artifact-reference";
import { type ClientContext, codeLabels, registerSlot, registerStyles } from "./slots";
import { fetchJson, loadUntilUnmount, post, request, useAction } from "./science-api";
import { sessionFileAddress } from "./artifact-open";
import { Notebook } from "./Notebook";
import { artifactEndpoint as endpoint, ArtifactLibrary, ArtifactMenu, useDownloads, versionUrl, type ArtifactAction, type FileActions } from "./ArtifactLibrary";
import { useReviewer, reviewerFindings, type ModelDirectorySource } from "./Reviewer";
import { ImportDialog, type ImportNavigation } from "./Import";
import { artifactTools, useMenu, followKernelCalls, turnVersions, type Chat } from "./research-navigation";
import styles from "./research.css?inline";

const notebook = "science-notebook";
const artifacts = "science-artifacts";
const artifactPreview = "science-artifact-preview";
export type PreviewParams = { version: string; owner?: string; title?: string; provenance?: boolean };
type SessionSlot = { sessionId: string; renderFactorySlot: RenderFactory };
type TabInfo = { tab: { visible: boolean; actions?: { close(): void }; navigation: { params?: PreviewParams; revision: number } } };

type Detail = VersionRecord & { claims: ClaimReview[]; findings: ReviewRun["findings"] };
type Imports = ImportedHistory;

const markdownLabels = { code: codeLabels("Code"), footnotes: "Footnotes" };

function renderCode(source: string, language: string) {
  return <CodeBlock code={source} lang={language} wrap lineNumbers {...codeLabels(language)} />;
}

// Keep the archival identifiers in the wire transcript, outside the chat disclosure.
function ArtifactTool(props: {
  toolName: string; phase: string;
  block: { args: { text(key: string): string | undefined }; content?: { type: string; text?: string }[]; isError?: boolean };
  useDisclosure: () => { expanded: boolean; toggle: () => void }; inspect?: () => void;
}) {
  const { toolName, phase, block, useDisclosure, inspect } = props;
  const { expanded, toggle } = useDisclosure();
  const title = toolName === "python" ? "Python" : toolName === "r" ? "R" : "Publish artifact";
  const label = block.args.text("human_description") ?? block.args.text(toolName==="review_publish"?"name":"path");
  const code = block.args.text("code");
  const output = block.content?.filter(part => part.type === "text").map(part => part.text).join("\n");
  return <DisclosureRow icon={<IconListPenOutlineRegular size={16} />} title={title}
    running={phase !== "result"} open={expanded} expandable={!!code || !!output || !!inspect}
    expandOnRowClick keepContentWhenOpen onToggle={toggle}
    collapsedContent={block.isError ? " · Failed" : label && " · " + displayArtifactText(label)}>
    {code && renderCode(code, toolName)}
    {expanded && output && <pre className="dsh-science-imported-message" role={block.isError ? "alert" : undefined}>
      {displayArtifactText(output.replace(/\n\nEnvironment: [^\n]+(?:\nArtifact: [^\n]*)*$/u, ""))}
    </pre>}
    {inspect && <InspectButton label="Inspect" onClick={inspect} />}
  </DisclosureRow>;
}

function fileList(title: ReactNode, files: readonly Source[]) {
  return <details><summary>{title}</summary>{files.length ? <ul>{files.map(file => <li key={file.path}>
    <strong>{file.path}</strong> <span>({file.bytes.toLocaleString()} bytes)</span>
    <code className="dsh-science-hash">SHA-256 {file.sha256}</code>
  </li>)}</ul> : <p>No files recorded.</p>}</details>;
}

function cellRows(session: string, rows: readonly RecordCell[], open: (version: string) => void, producer?: Version) {
  return rows.length ? <ol className="dsh-science-cells">{rows.map((row,i) =>
    <li key={row.id}><details open={row.state === "running" || row === rows.at(-1) || undefined}>
      <summary>{producer ? <>
        <code>[{i}]</code>{" "}<Tag tone="neutral">{row.language}</Tag>{" "}{displayArtifactText(row.label)}
        {row.id === producer.cell && <small> · Produced this version</small>}
      </> : <>{row.label} · {row.language === "r" ? "R" : "Python"} · {row.state}</>}</summary>
      <p><time dateTime={row.time}>{new Date(row.time).toLocaleString()}</time> · {row.cwd === "." ? "Workspace root" : <code>{row.cwd}</code>}
        {row.notebook && <> · <code>{row.notebook}</code></>}{producer && " · " + row.state}</p>
      {renderCode(row.code, row.language)}
      {row.output && <pre>{row.output}</pre>}
      {row.error && <pre role="status">{row.error}</pre>}
      {producer && row.id === producer.cell && row.state === "success" && <small>→ wrote {producer.asset.path}</small>}
      {!producer && row.versions.map((version, i) => <div key={version}>
        <img loading="lazy" className="dsh-science-artifact-image" alt={row.label + " · " + (i + 1)}
          src={versionUrl(session,version,"image")} />
        <Button variant="outline" onClick={() => open(version)}>Artifact {i + 1}</Button>
      </div>)}
    </details></li>)}</ol> : <p>No recorded cells.</p>;
}

function messageText(text: string, open?: (id: string) => void) {
  const openVersion = (id: string, key?: number) =>
    open && <Button key={key} variant="outline" onClick={() => open(id)}>Open exact version</Button>;
  let start = 0;
  const parts: ReactNode[] = [];
  for (let match; (match = matchDisplayedArtifactQuote(text, start)); start = match.end) {
    const { data } = match;
    parts.push(displayArtifactText(text.slice(start, match.start)), <div key={match.start}>
      <strong>{data.name}</strong>{" "}
      {data.versionId && uuidPattern.test(data.versionId) && openVersion(data.versionId)}
      <ol>{data.pins.map(pin => <li key={pin.number}>{displayArtifactText(pin.note)} · ({(pin.x*100).toFixed(1)}%, {(pin.y*100).toFixed(1)}%)</li>)}</ol>
    </div>);
  }
  return <div className="dsh-science-imported-message">
    {parts}{displayArtifactText(start ? text.slice(start).trimStart() : text)}
    {open && archivedArtifactLinks(text).map(m => openVersion(m[1], m.index))}
  </div>;
}

function MessageStep({step}: {step:ProvenanceStep}) {
  const [expanded, toggle] = useReducer(value => !value, false);
  const [showOutput, toggleOutput] = useReducer(value => !value, false);
  const lines = step.output && step.output.trimEnd().split("\n").length;
  const summary = step.artifacts ? step.artifacts + (step.artifacts === 1 ? " artifact" : " artifacts")
    : lines ? lines + (lines === 1 ? " line of output" : " lines of output") : step.language;
  return <DisclosureRow icon={<IconCheckOutlineRegular size={16} />} title={displayArtifactText(step.title)}
    className="dsh-science-step" contentClassName="dsh-science-step-content"
    expandable expandOnRowClick open={expanded} onToggle={toggle} keepContentWhenOpen
    collapsedContent={<small>{summary}</small>}>
    {step.file && <small>{step.environment && <>Environment <strong>{step.environment}</strong> · </>}
      File <strong>{step.file}</strong></small>}
    {renderCode(displayArtifactText(step.code), step.language)}
    {step.output && <DisclosureRow icon={<IconChevronRightOutlineRegular size={16} />}
      title={showOutput ? "Hide output" : "Show output"} expandable expandOnRowClick
      open={showOutput} onToggle={toggleOutput}>
      <pre className="dsh-science-imported-message">{displayArtifactText(step.output)}</pre>
    </DisclosureRow>}
  </DisclosureRow>;
}

type ProvenanceMessage = ClaudeMessage | ProvenanceStep;
function Messages({url,children}: {url:string; children:ReactNode}) {
  const [messages,setMessages] = useState<ProvenanceMessage[]>();
  const [error,setError] = useState("");
  useEffect(() => loadUntilUnmount<{messages: ProvenanceMessage[]; pending: boolean}>(
    url, result => setMessages(result.messages), setError, result => result.pending && 2500,
  ), [url]);
  if (error) return <p role="alert">{error}</p>;
  if (!messages) return <p role="status">Loading messages…</p>;
  if (!messages.length) return <p>No conversation was recorded with this version.</p>;
  return <div className="dsh-science-messages">
    {messages.map(m => m.role === "tool" ? <MessageStep key={m.index} step={m} />
      : m.role === "user" ? <UserMessageBubble key={m.index} aria-label="User" className="dsh-science-user">
          {messageText(m.text)}
        </UserMessageBubble>
      : <section key={m.index} aria-label="Assistant">{m.text.includes("![") ? messageText(m.text)
          : <MarkdownText text={displayArtifactText(m.text)} labels={markdownLabels} />}</section>)}
    {children}
  </div>;
}

function ImportedActivity({ session }: { session:string }) {
  type Activity = ImportedActivityData;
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
    {!!activity?.missing && <p>{activity.missing} artifact versions unavailable at import.</p>}
    {!!activity?.missingPreviews && <p>{activity.missingPreviews} image previews unavailable at import.</p>}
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
    return loadUntilUnmount(async signal => {
      const response = await fetch(url,{signal,credentials:"same-origin"});
      if (!response.ok) throw new Error("Preview unavailable. Download the exact archived version instead.");
      return response.text();
    }, setText, setError);
  },[url,active,text]);
  return <details onToggle={e => setActive(e.currentTarget.open)}>
    <summary>Archived content</summary>
    {text !== undefined ? renderCode(text, language) : error ? <p role="status">{error}</p> : <p>Loading archived bytes…</p>}
  </details>;
}

type View = "code" | "log" | "messages" | "environment" | "review";

function previewIcon(label: string) {
  return { className: "dsh-science-preview-icon", "aria-label": label, title: label };
}

function previewButton(label: string, Icon: typeof IconChevronLeftOutlineRegular, onClick: () => void,
  options?: { disabled?: boolean; "aria-pressed"?: boolean }) {
  return <Button size="sm" {...previewIcon(label)} onClick={onClick} {...options}><Icon size={16} /></Button>;
}

export type TabProps = {
  session: string; visible: boolean; openSession: (id: string) => Promise<void>;
  fileActions?: FileActions; modelSource?: ModelDirectorySource;
};

function Provenance(props: {
  record: Detail; versions: readonly Version[]; open: (version: string) => void; refresh: () => void;
  view?: View; setView: (view: View | undefined) => void; tab: ResearchTab;
}) {
  const { record, versions, open, refresh, view, setView, tab } = props;
  const { session, fileActions, onBack, openFile, renderFactorySlot } = tab;
  const { save, downloading, toast } = useDownloads(fileActions, "Archived version unavailable");
  const tabs = useId();
  function viewTab(value: View, label: string) {
    const id = tabs + "-" + value;
    return { value, label, id, panelId: id + "-panel" };
  }
  const [compare, setCompare] = useState(false);
  const [rename, setRename] = useState<string>();
  const naming = useAction();
  const flags = useAction();
  const { id, asset, cell, code, history, language, runtime, origin, source } = record;
  const canRename = !naming.busy && !!rename?.trim();
  function cancelRename() {
    if (!naming.busy) setRename(undefined);
  }
  async function update(body: object) {
    const result = await fetchJson<{ id?: string }>(endpoint(session, { version: id }), post(body), "Could not update this artifact.");
    if ("name" in body) setRename(undefined);
    refresh();
    if (result.id) open(result.id);
  }
  function saveName() {
    if (canRename) void naming.run(() => update({ name: rename }));
  }
  function action(label: string, field: "restore" | "starred" | "hidden"): ArtifactAction {
    const body = field === "restore" ? { restore: true } : { flag: field, value: !record[field] };
    const run = () => void flags.run(() => update(body));
    return [label, run, { disabled: flags.busy }];
  }
  const series = versions.filter(v => artifactSeries(v) === artifactSeries(record))
    .sort((a,b) => artifactNumber(a) - artifactNumber(b) || a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
  const index = series.findIndex(v => v.id === id);
  const [comparison, setComparison] = useState("");
  const { menu, trigger } = useMenu(setComparison);
  const alternatives = series.filter(v => v.id !== id);
  const reference = alternatives.find(v => v.id === comparison) ?? series[index - 1] ?? alternatives[0];
  const url = (view: string) => versionUrl(session, id, view);
  const filename = artifactName(record);
  function download(kind:string, name:string, label:string, run?:string) {
    const href = run ? endpoint(session, { view:kind, version:id, run }) : url(kind);
    const file = kind === "file";
    const primary = kind === "script" || kind === "notebook";
    const props = file ? previewIcon(label) : {};
    const content = <>{(file || primary) && <IconDownloadOutlineRegular size={16} />}{!file && label}</>;
    return fileActions ? <Button size="sm" variant={primary ? "primary" : "ghost"} {...props} disabled={downloading}
      onClick={() => void save(href,name)}>{content}</Button>
      : <a {...props} href={href} download={name}>{content}</a>;
  }
  const ext = artifactExtension(asset.path);
  const inline = Object.hasOwn(imageMime, ext);
  const truncated = record.truncatedHistory && <p role="status">Earlier cells are outside the capture limit.</p>;
  function panel() {
    switch (view) {
      case "code":
        return code
          ? <><div className="dsh-science-download">
              {download("script",scriptName(record),"Download script")}
              <small>{origin ? "Reconstructed code from Claude Science" : cell ? "Recorded cell" : "Source supplied at publication. Execution was not recorded."}
                {!!history.length && <> · <button type="button" onClick={() => setView("log")}>Execution Log</button></>}
                {cell && history.some(c => c.id !== cell && c.state === "success") &&
                  " · Script includes earlier successful cells"}
              </small>
            </div>
            {truncated}
            {renderCode(code, language ?? source?.path.split(".").at(-1) ?? "text")}</>
          : <p>No source code was captured.</p>;
      case "log":
        return history.length ? <>
          {language && <div className="dsh-science-download">
            {download("notebook",language+".ipynb","Download notebook")}
          </div>}
          {truncated}
          {cellRows(session, history, open, record)}
        </> : <p>No execution log was recorded for this version.</p>;
      case "messages":
        return <Messages url={url("messages")}>
          {inline && !origin && <SavedArtifact session={session} version={id}
            renderFactorySlot={renderFactorySlot} open={() => { setView(undefined); return true; }} />}
        </Messages>;
      case "environment":
        return <>
          {runtime ? <>
            <div className="dsh-science-runtime">
              <Tag>Environment <strong>{runtime.name}</strong></Tag>
              <Tag>{language === "r" ? "R" : "Python"} <strong>{runtime.version}</strong></Tag>
              <Tag>Packages <strong>{runtime.packages.length}</strong></Tag>
            </div>
            <table aria-label="Installed packages after the producing cell" className="dsh-science-table">
              <thead><tr><th>Package</th><th>Version</th></tr></thead>
              <tbody>{runtime.packages.map(([name,version],i) => <tr key={i}><td>{name}</td><td>{version}</td></tr>)}</tbody>
            </table>
            <small>Installed packages after the producing cell. Package operations were not recorded.</small>
          </> : <p>No installed package inventory was recorded for this version.</p>}
          {fileList(<>Environment files · {record.environment.length}</>, record.environment)}
          {fileList("Version files and declared inputs", [asset, ...(source ? [source] : []), ...record.inputs])}
          <div className="dsh-science-actions">{download("bundle",filename+".tar.gz","Download replay bundle")}</div>
        </>;
      case "review":
        return <div className="dsh-science-review">
          <a href={endpoint(session,{version:id,view:"assessments",format:"micropublications"})} download>Export Micropublications</a>
          {record.findings?.length ? <><h4>Assessments</h4>{reviewerFindings(record.findings)}</>
            : <div className="dsh-science-unreviewed">No reviews</div>}
          {record.claims.map(run => <section key={run.id}>
            <h4>Numeric claims · {run.state}</h4>
            {run.results?.map((finding, i) => <p key={i}>
              <strong>{finding.label} · {finding.status}</strong>{" "}
              {finding.reported !== undefined && <>Reported {finding.reported}. </>}
              {finding.observed !== undefined && <>Observed {finding.observed}. </>}
              {finding.detail}{" "}
              <Button onClick={() => open(finding.evidenceVersion)}>Open evidence</Button>
            </p>)}
            {run.state === "complete" && download("review-packet", "review.tar.gz", "Download evidence", run.id)}
          </section>)}</div>;
    }
  }
  return <section className={view ? "dsh-science-provenance" : undefined}>
    <header className="dsh-science-preview-header">
      {previewButton("All artifacts", IconChevronLeftOutlineRegular, onBack)}
      <strong title={filename}>{filename}</strong>
      {series.length > 1 && index >= 0 && <div className="dsh-science-version-stepper" aria-label="Artifact versions">
        {previewButton("Previous version", IconChevronLeftOutlineRegular, () => open(series[index-1].id), {disabled: index === 0})}
        <span aria-label={`Version ${index + 1} of ${series.length}`}>v{artifactNumber(record) || index + 1}</span>
        {previewButton("Next version", IconChevronRightOutlineRegular, () => open(series[index+1].id), {disabled: index + 1 >= series.length})}
      </div>}
      {view && <time dateTime={record.time} title={new Date(record.time).toLocaleString()}>
        Saved {new Date(record.time).toLocaleTimeString()}
      </time>}
      <div className="dsh-science-preview-actions">
      {reference && previewButton("Compare versions", IconCompareSplitOutlineRegular,
        () => { setView(undefined); setCompare(v => !v); }, {"aria-pressed": compare})}
      {download("file",filename,"Download version")}
      <ArtifactMenu label="Artifact actions" title="Artifact actions" actions={[
        [view ? "Hide provenance" : "Provenance", () => {
          setCompare(false);
          setView(view ? undefined : "code");
        }],
        ["Rename", () => { naming.setError(""); setRename(filename); }, {separatorBefore: true}],
        ["Copy version reference", () => {
          void navigator.clipboard.writeText(artifactVersionToken(id)).catch(error => flags.setError(error.message));
        }],
        ["Export metadata", () => void save(url("metadata"),filename+".json"), {disabled: downloading}],
        action("Restore as new version", "restore"),
        action(record.starred ? "Unstar" : "Star", "starred"),
        action(record.hidden ? "Unhide" : "Hide", "hidden"),
        !!record.workspaceHash && ["Open workspace file", () => openFile(asset.path)],
      ]} />
      </div>
    </header>
    {toast}
    {flags.error && <p role="alert">{flags.error}</p>}
    {rename !== undefined && <Modal open title="Rename artifact" closeLabel="Cancel" onClose={cancelRename}
      footer={<><Button variant="outline" disabled={naming.busy} onClick={cancelRename}>Cancel</Button>
        <Button variant="primary" disabled={!canRename} onClick={saveName}>Rename</Button></>}>
      <form onSubmit={event => { event.preventDefault(); saveName(); }}>
        <Input aria-label="Artifact name" value={rename} maxLength={160} disabled={naming.busy} data-modal-autofocus
          onChange={event => setRename(event.currentTarget.value)} />
        {naming.error && <p role="alert">{naming.error}</p>}
      </form>
    </Modal>}
    {!view && textExtensions.has(ext) &&
      <ArchivedText url={url("text")} language={ext === "py" ? "python" : ext} />}
    {compare && reference && <section className="dsh-science-compare-controls" aria-label="Version comparison">
      <Menu {...menu} portal compact
        anchor={<Button size="sm" {...trigger}>Compare with v{artifactNumber(reference) || 1}</Button>}
        items={alternatives.map(v => ({id:v.id,label:"v" + (artifactNumber(v) || 1)}))}
        selectedId={reference.id} />
      <small>{reference.asset.sha256 === asset.sha256 ? "Identical files" : "Different files"}</small>
    </section>}
    {inline && !view && <div className={compare && reference ? "dsh-science-compare-images" : undefined}>
      <div>
        {compare && reference && <small>v{artifactNumber(record) || 1} · Current</small>}
        <img className="dsh-science-artifact-image" src={url("image")} alt={record.title}
          data-science-artifact-name={filename} data-science-artifact-title={record.title}
          data-science-artifact-version={id} data-science-artifact-session={session}
          data-science-recorded={!!cell && !!code}
          data-science-artifact-sha256={asset.sha256} />
      </div>
      {compare && reference && isImage(reference.asset.path) && <div>
        <small>v{artifactNumber(reference) || 1} · Reference</small>
        <img className="dsh-science-artifact-image" src={versionUrl(session,reference.id,"image")} alt="Comparison version" />
      </div>}
    </div>}
    {view && <>
      <div className="dsh-science-tabs">
        <SegmentedTabs label="Provenance" value={view} onChange={setView} items={[
          viewTab("code", "Code"), viewTab("log", "Execution Log"), viewTab("messages", "Messages"),
          viewTab("environment", "Environment"), viewTab("review", "Review"),
        ]} />
        {previewButton("Close provenance", IconCloseOutlineRegular, () => setView(undefined))}
      </div>
      <div key={view} role="tabpanel" aria-labelledby={tabs+"-"+view} id={tabs+"-"+view+"-panel"}>{panel()}</div>
    </>}
  </section>;
}

type ResearchTab = TabProps & {
  importHost: ImportNavigation;
  page: typeof notebook | typeof artifactPreview; navigation: TabInfo["tab"]["navigation"]; open: OpenScience;
  openFile: (path: string) => void; onBack: () => void; renderFactorySlot: RenderFactory;
};

function ResearchPane(tab: ResearchTab) {
  const { session, visible, modelSource } = tab;
  const { revision, params } = tab.navigation;
  const [index, setIndex] = useState<ResearchIndex>();
  const [detail, setDetail] = useState<Detail>();
  const [selection, setVersion] = useState(params?.version);
  const version = selection && uuidPattern.test(selection) ? selection : undefined;
  const [view,setView] = useState<View | undefined>(params?.provenance ? "code" : undefined);
  const [error, setError] = useState("");
  const { reviewer, openReviewer } = useReviewer(session, modelSource, tab.openSession);
  const [importOpen,setImportOpen] = useState(false);
  const [imports, setImports] = useState<Imports>();
  const [importRevision, setImportRevision] = useState<number>();
  const imported = importRevision === revision;
  const [nonce, refresh] = useReducer(n => n + 1, 0);
  useEffect(() => {
    if (visible) return loadUntilUnmount(endpoint(session), setIndex, setError, 2500);
  }, [session, visible, nonce]);
  useEffect(() => {
    setDetail(undefined);
    setError("");
    if (!version || !visible) return;
    return loadUntilUnmount(endpoint(session, {version}), setDetail, setError);
  }, [session, version, visible, nonce]);
  useEffect(() => {
    if (!imported || !visible) return;
    return loadUntilUnmount(endpoint(session, {view: "imports"}), setImports, setError);
  }, [session, imported, visible, nonce]);
  if (tab.page === artifactPreview) return <div className="dsh-science-research dsh-science-preview">
    {detail && detail.id === version && !error
      ? <Provenance key={detail.id} tab={tab} record={detail} versions={index?.versions ?? []}
          open={setVersion} refresh={refresh} view={view} setView={setView} />
      : <>{previewButton("All artifacts", IconChevronLeftOutlineRegular, tab.onBack)}
          {error ? <p role="alert">{error}</p> : <p role="status">{version
            ? "Loading version…" : "Select a saved version from the conversation or All artifacts."}</p>}</>}
  </div>;
  const show = (id: string) => tab.open(session, id);
  return <div className="dsh-science-research">
    <div className="dsh-science-actions">
      <Button onClick={() => setImportRevision(imported ? undefined : revision)}>
        {imported ? "Back to notebook" : "Imported"}
      </Button>
      <Button onClick={openReviewer}>Reviewer settings</Button>
      <Button onClick={() => { setError(""); refresh(); }}>Refresh</Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {reviewer}
    <div hidden={imported}>
      <Notebook session={session} refresh={refresh} suggestedNotebook={index?.cells.findLast(row=>row.notebook)?.notebook}>
        {index && (index.moreCells || index.cells.some(cell => cell.state !== "running")
          ? <a href={endpoint(session, { view: "notebooks" })} download>Download .ipynb</a>
          : <Button disabled title="No execution records to export">Download .ipynb</Button>)}
      </Notebook>
      {index?.moreCells && <p>Showing the latest 100 executions.</p>}
      {index ? cellRows(session, index.cells, show) : !error && <p>Loading notebook…</p>}
    </div>
    {imported && <><Button variant="outline" onClick={() => setImportOpen(true)}>Import conversations</Button>
      {importOpen && <ImportDialog close={() => setImportOpen(false)} host={tab.importHost} renderFactorySlot={tab.renderFactorySlot} />}
      {imports?.length ? imports.map(item => <details key={item.id} open>
      <summary>Claude Science · {item.messages.length} messages · {item.id.slice(0,8)}</summary>
      {item.id === session ? <>
        <p>Visible messages were copied into this chat. Archived tool calls are never replayed.</p>
        <ImportedActivity session={session} />
      </> : <p>This read-only transcript is separate from the active chat.</p>}
      {item.messages.map(m => <section key={m.index}><h4>{m.role === "user" ? "User" : "Assistant"}</h4>
        {messageText(m.text, show)}</section>)}
    </details>) : <p>{imports ? "No imported Claude Science sessions." : "Loading imported sessions…"}</p>}</>}

  </div>;
}

export type OpenScience = (session: string, version?: string) => boolean;

export type RenderFactory = (name:string, props:object) => ReactNode;

export function SavedArtifact(props: {
  session:string; version:string; open:OpenScience; renderFactorySlot: RenderFactory;
}) {
  const { session, version, open, renderFactorySlot } = props;
  const [file,setFile] = useState<Version | null>();
  useEffect(() => loadUntilUnmount(versionUrl(session, version, "summary"), setFile, () => setFile(null)), [session, version]);
  if (!file) return file === null ? <span>Version unavailable</span> : null;
  const name = file.title + " · v" + (artifactNumber(file) || 1);
  if (!isImage(file.asset.path)) {
    return <Button onClick={() => open(session,version)}><IconLayersOutlineRegular size={16} />{name}</Button>;
  }
  const preview = {url:versionUrl(session,version,"image"),name};
  return <span onClickCapture={event => {
    if (event.button === 0 && open(session,version)) event.stopPropagation();
  }}>{renderFactorySlot("conversation.images.content",{images:[{preview}],align:"start",thumbnail:true})}</span>;
}

export function registerResearch(ctx: ClientContext): OpenScience {
  const sidebar = ctx.sidebarRight;
  const open: OpenScience = (sessionId, version) => {
    if (version !== undefined && !uuidPattern.test(version)) return false;
    if (version) sidebar.openTabIn(sessionId, artifactPreview, { params: { version } });
    else sidebar.openTabIn(sessionId, notebook);
    return true;
  };
  ctx.inject(["sidebarRightTabs", "sessions", "uiWorkspace", "remote","remote:workspace"], scope => {
    for (const key of artifactTools) {
      registerSlot(scope, { name: "tool.call.toolview", key }, ArtifactTool);
    }
    scope.effect(() => followKernelCalls(sidebar.mounted, scope.sessions, open), "science: follow live kernel calls");
    for (const [kind, label, Icon, order, description] of [
      [notebook, "Notebook", IconListPenOutlineRegular, 40, "Run Python or R in this session"],
      [artifacts, "Artifacts", IconLayersOutlineRegular, 50, "Browse saved results in this workspace"],
      [artifactPreview, "Artifact preview", IconLayersOutlineRegular, 0, ""],
    ] as const) {
      const id = "@tcztzy/dsh-science/" + label.toLowerCase();
      const title = () => label;
      const preview = kind === artifactPreview;
      const guide = { id: kind, order, title, icon: Icon, description: () => description };
      // The sidebar service outlives this plugin, so we must unregister our tabs.
      scope.effect(() => scope.sidebarRightTabs.register({
        id, kind, title, keepMounted: !preview,
        guide: preview ? [] : [guide],
      }), "science: " + label + " tab");
      registerSlot(scope, {
        name: "sidebar.right.pane.tab.title", key: id,
      }, ({useTabInfo}: {useTabInfo: () => TabInfo}) => {
        const {tab} = useTabInfo();
        return <><Icon size={16} />{preview ? tab.navigation.params?.title ?? label : label}</>;
      });
      registerSlot(scope, {
        name: "sidebar.right.pane.tab", key: id,
      }, function Tab(props: SessionSlot & { useTabInfo: () => TabInfo }) {
        const { sessionId, useTabInfo, renderFactorySlot } = props;
        const { tab: { visible, navigation, actions } } = useTabInfo();
        const shared = {
          visible,
          openSession: async (id: string) => {
            await scope.sessions.refresh();
            scope.uiWorkspace.openSession(id);
          },
          fileActions: scope.get?.<FileActions>("fileActions"),
          modelSource: scope.get?.<ModelDirectorySource>("modelDirectories"),
        };
        if (kind === artifacts) return <ArtifactLibrary key={sessionId} session={sessionId} sessions={scope.sessions.list} {...shared}
          open={(owner,file,provenance) => sidebar.openTabIn(sessionId,artifactPreview,{
            params:{owner,version:file.id,title:file.name,provenance},
          })} />;
        const owner = navigation.params?.owner ?? sessionId;
        return <ResearchPane key={preview ? navigation.revision : sessionId} page={kind}
          session={owner} navigation={navigation} importHost={scope} {...shared} open={open} renderFactorySlot={renderFactorySlot}
          onBack={() => {
            sidebar.openTabIn(sessionId,artifacts);
            actions?.close();
          }}
          openFile={path => {
            if (path.split("/").some(part => !part || part === "." || part === "..")) return;
            sidebar.openResourceIn(sessionId, sessionFileAddress(owner,path));
          }} />;
      });
    }
    registerSlot(scope, {
      name: "conversation.chat.turnTail", id: "science:artifacts",
    }, function Results(props: SessionSlot & {
      turn: { turn: number }; useChat: (select: (chat: Chat) => string) => string;
    }) {
      const { sessionId, turn, useChat, renderFactorySlot } = props;
      const ids = useChat(chat => turnVersions(chat, turn.turn));
      return ids ? <div className="dsh-science-actions">{ids.split(" ").map(id =>
        <SavedArtifact key={id} session={sessionId} version={id} open={open} renderFactorySlot={renderFactorySlot} />)}</div> : null;
    });
    registerStyles(scope, styles, "science: notebook layout");
  });
  return open;
}
