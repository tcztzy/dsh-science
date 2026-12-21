import { Button, Checkbox, FileTypeIcon, IconEllipsisOutlineRegular, Input, Menu, MenuItemButton, Modal, SegmentedControl, Toast } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useReducer, useState, useSyncExternalStore } from "react";
import { Reviewer, type ModelDirectorySource } from "./Reviewer";
import type { Observable } from "./research-navigation";
import type { ResearchIndex, Version } from "../src/research";
import { isImage, latestArtifacts } from "../src/artifact-reference";
import { loadUntilUnmount, request, scienceEndpoint } from "./science-api";
import type { ArtifactCard, ArtifactLibrary as Catalog } from "../src/project-artifacts";

type SessionTitles = { byId: Readonly<Record<string, {displayTitle?: string}>> };
export type ArtifactSessions = Observable<SessionTitles>;
export const artifactEndpoint = (session: string, params?: Record<string, string>) =>
  scienceEndpoint("research", session, params);
export const versionUrl = (session: string, version: string, view: string) =>
  artifactEndpoint(session, {version, view});
type Open = (session: string, file: ArtifactCard, showProvenance?: boolean) => void;

export type FileActions = {
  save(source: { name: string; read(signal: AbortSignal): Promise<Blob> }, mode: "download"):
    Promise<{ status: "cancelled" | "requested" | "saved" }>;
};

export function browserDownload(href:string, name:string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = name;
  link.click();
}

export function useDownloads(actions?: FileActions) {
  const [notice, notify] = useState("");
  async function save(href: string, name: string, failure?: string) {
    notify("");
    try {
      if (!actions) return browserDownload(href,name);
      const { status } = await actions.save({name, async read(signal) {
        const response = await fetch(href,{signal,credentials:"same-origin"});
        if (!response.ok) throw new Error(failure);
        return response.blob();
      }}, "download");
      if (status !== "cancelled") notify(status === "saved" ? "Downloaded" : "Download started");
    } catch { notify("Download failed"); }
  }
  return { save, notify, toast: notice && <Toast text={notice} onDone={() => notify("")} /> };
}

type Action = [label: string, run: () => void, options?: { disabled?: boolean; separatorBefore?: boolean }];

