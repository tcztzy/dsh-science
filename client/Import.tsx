import { Button, Checkbox, Menu, Modal, Input, Toast } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fetchJson, loadUntilUnmount, post, useAction } from "./science-api";
import { registerSlot, type ClientServices, type ClientContext } from "./slots";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import type { RenderFactory } from "./research";
import { useMenu, useSnapshot } from "./research-navigation";
import { useT, errorText } from "./locale";

type Conversation = { id:string; title:string; imported:boolean; kind?:string; hidden?:boolean; projectId?:string; projectName?:string };
type Workspace = { id:string; title:string; directory:string };
type Catalog = { conversations: Conversation[]; workspaces: Workspace[] };
type RemoteResult<T> = {ok:true; value:T} | {ok:false; error:{message:string}};
export type ImportRemote = { workspace: {
  create(input:{path:string}):Promise<RemoteResult<{workspace:{workspaceId:string;title:string;path:string};created:boolean}>>;
  rename(input:{workspaceId:string;title:string}):Promise<RemoteResult<unknown>>;
} };
type Result = { id:string; error?:string; existing?:boolean; archived?:number; messages?:number; artifacts?:number; missing?:number; missingPreviews?:number };
function call<T>(query: string, init: RequestInit) {
  const endpoint = new URL("api/dsh-science/import" + query, document.baseURI);
  return fetchJson<T>(endpoint, { credentials: "same-origin", ...init }, "import.unavailable");
}

export type ImportNavigation = {
  remote: ImportRemote;
  sessions: Pick<ClientServices["sessions"], "refresh">;
  uiWorkspace: ClientServices["uiWorkspace"];
};

