import { Button, Checkbox, FileTypeIcon, IconEllipsisOutlineRegular, Input, Menu, MenuItemButton, Modal, SegmentedControl, Toast } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useReducer, useState } from "react";
import { useReviewer } from "./Reviewer";
import type { TabProps } from "./research";
import { useMenu, useSnapshot, type ResearchSessions } from "./research-navigation";
import type { ResearchIndex } from "../src/research";
import { isImage, latestArtifacts } from "../src/artifact-reference";
import { loadUntilUnmount, request, scienceEndpoint } from "./science-api";
import type { ArtifactCard, ArtifactLibrary as Catalog } from "../src/project-artifacts";

export const artifactEndpoint = (session: string, params?: Record<string, string>) =>
  scienceEndpoint("research", session, params);
export const versionUrl = (session: string, version: string, view: string) =>
  artifactEndpoint(session, {version, view});
type Open = (session: string, file: ArtifactCard, showProvenance?: boolean) => void;

export type FileActions = {
  save(source: { name: string; read(signal: AbortSignal): Promise<Blob> }, mode: "download"):
    Promise<{ status: "cancelled" | "requested" | "saved" }>;
};

function browserDownload(href:string, name:string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
}

export function useDownloads(actions?: FileActions, failure?: string) {
  const [notice, notify] = useState("");
  const [downloading, setDownloading] = useState(false);
  async function save(href: string, name: string) {
    notify("");
    try {
      if (!actions) return browserDownload(href,name);
      setDownloading(true);
      const { status } = await actions.save({name, async read(signal) {
        const response = await fetch(href,{signal,credentials:"same-origin"});
        if (!response.ok) throw new Error(failure);
        return response.blob();
      }}, "download");
      if (status !== "cancelled") notify(status === "saved" ? "Downloaded" : "Download started");
    } catch { notify("Download failed"); }
    finally { setDownloading(false); }
  }
  return { save, downloading, notify, toast: notice && <Toast text={notice} onDone={() => notify("")} /> };
}

export type ArtifactAction = [label: string, run: () => void, options?: { disabled?: boolean; separatorBefore?: boolean }];

export function ArtifactMenu({ label, title, actions }: { label: string; title?: string; actions: (ArtifactAction | false)[] }) {
  const { menu, trigger } = useMenu();
  return <Menu {...menu} align="end" portal compact
    anchor={<Button size="sm" className="dsh-science-preview-icon" aria-label={label} title={title}
      {...trigger}><IconEllipsisOutlineRegular size={16} /></Button>}>
    {actions.map((action, index) => {
      if (!action) return null;
      const [label, run, options] = action;
      return <MenuItemButton key={index} {...options} onSelect={() => {
        menu.onClose();
        run();
      }}>{label}</MenuItemButton>;
    })}
  </Menu>;
}

function Card({ session, file, view, open, source, download }: {
  session: string; file: ArtifactCard; view: "grid" | "list"; open: Open; source: () => void; download: () => Promise<void>;
}) {
  const [broken,setBroken] = useState(false);
  const fileIcon = <FileTypeIcon path={file.path} size={view === "grid" ? 24 : 16} />;
  return <li className="dsh-science-file-card">
    <button type="button" className="dsh-science-file-open" title={file.name} onClick={() => open(session,file)}>
      {view === "grid" ? <div className="dsh-science-file-thumb">
        {isImage(file.path) && !broken ? <img loading="lazy" alt="" src={versionUrl(session,file.id,"image")}
          onError={() => setBroken(true)} /> : fileIcon}
      </div> : fileIcon}
      <span className="dsh-science-file-details">
        <span className="dsh-science-file-name">{file.name}</span>
        {file.versionCount > 1 && <small>v{file.version} · {file.versionCount} versions</small>}
      </span>
    </button>
    <ArtifactMenu label={file.name + " actions"} actions={[
      ["Open preview", () => open(session,file)],
      ["Provenance", () => open(session,file,true)],
      ["Open source session", source],
      ["Download", () => void download()],
    ]} />
  </li>;
}