export function ArtifactMenu({ label, title, actions }: { label: string; title?: string; actions: (Action | false)[] }) {
  const [open, setOpen] = useState(false);
  return <Menu open={open} onClose={() => setOpen(false)} align="end" portal compact
    anchor={<Button size="sm" className="dsh-science-preview-icon" aria-label={label} title={title}
      aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(v => !v)}><IconEllipsisOutlineRegular size={16} /></Button>}>
    {actions.map((action, index) => {
      if (!action) return null;
      const [label, run, options] = action;
      return <MenuItemButton key={index} {...options} onSelect={() => {
        setOpen(false);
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

function useArtifactSelection() {
  const [ids, setIds] = useState<Set<string>>();
  return {
    ids,
    start: (visible: string[]) => setIds(new Set(visible.length <= 50 ? visible : [])),
    close: () => setIds(undefined),
    checkbox: (id: string, label: string, disabled?: boolean) =>
      <div key={id}><Checkbox label={label} disabled={disabled} checked={!!ids?.has(id)}
        onChange={checked => setIds(current => {
          if (!current) return current;
          const next = new Set(current);
          if (checked) next.add(id);
          else next.delete(id);
          return next;
        })} /></div>,
  };
}

function DownloadArtifacts({ session, versions }: { session: string; versions: Version[] }) {
  const all = latestArtifacts(versions);
  const { ids, start, close, checkbox } = useArtifactSelection();
  if (!ids) return <Button onClick={() => start(all.filter(v => !v.hidden).map(v => v.id))}>
    Download artifacts
  </Button>;
  const selected = [...ids].filter(id => all.some(v => v.id === id));
  const url = new URL(artifactEndpoint(session, { view: "download-artifacts" }));
  selected.forEach(id => url.searchParams.append("id", id));
  return <section aria-label="Download artifacts">
    {all.map(v => checkbox(v.id, v.title + (v.hidden ? " (hidden)" : "")))}
    {selected.length > 0 && selected.length <= 50 && <a href={url.href} download>Download ({selected.length})</a>}
    {selected.length > 50 && <p role="status">Select at most 50 artifacts.</p>}
    <Button onClick={close}>Cancel</Button>
  </section>;
}

export function ArtifactLibrary({session, visible, sessions, open, openSession, fileActions, modelSource}: {
  session: string; visible: boolean; sessions: ArtifactSessions; open: Open; openSession: (id:string) => Promise<void>;
  fileActions?: FileActions; modelSource?: ModelDirectorySource;
}) {
  const {save, notify, toast} = useDownloads(fileActions);
  const [reviewer, setReviewer] = useState(false);
  const [versions,setVersions] = useState<Version[]>();
  const id = useId();
  const names = useSyncExternalStore(listener => sessions.subscribe(listener),() => sessions.getSnapshot()).byId;
  const [catalog,setCatalog] = useState<Catalog>();
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [view,setView] = useState<"grid" | "list">("grid");
  const [hidden,setHidden] = useState(false);
  const [retry,refresh] = useReducer(n => n+1, 0);
  const { ids, start, close, checkbox } = useArtifactSelection();
  const [exporting,setExporting] = useState(false);
  const entries = (catalog?.groups ?? []).flatMap(g => g.files.map(file => ({file,key:g.sessionId+":"+file.id,session:g.sessionId})));
  const chosen = ids ? entries.filter(e => ids.has(e.key)) : [];
  async function exportSession() {
    try {
      setVersions((await request<ResearchIndex>(artifactEndpoint(session))).versions);
    } catch { notify("Could not load the session's artifacts"); }
  }
  async function exportWorkspace() {
    if (!chosen.length || chosen.length > 50 || exporting) return;
    const url = new URL(scienceEndpoint("project-artifacts",session,{view:"download"}));
    chosen.forEach(entry => url.searchParams.append("entry",entry.key));
    setExporting(true);
    try {
      await save(url.href, "workspace-artifacts.zip");
      close();
    } finally { setExporting(false); }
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
  const groups = (catalog?.groups ?? []).map(g => ({
    ...g, files: g.files.filter(f => f.hidden === hidden && f.name.toLowerCase().includes(search)),
  })).filter(g => g.files.length);
  const count = groups.reduce((n,g) => n+g.files.length,0);
  const library = <section className="dsh-science-library dsh-science-preview" aria-label="Artifact library">
    <header className="dsh-science-library-toolbar">
      <Input type="search" aria-label="Search artifacts" placeholder="Search artifacts…" value={query}
        onChange={event => setQuery(event.currentTarget.value)} />
      <SegmentedControl id={id} label="Artifact layout" value={view} onChange={setView}
        options={[{value:"grid",label:"Grid"},{value:"list",label:"List"}]} />
      <ArtifactMenu label="Library actions" actions={[
        [hidden ? "Show visible artifacts" : "Show hidden artifacts", () => setHidden(!hidden)],
        ["Download workspace artifacts", () => start(entries.filter(e => !e.file.hidden).map(e => e.key)),
          { disabled: !catalog?.workspace || !entries.length }],
        ["Download session artifacts", () => void exportSession()],
        ["Refresh artifacts", refresh],
        ["Reviewer settings", () => setReviewer(true), {separatorBefore: true}],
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
      {groups.map(group => <details key={group.sessionId} open className="dsh-science-file-group">
        <summary><span>{names[group.sessionId]?.displayTitle ?? (group.sessionId === session ? "Current session" : "Session " + group.sessionId.slice(-8))}</span>
          <small>{group.files.length}</small></summary>
        <ul className="dsh-science-file-items" data-view={view}>
          {group.files.map(file => <Card key={file.id} session={group.sessionId} file={file} view={view} open={open}
            source={() => void openSession(group.sessionId).catch(() => notify("Could not open the source session"))}
            download={() => save(versionUrl(group.sessionId,file.id,"file"), file.name)} />)}
        </ul>
      </details>)}
    </div>
    {ids && <Modal open title="Download workspace artifacts" closeLabel="Cancel"
      onClose={() => { if (!exporting) close(); }} footer={<>
        <Button disabled={exporting} onClick={close}>Cancel</Button>
        <Button variant="primary" disabled={exporting || !chosen.length || chosen.length > 50}
          onClick={() => void exportWorkspace()}>Download ({chosen.length})</Button>
      </>}>
      {chosen.length > 50 && <p role="status">Select at most 50 artifacts.</p>}
      {entries.map(({file,key,session:owner}) => checkbox(key,
        file.name + (file.hidden ? " (hidden)" : "") + " · " + (names[owner]?.displayTitle ?? owner), exporting))}
    </Modal>}
  </section>;
  return <>
    {library}
    {reviewer && <Reviewer session={session} source={modelSource} close={() => setReviewer(false)} />}
    {toast}
    {versions && <Modal open title="Download session artifacts" closeLabel="Close" onClose={() => setVersions(undefined)}
      footer={<Button onClick={() => setVersions(undefined)}>Close</Button>}>
      {versions.length ? <DownloadArtifacts session={session} versions={versions} /> : <p>No saved session artifacts.</p>}
    </Modal>}
  </>;
}