export function ImportDialog({ close, host, renderFactorySlot }: { close: () => void; host: ImportNavigation; renderFactorySlot:RenderFactory }) {
  const t = useT();
  const [catalog,setCatalog] = useState<Catalog>();
  const [workspace,setWorkspace] = useState("");
  const [selected,setSelected] = useState<string[]>([]);
  const [results,setResults] = useState<Result[]>();
  const [merge,setMerge] = useState(false);
  const [newProject,setNewProject] = useState(false);
  const [picking,setPicking] = useState(false);
  const [directory,setDirectory] = useState("");
  const [name,setName] = useState("");
  const [created,setCreated] = useState<string>();
  const { menu, trigger } = useMenu(id => { setWorkspace(id); setMerge(false); setNewProject(false); setPicking(false); });
  const [search,setSearch] = useState("");
  const { busy: pending, run, error, setError } = useAction();
  useEffect(() => loadUntilUnmount(signal => call<Catalog>("?includeHidden=true", {signal}), data => {
    setCatalog(data);
  }, setError), [setError]);
  const sources = new Map<string | undefined,{label:string;conversations:Conversation[]}>();
  for (const conversation of catalog?.conversations ?? []) {
    let source = sources.get(conversation.projectId);
    if (!source) {
      source = {label:conversation.projectId ? `${conversation.projectName ?? t("import.unnamedProject")} (${conversation.projectId})` : t("import.noProject"),conversations:[]};
      sources.set(conversation.projectId,source);
    }
    source.conversations.push(conversation);
  }
  const selectedSources = [...sources.values()].map(source => ({...source,
    count:source.conversations.filter(c => selected.includes(c.id)).length})).filter(source => source.count);
  function select(ids:string[]) { setSelected(ids); setMerge(false); }
  function beginNewProject() {
    const named = catalog?.conversations.find(c => selected.includes(c.id))?.projectName;
    setName(selectedSources.length === 1 ? named ?? "" : "");
    setDirectory(""); setCreated(undefined); setNewProject(true); setMerge(false);
  }
  function createProject() {
    void run(async () => {
      let id = created;
      if (!id) {
        const result = await host.remote.workspace.create({path:directory});
        if (!result.ok) throw new Error(result.error.message);
        const row = result.value.workspace;
        id = row.workspaceId;
        setCatalog(data => data && ({...data,workspaces:[...data.workspaces.filter(w => w.id !== id),
          {id:row.workspaceId,title:row.title,directory:row.path}]}));
        setWorkspace(id);
        setMerge(false);
        if (!result.value.created) {
          setNewProject(false);
          setError(["import.folderAlreadyInProject", {name:row.title}]);
          setWorkspace("");
          return;
        }
        setCreated(id);
      }
      if (name.trim()) {
        const result = await host.remote.workspace.rename({workspaceId:id,title:name.trim()});
        if (!result.ok) return setError(["import.projectRenameFailed", {error:result.error.message}]);
        setCatalog(data => data && ({...data,workspaces:data.workspaces.map(w => w.id === id ? {...w,title:name.trim()} : w)}));
      }
      setNewProject(false);
    });
  }
  function importSelected() {
    void run(async () => {
      setResults([]);
      try {
        for (let offset = 0; offset < selected.length; offset += 50) {
          const batch = selected.slice(offset,offset + 50);
          const value = await call<{results:Result[]}>("", post({ workspace, sessions: batch }));
          setResults(rows => [...(rows ?? []),...value.results]);
        }
      } finally {
        // Earlier batches can already be attached when a later request fails.
        await host.sessions.refresh();
      }
    });
  }
  const available = catalog?.conversations.filter(c => !c.imported) ?? [];
  const visible = catalog?.conversations.filter(c => c.title.toLowerCase().includes(search.toLowerCase())) ?? [];

  const dismiss = () => { if (!pending) close(); };
  return <Modal open title={t("import.title")} closeLabel={t("close")} onClose={dismiss}
    className="dsh-science-import" contentClassName="dsh-science-import-content"
    description={t("import.description")}
    footer={<>
      <Button variant="outline" disabled={pending} onClick={dismiss}>{results ? t("import.done") : t("cancel")}</Button>
      {results && <Button variant="outline" disabled={pending} onClick={() => {
        const completed = new Set(results.filter(row => !row.error).map(row => row.id));
        setCatalog(data => data && ({...data,conversations:data.conversations.map(c => completed.has(c.id) ? {...c,imported:true} : c)}));
        select(selected.filter(id => !completed.has(id)));
        setResults(undefined);
      }}>{t("back")}</Button>}
      {!results && <Button variant="primary" disabled={!workspace || !selected.length || pending || newProject || (selectedSources.length > 1 && !merge)}
        onClick={importSelected}>{pending ? t("import.inProgress") : selected.length ? t("import.startWithSelection", {count:selected.length}) : t("import.start")}</Button>}
    </>}>
    <p>{t("import.privacyNotice")}</p>
    {pending && results && <p role="status">{t("import.progress", {count:results?.length ?? 0,total:selected.length})}</p>}
    {error && <p role="alert">{errorText(t,error)}</p>}
    {!catalog && !error && <p role="status">{t("import.searchingForLocalConversations")}</p>}
    {catalog && !results && <>
      <div className="dsh-science-import-target"><span>{t("import.destinationProject")} </span><Menu {...menu}
        anchor={<Button data-modal-autofocus variant="outline" disabled={pending} onClick={trigger.onClick}>
          {catalog.workspaces.find(w => w.id === workspace)?.title ?? t("import.chooseProject")}</Button>}
        items={catalog.workspaces.map(w => ({id:w.id,label:`${w.title} — ${w.directory}`}))} selectedId={workspace} />
        <Button variant="outline" disabled={pending} onClick={beginNewProject}>{t("import.newProject")}</Button>
      </div>
      {newProject && <div className="dsh-science-import-new">
        <Input aria-label={t("import.newProjectName")} placeholder={t("import.useFolderName")} value={name} disabled={pending}
          onChange={e => setName(e.currentTarget.value)} />
        <Button variant="outline" disabled={pending || !!created} onClick={() => setPicking(true)}>{t("import.chooseFolder")}</Button>
        {directory && <p>{directory}</p>}
        {created && <p role="status">{t("import.projectCreated")}</p>}
        <Button disabled={pending || !directory} onClick={createProject}>{created ? t("import.saveProjectName") : t("import.createProject")}</Button>
        <Button variant="outline" disabled={pending} onClick={() => {setNewProject(false);setPicking(false);}}>{t("import.cancelProjectCreation")}</Button>
      </div>}
      {renderFactorySlot("directory.browser",{open:picking,busy:pending,onPicked:(path:string) => {
        setDirectory(path); setPicking(false);
      },onCancel:() => setPicking(false),onError:(message:string) => {setPicking(false);setError(message);}})}
      {selectedSources.length > 1 && <div>
        <p>{t("import.selectedSourceProjects", {sources:selectedSources.map(source => `${source.label}: ${source.count}`).join("; ")})}</p>
        <Checkbox label={t("import.mergeSourceProjects", {name:catalog.workspaces.find(w => w.id === workspace)?.title ?? t("import.selectedDestination")})}
          checked={merge} disabled={pending || newProject || !workspace} onChange={setMerge} />
      </div>}
      {!catalog.conversations.length && <p>{t("import.noLocalConversationsFound")}</p>}
      <Input type="search" disabled={pending || newProject} aria-label={t("import.searchConversations")} placeholder={t("import.searchConversations")} value={search}
        onChange={e => setSearch(e.currentTarget.value)} />
      <Checkbox label={t("import.selectAllUnimportedConversations", {count:available.length})} checked={available.length > 0 && available.every(c => selected.includes(c.id))}
        disabled={pending || newProject || !available.length} onChange={on => select(on ? available.map(c => c.id) : [])} />
      {[...sources.entries()].map(([id,source]) => {
        const rows = visible.filter(c => c.projectId === id);
        const unimported = source.conversations.filter(c => !c.imported);
        return rows.length > 0 && <fieldset key={id ?? "no-project"} disabled={pending || newProject}>
          <legend>{source.label}</legend>
          <Checkbox label={t("import.selectAllFromProject", {name:source.label,count:unimported.length})}
            checked={unimported.length > 0 && unimported.every(c => selected.includes(c.id))}
            disabled={!unimported.length} onChange={on => {
              const ids = new Set(unimported.map(c => c.id));
              select(on ? [...new Set([...selected,...ids])] : selected.filter(value => !ids.has(value)));
            }} />
          {rows.map(c => <div key={c.id}><Checkbox checked={c.imported || selected.includes(c.id)}
            label={c.title + (c.kind ? ` (${c.kind})` : "") + (c.hidden ? ` (${t("import.hiddenConversation")})` : "") + (c.imported ? ` (${t("import.alreadyImported")})` : "")}
            disabled={c.imported} onChange={on => select(on ? [...selected,c.id] : selected.filter(value => value !== c.id))} /></div>)}
        </fieldset>;
      })}
    </>}
    {catalog && results && <ul>{results.map(row => {
      const title = catalog.conversations.find(c => c.id === row.id)?.title ?? t("import.conversation");
      if (row.error) return <li key={row.id}>{title} <span role="status">{row.error}</span></li>;
      const details = row.existing ? [t("importResult.alreadyImported")] : [
        row.messages !== undefined && t("importResult.messageCount", {count:row.messages}),
        row.archived !== undefined && t("importResult.processedMessageCount", {count:row.archived}),
        row.artifacts !== undefined && t("importResult.artifactVersionCount", {count:row.artifacts}),
        row.missing && t("importResult.missingArtifactVersions", {count:row.missing}),
        row.missingPreviews && t("importResult.unavailableImagePreviews", {count:row.missingPreviews}),
      ];
      return <li key={row.id}>
        {[title, ...details].filter(Boolean).join(" · ")}{" "}
        <Button disabled={pending} onClick={() => void run(async () => {
          host.uiWorkspace.openSession(row.id);
          close();
        })}>{t("import.openSession")}</Button>
      </li>;
    })}</ul>}
  </Modal>;
}