type DownloadEntry = { id: string; title: string; hidden?: boolean; owner?: string };

function DownloadSelection({session, entries, workspace}: {
  session: string; entries: DownloadEntry[]; workspace?: { close: () => void; save: (href: string, name: string) => Promise<void> };
}) {
  const initial = () => {
    const visible = entries.filter(e => !e.hidden).map(e => e.id);
    return new Set(visible.length <= 50 ? visible : []);
  };
  const [ids, setIds] = useState(() => workspace ? initial() : undefined);
  const [busy, setBusy] = useState(false);
  if (!ids) return <Button onClick={() => setIds(initial)}>Download artifacts</Button>;
  // Workspace exports follow catalog order. Session exports follow selection order.
  const available = entries.map(entry => entry.id);
  const selected = workspace ? available.filter(id => ids.has(id)) : [...ids].filter(id => available.includes(id));
  const count = selected.length;
  const disabled = busy || !count || count > 50;
  const label = <>Download ({count})</>;
  const warning = count > 50 && <p role="status">Select at most 50 artifacts.</p>;
  function downloadUrl() {
    const url = new URL(workspace ? scienceEndpoint("project-artifacts", session, {view:"download"})
      : artifactEndpoint(session, {view:"download-artifacts"}));
    for (const id of selected) url.searchParams.append(workspace ? "entry" : "id", id);
    return url.href;
  }
  const list = entries.map(({ id, title, hidden, owner }) => <div key={id}>
    <Checkbox label={title + (hidden ? " (hidden)" : "") + (owner !== undefined ? " · " + owner : "")}
      disabled={busy} checked={ids.has(id)} onChange={checked => setIds(current => {
        if (!current) return current;
        const next = new Set(current);
        if (checked) next.add(id);
        else next.delete(id);
        return next;
      })} />
  </div>);
  if (!workspace) return <section aria-label="Download artifacts">
    {list}
    {!disabled && <a href={downloadUrl()} download>{label}</a>}
    {warning}
    <Button onClick={() => setIds(undefined)}>Cancel</Button>
  </section>;
  const { close, save } = workspace;
  async function download() {
    if (disabled) return;
    setBusy(true);
    await save(downloadUrl(), "workspace-artifacts.zip");
    close();
  }
  return <Modal open title="Download workspace artifacts" closeLabel="Cancel"
    onClose={() => { if (!busy) close(); }} footer={<>
      <Button disabled={busy} onClick={close}>Cancel</Button>
      <Button variant="primary" disabled={disabled} onClick={() => void download()}>{label}</Button>
    </>}>
    {warning}
    {list}
  </Modal>;
}

