import { Button, Input, Menu, Modal, type MenuEntry } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { ReviewRun } from "../src/reviewer";
import type { BackendOption } from "../src/reviewer-settings";
import { displayArtifactText } from "../src/artifact-reference";

export function ReviewerFindings({findings}: {findings: ReviewRun["findings"]}) {
  return findings?.map((item,i) => <p key={i}><strong>{item.verdict}</strong> · <q>{displayArtifactText(item.quote)}</q>
    {" "}{displayArtifactText(item.detail)}</p>);
}

type ModelState = { groups: readonly { id:string; name:string; models: readonly { id:string; name:string }[] }[];
  failures: readonly {id:string;name:string;message:string}[] };
type Directory = {
  store:{subscribe: (listener:()=>void) => () => void; getSnapshot: () => ModelState};
  load():Promise<unknown>;
};
export type ModelDirectorySource = { directoryFor(id:string): Directory };
const emptyModels: ModelState = {groups:[],failures:[]};
const emptySnapshot = () => emptyModels;
const noSubscription = () => () => {};
type Config = { runs?:ReviewRun[]; backends:BackendOption[]; settings:{ backend:string; every:number; model?:{provider:string;model:string} } };
function Picker({label,value,items,select}: {label:string;value:string;items:MenuEntry[];select: (id:string) => void}) {
  const [open,setOpen] = useState(false);
  const row = items.find(item => item.id === value);
  return <p><span>{label} </span><Menu open={open} autoFocus items={items} selectedId={value} onClose={() => setOpen(false)}
    onSelect={id => { select(id); setOpen(false); }}
    anchor={<Button variant="outline" aria-label={label} aria-haspopup="menu" aria-expanded={open}
      onClick={() => setOpen(value => !value)}>{row && "label" in row ? row.label : "Unavailable"} ▾</Button>} /></p>;
}

export function Reviewer({session,close,source}: {session:string;close: () => void;source?:ModelDirectorySource}) {
  let directory: Directory | undefined;
  try { directory = source?.directoryFor(session); } catch {}
  const store = directory?.store;
  const models = useSyncExternalStore(store?.subscribe ?? noSubscription, store?.getSnapshot ?? emptySnapshot);
  useEffect(() => { void directory?.load().catch(() => {}); },[directory]);
  const [model,setModel] = useState("");
  const key = (provider:string, model:string) => JSON.stringify([provider,model]);
  const [config,setConfig] = useState<Config>();
  const [backend,setBackend] = useState("");
  const [every,setEvery] = useState(0);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState("");
  const endpoint = new URL("api/dsh-science/reviewer?" + new URLSearchParams({sessionId:session}),document.baseURI).href;
  useEffect(() => {
    const controller = new AbortController();
    void fetch(endpoint,{signal:controller.signal}).then(async r => {
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      if (!controller.signal.aborted) {
        setConfig(data); setBackend(data.settings.backend); setEvery(data.settings.every);
        if (data.settings.model) setModel(key(data.settings.model.provider,data.settings.model.model));
      }
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  },[endpoint]);
  const save = async () => {
    setSaving(true);
    try {
      const response = await fetch(endpoint,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({backend,every,...selected?.modelOverride && model ? {model:chosen} : {}})});
      if (!response.ok) throw new Error((await response.json()).error);
      close();
    } catch (err) { setError(String((err as Error).message)); }
    finally { setSaving(false); }
  };
  const requestReview = async () => {
    setSaving(true); setError("");
    try {
      const address = new URL(endpoint);
      address.searchParams.set("action","run");
      const response = await fetch(address,{method:"POST",headers:{"content-type":"application/json"},body:"{}"});
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      setConfig(previous => previous && ({...previous,runs:[value.run,...(previous.runs ?? [])]}));
    } catch (err) { setError(String((err as Error).message)); }
    finally { setSaving(false); }
  };
  const active = config?.runs?.some(run => run.status === "running");
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { void fetch(endpoint).then(r => r.ok ? r.json() : undefined).then(value => {
      if (value) setConfig(previous => previous && ({...previous,runs:value.runs}));
    }).catch(() => {}); },1500);
    return () => clearInterval(timer);
  },[active,endpoint]);
  const selected = config?.backends.find(option => option.id === backend);
  const chosen = models.groups.flatMap(group => group.models.map(item => ({provider:group.id,model:item.id})))
    .find(item => key(item.provider,item.model) === model);
  return <Modal open title="Reviewer settings" closeLabel="Close" onClose={close}
    footer={<><Button variant="outline" onClick={close}>Close</Button>
      <Button variant="outline" disabled={!config || saving || active} onClick={() => void requestReview()}>Request review</Button>
      <Button variant="primary" disabled={saving || selected?.status !== "ready" || !!(selected?.modelOverride && model && !chosen) || !Number.isInteger(every) || every < 0 || every > 1000}
        onClick={() => void save()}>Save</Button></>}>
    {error && <p role="alert">{error}</p>}
    {!config && !error && <p role="status">Loading reviewer settings…</p>}
    {config && <>
      <Picker label="Reviewer backend" value={backend} select={id => { setBackend(id); setModel(""); }}
        items={config.backends.map(option => ({id:option.id,label:option.label + (option.status === "disabled"
          ? " (not enabled)" : option.status === "incompatible" ? " (incompatible)" : ""),disabled:option.status !== "ready"}))} />
      {config.backends.some(option => option.detail) && <ul>{config.backends.filter(option => option.detail).map(option =>
        <li key={option.id}><strong>{option.label}:</strong> {option.detail}</li>)}</ul>}
      {selected?.modelOverride && <><Picker label="Reviewer model" value={model} select={setModel}
        items={[{id:"",label:"Use the session model"}, ...(model && !chosen ? [{id:model,label:"Previously selected model unavailable",disabled:true}] : []),
          ...models.groups.flatMap(group => [{type:"label" as const,id:"group:"+group.id,text:group.name},
            ...group.models.map(item => ({id:key(group.id,item.id),label:item.name}))])]} />
      {!directory && <p>DSH’s model directory is unavailable.</p>}
      {models.failures.map(item => <p key={item.id} role="status">{item.name}: {item.message}</p>)}</>}
      <p><label>Automatic review interval <Input type="number" min={0} max={1000} step={1} value={every}
        onChange={e => setEvery(e.currentTarget.valueAsNumber)} /></label></p>
      <p>0 turns: off. 1 turn: after every completed turn. Request review uses the saved backend.</p>
      {config.runs?.map(run => <details key={run.id} open>
        <summary>{run.backend} · {run.status} · {new Date(run.time).toLocaleTimeString()}</summary>
        {run.error && <p role="alert">{run.error}</p>}
        <ReviewerFindings findings={run.findings} />
      </details>)}
    </>}
  </Modal>;
}