const introKey = "dsh-science.import-intro";
type OnboardingProgress = {
  status: "loading" | "ready" | "unavailable";
  value: { step?: string } | undefined;
};
export type OnboardingForm = ObservableSnapshot<OnboardingProgress>;

function nativeSurfaceBusy() {
  return document.getElementById("root")?.hasAttribute("inert") === true;
}

function watchNativeSurface(listener: () => void) {
  const root = document.getElementById("root");
  if (!root) return () => {};
  const observer = new MutationObserver(listener);
  observer.observe(root, {attributes:true, attributeFilter:["inert"]});
  return () => observer.disconnect();
}

/** Show an optional import once, after Desktop has handed control to the user. */
export function DesktopImportNotice({form, host, renderFactorySlot}: {form: OnboardingForm; host: ImportNavigation; renderFactorySlot:RenderFactory}) {
  const t = useT();
  const onboarding = useSnapshot(form);
  const nativeBusy = useSyncExternalStore(watchNativeSurface,nativeSurfaceBusy);
  const [phase,setPhase] = useState<"idle" | "notice" | "import">("idle");
  const ready = onboarding.status === "ready" && onboarding.value?.step === "done" && !nativeBusy;
  useEffect(() => {
    if (!ready) return;
    try { if (localStorage.getItem(introKey) === "1") return; } catch { return; }
    return loadUntilUnmount(signal => call<{available:boolean}>("?availability=true", {signal}), ({available}) => {
      if (!available || nativeSurfaceBusy() || localStorage.getItem(introKey) === "1") return;
      localStorage.setItem(introKey,"1");
      setPhase("notice");
    }, () => { /* Optional detection must not interrupt normal startup. */ });
  },[ready]);
  const dismiss = () => setPhase("idle");
  if (phase === "import") return <ImportDialog close={dismiss} host={host} renderFactorySlot={renderFactorySlot} />;
  if (phase !== "notice" || !ready) return null;
  return <Toast text={t("import.conversationsAvailable")}
    holdMs={15_000} onDone={dismiss} actions={[
      {label:t("import.title"),onClick:() => setPhase("import")},
      {label:t("import.notNow"),onClick:dismiss},
    ]} />;
}