export function ArtifactLibrary(props: TabProps & { sessions: ResearchSessions["list"]; open: Open }) {
  const {session, visible, sessions, open, openSession, modelSource} = props;
  const {save, notify, toast} = useDownloads(props.fileActions);
  const { reviewer, openReviewer } = useReviewer(session, modelSource, openSession);
  const [files,setFiles] = useState<DownloadEntry[]>();
  const id = useId();
  const names = useSnapshot(sessions).byId;
  const [catalog,setCatalog] = useState<Catalog>();
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [view,setView] = useState<"grid" | "list">("grid");
  const [hidden,setHidden] = useState(false);
  const [retry,refresh] = useReducer(n => n+1, 0);
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const groups = catalog?.groups ?? [];
  async function exportSession() {
    try {
      const { versions } = await request<ResearchIndex>(artifactEndpoint(session));
      setFiles(latestArtifacts(versions));
    } catch { notify("Could not load the session's artifacts"); }
  }
  useEffect(() => {
    if (!visible) return;
    const url = scienceEndpoint("project-artifacts",session);
    let busy = false;
    return loadUntilUnmount(signal => {
      if (busy || document.hidden) return;
      busy = true;
      return request<Catalog>(url, signal).finally(() => { busy = false; });
    }, next => {
      setCatalog(next);
      setError("");
    }, () => setError("Could not load artifacts."), 5000);
  },[session,visible,retry]);
  const search = query.trim().toLowerCase();
  const filtered = groups.map(g => ({
    ...g, files: g.files.filter(f => f.hidden === hidden && f.name.toLowerCase().includes(search)),
  })).filter(g => g.files.length);
  const count = filtered.reduce((n,g) => n+g.files.length,0);
  const library = <section className="dsh-science-library dsh-science-preview" aria-label="Artifact library">
    <header className="dsh-science-library-toolbar">
      <Input type="search" aria-label="Search artifacts" placeholder="Search artifacts…" value={query}
        onChange={event => setQuery(event.currentTarget.value)} />
      <SegmentedControl id={id} label="Artifact layout" value={view} onChange={setView}
        options={[{value:"grid",label:"Grid"},{value:"list",label:"List"}]} />
      <ArtifactMenu label="Library actions" actions={[
        [hidden ? "Show visible artifacts" : "Show hidden artifacts", () => setHidden(!hidden)],
        ["Download workspace artifacts", () => setWorkspaceOpen(true),
          { disabled: !catalog?.workspace || !groups.length }],
        ["Download session artifacts", () => void exportSession()],
        ["Refresh artifacts", refresh],
        ["Reviewer settings", openReviewer, {separatorBefore: true}],
      ]} />
    </header>
    <div className="dsh-science-library-summary">
      <span title={catalog?.workspace}>{catalog?.workspace ? catalog.workspace + " · " : ""}{catalog?.workspace ? "Workspace artifacts" : "Session artifacts"}</span>
      {catalog && <small>{count} {hidden ? "hidden " : ""}{count === 1 ? "artifact" : "artifacts"}</small>}
    </div>
    <div className="dsh-science-library-body" role="tabpanel" id={id + "-" + view + "-panel"} aria-labelledby={id + "-" + view}>
      {error && <p role="alert">{error} <Button size="sm" onClick={refresh}>Retry</Button></p>}
      {!catalog && !error && <p role="status">Loading artifacts…</p>}
      {!!catalog?.unavailable && <p role="status">Some sessions could not be loaded.</p>}
      {catalog && !count && <p>{query ? "No matching artifacts." : hidden ? "No hidden artifacts." : "No saved artifacts."}</p>}
      {filtered.map(group => <details key={group.sessionId} open className="dsh-science-file-group">
        <summary><span>{names[group.sessionId]?.displayTitle ?? (group.sessionId === session ? "Current session" : "Session " + group.sessionId.slice(-8))}</span>
          <small>{group.files.length}</small></summary>
        <ul className="dsh-science-file-items" data-view={view}>
          {group.files.map(file => <Card key={file.id} session={group.sessionId} file={file} view={view} open={open}
            source={() => void openSession(group.sessionId).catch(() => notify("Could not open the source session"))}
            download={() => save(versionUrl(group.sessionId,file.id,"file"), file.name)} />)}
        </ul>
      </details>)}
    </div>
    {workspaceOpen && <DownloadSelection session={session} workspace={{save,close:() => setWorkspaceOpen(false)}}
      entries={groups.flatMap(({sessionId,files}) => files.map(file => ({
        id: sessionId+":"+file.id, hidden:file.hidden, title:file.name, owner:names[sessionId]?.displayTitle ?? sessionId,
      })))} />}
  </section>;
  return <>
    {library}
    {reviewer}
    {toast}
    {files && <Modal open title="Download session artifacts" closeLabel="Close" onClose={() => setFiles(undefined)}
      footer={<Button onClick={() => setFiles(undefined)}>Close</Button>}>
      {files.length ? <DownloadSelection session={session} entries={files} /> : <p>No saved session artifacts.</p>}
    </Modal>}
  </>;
}
