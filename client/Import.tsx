import { Button, Checkbox, Menu, Modal, Input, Toast } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState, useSyncExternalStore } from "react";
import { loadUntilUnmount, post, useAction } from "./science-api";
import { registerSlot } from "./slots";
import type { Observable } from "./research-navigation";
import type { TypstClientContext } from "./index";

type Catalog = { conversations: { id:string; title:string; imported:boolean; kind?:string; hidden?:boolean }[];
  workspaces: { id:string; title:string }[] };
type Result = { id:string; error?:string; existing?:boolean; archived?:number; messages?:number; artifacts?:number; missing?:number };
async function call<T>(init?: RequestInit, availability = false): Promise<T> {
  const endpoint = new URL("api/dsh-science/import",document.baseURI);
  if (availability) endpoint.searchParams.set("availability","true");
  else if (!init?.method) endpoint.searchParams.set("includeHidden","true");
  const response = await fetch(endpoint,{ credentials:"same-origin", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Import unavailable.");
  return data as T;
}

export function ImportDialog({ close, open }: { close: () => void; open: (id:string) => void|Promise<void> }) {
  const [catalog,setCatalog] = useState<Catalog>();
  const [workspace,setWorkspace] = useState("");
  const [selected,setSelected] = useState<string[]>([]);
  const [results,setResults] = useState<Result[]>();
  const [workspaceMenu,setWorkspaceMenu] = useState(false);
  const [search,setSearch] = useState("");
  const [completed,setCompleted] = useState(0);
  const { busy: pending, run, error, setError } = useAction();
  useEffect(() => loadUntilUnmount(signal => call<Catalog>({signal}), data => {
    setCatalog(data);
    setWorkspace(data.workspaces.length === 1 ? data.workspaces[0].id : "");
  }, setError), [setError]);
  function importSelected() {
    void run(async () => {
      setCompleted(0);
      setResults([]);
      for (let offset = 0; offset < selected.length; offset += 50) {
        const batch = selected.slice(offset,offset + 50);
        const value = await call<{results:Result[]}>(post({ workspace, sessions: batch }));
        setResults(rows => [...(rows ?? []),...value.results]);
        setCompleted(offset + batch.length);
      }
    });
  }
  const available = catalog?.conversations.filter(c => !c.imported) ?? [];
  const visible = catalog?.conversations.filter(c => c.title.toLowerCase().includes(search.toLowerCase())) ?? [];

  const dismiss = () => { if (!pending) close(); };
  return <Modal open title="Import conversations" closeLabel="Close" onClose={dismiss}
    description="Copy local Claude Science conversations into DSH and continue them here."
    footer={<>
      <Button variant="outline" disabled={pending} onClick={dismiss}>{results ? "Done" : "Cancel"}</Button>
      {!results && <Button variant="primary" disabled={!workspace || !selected.length || pending}
        onClick={importSelected}>{pending ? "Importing…" : selected.length ? `Import (${selected.length})` : "Import"}</Button>}
    </>}>
    <p>Original messages, including tool records and potentially sensitive internal content, are archived locally on this computer. Continued chats use the visible conversation text.</p>
    {pending && <p role="status">Importing {completed} of {selected.length}…</p>}
    {error && <p role="alert">{error}</p>}
    {!catalog && !error && <p role="status">Looking for local conversations…</p>}
    {catalog && !results && <>
      {catalog.workspaces.length ? <div><span>Workspace </span><Menu open={workspaceMenu}
        anchor={<Button data-modal-autofocus variant="outline" disabled={pending} onClick={() => setWorkspaceMenu(value => !value)}>
          {catalog.workspaces.find(w => w.id === workspace)?.title ?? "Choose a workspace"}</Button>}
        items={catalog.workspaces.map(w => ({id:w.id,label:w.title}))} selectedId={workspace}
        onClose={() => setWorkspaceMenu(false)} onSelect={id => { setWorkspace(id); setWorkspaceMenu(false); }} /></div> : <p>Add a folder as a DSH workspace first, then return here to import.</p>}
      {!catalog.conversations.length && <p>No local Claude Science conversations found.</p>}
      <Input type="search" disabled={pending} aria-label="Search conversations" placeholder="Search conversations" value={search}
        onChange={e => setSearch(e.currentTarget.value)} />
      <Checkbox label={`Select all unimported conversations (${available.length})`} checked={available.length > 0 && available.every(c => selected.includes(c.id))}
        disabled={pending || !available.length} onChange={on => setSelected(on ? available.map(c => c.id) : [])} />
      {visible.map(c => <div key={c.id}><Checkbox checked={c.imported || selected.includes(c.id)}
        label={c.title + (c.kind ? ` (${c.kind})` : "") + (c.hidden ? " (hidden)" : "") + (c.imported ? " (already imported)" : "")}
        disabled={pending || c.imported}
        onChange={on => setSelected(items => on ? [...items,c.id] : items.filter(id => id !== c.id))} /></div>)}
    </>}
    {catalog && results && <ul>{results.map(row => <li key={row.id}>
      {catalog.conversations.find(c => c.id === row.id)?.title ?? "Conversation"}{" "}
      {!row.error && <span>{row.existing ? "Already imported. " : <>
        {row.messages !== undefined && `${row.messages} chat messages; `}
        {row.archived !== undefined && `${row.archived} original messages archived; `}
        {row.artifacts !== undefined && `${row.artifacts} artifact versions; `}
        {row.missing ? `${row.missing} source files missing. ` : ""}</>}</span>}
      {!row.error ? <Button disabled={pending} onClick={() => { void Promise.resolve().then(() => open(row.id)).then(close,err => setError(err.message)); }}>Open</Button> :
        <span role="status">{row.error}</span>}
    </li>)}</ul>}
  </Modal>;
}

type NativeOpen = { sessions?:{ refresh():Promise<void> }; uiWorkspace?:{openSession(id:string):void} };
export async function openImported(ctx: NativeOpen, id: string) {
  if (!ctx.sessions || !ctx.uiWorkspace) throw new Error("DSH session navigation is unavailable.");
  await ctx.sessions.refresh();
  ctx.uiWorkspace.openSession(id);
}

const introKey = "dsh-science.import-intro";
type OnboardingProgress = {
  status: "loading" | "ready" | "unavailable";
  value: { step?: string } | undefined;
};
type OnboardingForm = Observable<OnboardingProgress>;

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
export function DesktopImportNotice({form, open}: {form: OnboardingForm; open: (id: string) => Promise<void>}) {
  const onboarding = useSyncExternalStore(listener => form.subscribe(listener), () => form.getSnapshot());
  const nativeBusy = useSyncExternalStore(watchNativeSurface,nativeSurfaceBusy);
  const [phase,setPhase] = useState<"idle" | "notice" | "import">("idle");
  const ready = onboarding.status === "ready" && onboarding.value?.step === "done" && !nativeBusy;
  useEffect(() => {
    if (!ready) return;
    try { if (localStorage.getItem(introKey) === "1") return; } catch { return; }
    return loadUntilUnmount(signal => call<{available:boolean}>({signal},true), ({available}) => {
      if (!available || nativeSurfaceBusy() || localStorage.getItem(introKey) === "1") return;
      localStorage.setItem(introKey,"1");
      setPhase("notice");
    }, () => { /* Optional detection must not interrupt normal startup. */ });
  },[ready]);
  const dismiss = () => setPhase("idle");
  if (phase === "import") return <ImportDialog close={dismiss} open={open} />;
  if (phase !== "notice" || !ready) return null;
  const zh = document.documentElement.lang.toLowerCase().startsWith("zh");
  return <Toast text={zh ? "发现可导入的 Claude Science 会话。" : "Claude Science conversations are available to import."}
    holdMs={15_000} onDone={dismiss} actions={[
      {label:zh ? "导入会话" : "Import conversations",onClick:() => setPhase("import")},
      {label:zh ? "暂不" : "Not now",onClick:dismiss},
    ]} />;
}

export function registerImport(ctx: TypstClientContext) {
  const shell = ctx as unknown as { inject?(keys: string[], apply: (c:TypstClientContext & NativeOpen & {
    configForms?: {get(namespace: string): OnboardingForm};
  }) => void):void };
  // Recent Desktop releases run their welcome outside the ordered settings slots.
  if ("dshOnboarding" in globalThis) {
    shell.inject?.(["uiWorkspace","sessions","configForms"], scope => {
      const form = scope.configForms?.get("ui-settings-account");
      if (!form) return;
      registerSlot(scope, {
        name:"shell.overlay",id:"science-import-notice",
      }, () => <DesktopImportNotice form={form} open={id => openImported(scope,id)} />, "science: optional desktop import notice");
    });
    return;
  }

  shell.inject?.(["uiWorkspace","sessions"], scope => {
    registerSlot(scope, {
      // Run after the native DSH welcome and credential steps (-100 and 0).
      name:"settings.onboarding",id:"science-import",order:100,
    }, function Welcome({complete}: {complete: () => void}) {
      const [open,setOpen] = useState(false);
      const finish = () => { try { localStorage.setItem(introKey,"1"); } catch {} complete(); };
      let seen = false;
      try { seen = localStorage.getItem(introKey) === "1"; } catch {}
      useEffect(() => { if (seen) complete(); },[seen,complete]);
      if (seen) return null;
      if (open) return <ImportDialog close={finish} open={id => openImported(scope,id)} />;
      return <Modal open title="Import from another app" closeLabel="Skip" onClose={finish}
        description="Bring your Claude Science conversations into DSH."
        footer={<>
          <Button variant="outline" onClick={finish}>Not now</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>Import conversations</Button>
        </>} />;
    }, "science: import during native onboarding");
  });
}