export function registerImport(ctx: ClientContext) {
  // Recent Desktop releases run their welcome outside the ordered settings slots.
  if ("dshOnboarding" in globalThis) {
    ctx.inject(["uiWorkspace","sessions","configForms","remote","remote:workspace"], scope => {
      const form = scope.configForms?.get("ui-settings-account");
      if (!form) return;
      registerSlot(scope, {
        name:"shell.overlay",id:"science-import-notice",
      }, ({renderFactorySlot}: {renderFactorySlot:RenderFactory}) => <DesktopImportNotice form={form} host={scope} renderFactorySlot={renderFactorySlot} />);
    });
    return;
  }

  ctx.inject(["uiWorkspace","sessions","remote","remote:workspace"], scope => {
    registerSlot(scope, {
      // Run after the native DSH welcome and credential steps (-100 and 0).
      name:"settings.onboarding",id:"science-import",order:100,
    }, function Welcome({complete,renderFactorySlot}: {complete: () => void;renderFactorySlot:RenderFactory}) {
      const t = useT();
      const [open,setOpen] = useState(false);
      const finish = () => { try { localStorage.setItem(introKey,"1"); } catch {} complete(); };
      let seen = false;
      try { seen = localStorage.getItem(introKey) === "1"; } catch {}
      useEffect(() => { if (seen) complete(); },[seen,complete]);
      if (seen) return null;
      if (open) return <ImportDialog close={finish} host={scope} renderFactorySlot={renderFactorySlot} />;
      return <Modal open title={t("import.fromAnotherApp")} closeLabel={t("skip")} onClose={finish}
        description={t("import.welcomeMessage")}
        footer={<>
          <Button variant="outline" onClick={finish}>{t("import.notNow")}</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>{t("import.title")}</Button>
        </>} />;
    });
  });
}
