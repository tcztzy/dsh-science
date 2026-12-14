import { Button, Checkbox, Modal } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState } from "react";
import type { TypstClientContext } from "./index";

type Catalog = { conversations: { id:string; title:string; updatedAt:number; imported:boolean }[];
  workspaces: { id:string; title:string }[] };
type Result = { id:string; sessionId?:string; error?:string };
const url = () => new URL("api/dsh-science/import",document.baseURI);
async function call<T>(init?: RequestInit): Promise<T> {
  const response = await fetch(url(),{ credentials:"same-origin", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Import unavailable.");
  return data as T;
}

export function ImportDialog({ close, open }: { close():void; open(id:string):void|Promise<void> }) {
  const [catalog,setCatalog] = useState<Catalog>();
  const [workspace,setWorkspace] = useState("");
  const [selected,setSelected] = useState<string[]>([]);
  const [results,setResults] = useState<Result[]>();
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void call<Catalog>({signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) { setCatalog(data); setWorkspace(data.workspaces.length === 1 ? data.workspaces[0].id : ""); }
    }, err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  },[]);
  const importSelected = async () => {
    setPending(true); setError("");
    try {
      const value = await call<{results:Result[]}>({method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({workspace,sessions:selected})});
      setResults(value.results);
    } catch (err) { setError(String((err as Error).message)); }
    finally { setPending(false); }
  };
  const dismiss = () => { if (!pending) close(); };
  return <Modal open title="Import conversations" closeLabel="Close" onClose={dismiss}
    description="Copy local Claude Science conversations into DSH and continue them here."
    footer={<>
      <Button variant="outline" disabled={pending} onClick={dismiss}>{results ? "Done" : "Cancel"}</Button>
      {!results && <Button variant="primary" disabled={!workspace || !selected.length || pending}
        onClick={() => void importSelected()}>{pending ? "Importing…" : selected.length ? `Import (${selected.length})` : "Import"}</Button>}
    </>}>
    {error && <p role="alert">{error}</p>}
    {!catalog && !error && <p role="status">Looking for local conversations…</p>}
    {catalog && !results && <>
      {catalog.workspaces.length ? <p><label>Workspace{" "}<select data-modal-autofocus value={workspace}
        onChange={e => setWorkspace(e.currentTarget.value)} disabled={pending}>
        <option value="" disabled>Choose a workspace</option>
        {catalog.workspaces.map(w => <option key={w.id} value={w.id}>{w.title}</option>)}
      </select></label></p> : <p>Add a folder as a DSH workspace first, then return here to import.</p>}
      {!catalog.conversations.length && <p>No local Claude Science conversations found.</p>}
      {catalog.conversations.map(c => <div key={c.id}><Checkbox checked={c.imported || selected.includes(c.id)}
        label={c.title + (c.imported ? " (already imported)" : "")}
        disabled={pending || c.imported || selected.length >= 50 && !selected.includes(c.id)}
        onChange={on => setSelected(items => on ? [...items,c.id] : items.filter(id => id !== c.id))} /></div>)}
    </>}
    {catalog && results && <ul>{results.map(row => <li key={row.id}>
      {catalog.conversations.find(c => c.id === row.id)?.title ?? "Conversation"}{" "}
      {row.sessionId ? <Button variant="ghost" onClick={() => { void Promise.resolve().then(() => open(row.sessionId!)).then(close,err => setError(err.message)); }}>Open</Button> :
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

export function registerImport(ctx: TypstClientContext) {
  const shell = ctx as unknown as { inject?(keys: string[], apply: (c:TypstClientContext & NativeOpen) => void):void };
  shell.inject?.(["uiWorkspace","sessions"], scope => {
    scope.effect(() => scope.slots.inject("settings.onboarding", () => scope.slots.register({
      name:"settings.onboarding",id:"science-import",order:-50,
    }, function Welcome({complete}: {complete():void}) {
      const [open,setOpen] = useState(false);
      const finish = () => { try { localStorage.setItem("dsh-science.import-intro","1"); } catch {} complete(); };
      let seen = false;
      try { seen = localStorage.getItem("dsh-science.import-intro") === "1"; } catch {}
      useEffect(() => { if (seen) complete(); },[seen,complete]);
      if (seen) return null;
      if (open) return <ImportDialog close={finish} open={id => openImported(scope,id)} />;
      return <Modal open title="Import from another app" closeLabel="Skip" onClose={finish}
        description="Bring your Claude Science conversations into DSH."
        footer={<>
          <Button variant="outline" onClick={finish}>Not now</Button>
          <Button variant="primary" onClick={() => setOpen(true)}>Import conversations</Button>
        </>} />;
    })), "science: import during native onboarding");
  });
}
