import { Button, Checkbox, FileTypeIcon, IconEllipsisOutlineRegular, Input, Menu, MenuItemButton, Modal, SegmentedControl } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import type { ArtifactCard, ArtifactLibrary as Catalog } from "../src/project-artifacts";

type SessionTitles = { byId: Readonly<Record<string, {displayTitle?: string}>> };
export type ArtifactSessions = { getSnapshot(): SessionTitles; subscribe(listener: () => void): () => void };
export const artifactEndpoint = (session: string, params: Record<string, string>) =>
  new URL("api/dsh-science/research?" + new URLSearchParams({sessionId:session,...params}),document.baseURI).href;
type Open = (session: string, file: ArtifactCard, showProvenance?: boolean) => void;
const isImage = (path: string) => /\.(png|jpe?g|webp)$/iu.test(path);

function Card({ session, file, view, open, source, download }: {
  session: string; file: ArtifactCard; view: "grid" | "list"; open: Open; source: () => void; download: () => Promise<void>;
}) {
  const [menu,setMenu] = useState(false);
  const [broken,setBroken] = useState(false);
  const fileIcon = <FileTypeIcon path={file.path} size={view === "grid" ? 24 : 16} />;
  return <li className="dsh-science-file-card">
    <button type="button" className="dsh-science-file-open" title={file.name} onClick={() => open(session,file)}>
      {view === "grid" ? <div className="dsh-science-file-thumb">
        {isImage(file.path) && !broken ? <img loading="lazy" alt="" src={artifactEndpoint(session,{version:file.id,view:"image"})}
          onError={() => setBroken(true)} /> : fileIcon}
      </div> : fileIcon}
      <span className="dsh-science-file-details">
        <span className="dsh-science-file-name">{file.name}</span>
        {file.versionCount > 1 && <small>v{file.version} · {file.versionCount} versions</small>}
      </span>
    </button>
    <Menu open={menu} onClose={() => setMenu(false)} align="end" portal compact
      anchor={<Button variant="ghost" size="sm" className="dsh-science-preview-icon" aria-label={file.name + " actions"}
        aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><IconEllipsisOutlineRegular size={16} /></Button>}>
      <MenuItemButton onSelect={() => { setMenu(false); open(session,file); }}>Open preview</MenuItemButton>
      <MenuItemButton onSelect={() => { setMenu(false); open(session,file,true); }}>Provenance</MenuItemButton>
      <MenuItemButton onSelect={() => { setMenu(false); source(); }}>Open source session</MenuItemButton>
      <MenuItemButton onSelect={() => { setMenu(false); void download(); }}>Download</MenuItemButton>
    </Menu>
  </li>;
}

export function ArtifactLibrary({ session, visible, sessions, open, source, download, onExportSession, onReviewerSettings, onExportWorkspace }: {
  session: string; visible: boolean; sessions: ArtifactSessions; open: Open; source: (id: string) => void;
  download: (id: string, file: ArtifactCard) => Promise<void>; onExportSession: () => void; onReviewerSettings: () => void; onExportWorkspace: (url: string) => Promise<void>;
}) {
  const id = useId();
  const names = useSyncExternalStore(listener => sessions.subscribe(listener),() => sessions.getSnapshot()).byId;
  const [catalog,setCatalog] = useState<Catalog>();
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [view,setView] = useState<"grid" | "list">("grid");
  const [hidden,setHidden] = useState(false);
  const [menu,setMenu] = useState(false);
  const [retry,refresh] = useState(0);
  const [selection,setSelection] = useState<Set<string>>();
  const [exporting,setExporting] = useState(false);
  const entries = (catalog?.groups ?? []).flatMap(g => g.files.map(file => ({file,key:g.sessionId+":"+file.id,session:g.sessionId})));
  const chosen = selection ? entries.filter(e => selection.has(e.key)) : [];
  async function exportWorkspace() {
    if (!chosen.length || chosen.length > 50 || exporting) return;
    const params = new URLSearchParams({sessionId:session,view:"download"});
    chosen.forEach(entry => params.append("entry",entry.key));
    setExporting(true);
    try {
      await onExportWorkspace(new URL("api/dsh-science/project-artifacts?" + params,document.baseURI).href);
      setSelection(undefined);
    } finally { setExporting(false); }
  }
  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const url = new URL("api/dsh-science/project-artifacts?" + new URLSearchParams({sessionId:session}),document.baseURI);
    let busy = false;
    const load = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try {
        const result = await fetch(url,{credentials:"same-origin",signal:controller.signal});
        if (!result.ok) throw new Error();
        const next: Catalog = await result.json();
        if (!controller.signal.aborted) { setCatalog(next); setError(""); }
      } catch {
        if (!controller.signal.aborted) setError("Could not load artifacts.");
      } finally { busy = false; }
    };
    void load();
    const timer = setInterval(() => void load(),5000);
    return () => { clearInterval(timer); controller.abort(); };
  },[session,visible,retry]);
  const groups = (catalog?.groups ?? []).map(g => ({...g,files:g.files.filter(f =>
    f.hidden === hidden && f.name.toLowerCase().includes(query.trim().toLowerCase()))})).filter(g => g.files.length);
  const count = groups.reduce((n,g) => n+g.files.length,0);
  return <section className="dsh-science-library dsh-science-preview" aria-label="Artifact library">
    <header className="dsh-science-library-toolbar">
      <Input type="search" aria-label="Search artifacts" placeholder="Search artifacts…" value={query}
        onChange={event => setQuery(event.currentTarget.value)} />
      <SegmentedControl id={id} label="Artifact layout" value={view} onChange={setView}
        options={[{value:"grid",label:"Grid"},{value:"list",label:"List"}]} />
      <Menu open={menu} onClose={() => setMenu(false)} align="end" portal compact
        anchor={<Button variant="ghost" size="sm" className="dsh-science-preview-icon" aria-label="Library actions"
          aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}><IconEllipsisOutlineRegular size={16} /></Button>}>
        <MenuItemButton onSelect={() => { setMenu(false); setHidden(!hidden); }}>
          {hidden ? "Show visible artifacts" : "Show hidden artifacts"}
        </MenuItemButton>
        <MenuItemButton disabled={!catalog?.workspace || !entries.length} onSelect={() => {
          setMenu(false);
          const visible = entries.filter(e => !e.file.hidden);
          setSelection(new Set(visible.length <= 50 ? visible.map(e => e.key) : []));
        }}>Download workspace artifacts</MenuItemButton>
        <MenuItemButton onSelect={() => { setMenu(false); onExportSession(); }}>Download session artifacts</MenuItemButton>
        <MenuItemButton onSelect={() => { setMenu(false); refresh(n => n+1); }}>Refresh artifacts</MenuItemButton>
        <MenuItemButton separatorBefore onSelect={() => { setMenu(false); onReviewerSettings(); }}>Reviewer settings</MenuItemButton>
      </Menu>
    </header>
    <div className="dsh-science-library-summary">
      <span title={catalog?.workspace}>{catalog?.workspace ? catalog.workspace + " · " : ""}{catalog?.workspace ? "Workspace artifacts" : "Session artifacts"}</span>
      {catalog && <small>{count} {hidden ? "hidden " : ""}{count === 1 ? "artifact" : "artifacts"}</small>}
    </div>
    <div className="dsh-science-library-body" role="tabpanel" id={id + "-" + view + "-panel"} aria-labelledby={id + "-" + view}>
      {error && <p role="alert">{error} <Button variant="ghost" size="sm" onClick={() => refresh(n => n+1)}>Retry</Button></p>}
      {!catalog && !error && <p role="status">Loading artifacts…</p>}
      {!!catalog?.unavailable && <p role="status">Some sessions could not be loaded.</p>}
      {catalog && !count && <p>{query ? "No matching artifacts." : hidden ? "No hidden artifacts." : "No saved artifacts."}</p>}
      {groups.map(group => <details key={group.sessionId} open className="dsh-science-file-group">
        <summary><span>{names[group.sessionId]?.displayTitle ?? (group.sessionId === session ? "Current session" : "Session " + group.sessionId.slice(-8))}</span>
          <small>{group.files.length}</small></summary>
        <ul className="dsh-science-file-items" data-view={view}>
          {group.files.map(file => <Card key={file.id} session={group.sessionId} file={file} view={view} open={open}
            source={() => source(group.sessionId)} download={() => download(group.sessionId,file)} />)}
        </ul>
      </details>)}
    </div>
    {selection && <Modal open title="Download workspace artifacts" closeLabel="Cancel"
      onClose={() => { if (!exporting) setSelection(undefined); }} footer={<>
        <Button variant="ghost" disabled={exporting} onClick={() => setSelection(undefined)}>Cancel</Button>
        <Button variant="primary" disabled={exporting || !chosen.length || chosen.length > 50}
          onClick={() => void exportWorkspace()}>Download ({chosen.length})</Button>
      </>}>
      {chosen.length > 50 && <p role="status">Select at most 50 artifacts.</p>}
      {entries.map(({file,key,session:owner}) => <div key={key}><Checkbox
        label={file.name + (file.hidden ? " (hidden)" : "") + " · " + (names[owner]?.displayTitle ?? owner)}
        checked={selection.has(key)} disabled={exporting} onChange={checked => setSelection(current => {
          if (!current) return current;
          const next = new Set(current);
          if (checked) next.add(key);
          else next.delete(key);
          return next;
        })} /></div>)}
    </Modal>}
  </section>;
}
