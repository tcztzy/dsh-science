import { Button, Input, Menu, Modal, type MenuEntry } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Observable } from "./research-navigation";
import type { ReviewRun } from "../src/reviewer";
import type { BackendOption, defaultReviewer } from "../src/reviewer-settings";
import { loadUntilUnmount, post, scienceEndpoint, useAction } from "./science-api";
import { displayArtifactText } from "../src/artifact-reference";

export function reviewerFindings(findings: ReviewRun["findings"]) {
  return findings?.map((item,i) => <p key={i}><strong>{item.verdict}</strong> · <q>{displayArtifactText(item.quote)}</q>
    {" "}{displayArtifactText(item.detail)}</p>);
}

type ModelState = { groups: readonly { id:string; name:string; models: readonly { id:string; name:string }[] }[];
  failures: readonly {id:string;name:string;message:string}[] };
type Directory = {
  store: Observable<ModelState>;
  load():Promise<unknown>;
};
export type ModelDirectorySource = { directoryFor(id:string): Directory };
const emptyModels: ModelState = {groups:[],failures:[]};
const emptySnapshot = () => emptyModels;
const noSubscription = () => () => {};
type Config = { runs?:ReviewRun[]; backends:BackendOption[]; settings:typeof defaultReviewer };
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
  const { busy: saving, run: submitAction, error, setError } = useAction();
  const endpoint = scienceEndpoint("reviewer", session);
  useEffect(() => loadUntilUnmount(async signal => {
    const response = await fetch(endpoint, {signal});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    return data as Config;
  }, data => {
    setConfig(data);
    setBackend(data.settings.backend);
    setEvery(data.settings.every);
    const model = data.settings.model;
    if (model) setModel(key(model.provider,model.model));
  }, setError), [endpoint,setError]);
  function submit(action: "run" | "save") {
    void submitAction(async () => {
      const response = action === "run"
        ? await fetch(endpoint + "&action=run", post({}))
        : await fetch(endpoint, post({backend, every, model: selected?.modelOverride ? chosen : undefined}));
      if (!response.ok) throw new Error((await response.json()).error);
      if (action === "save") return close();
      const { run } = await response.json();
      setConfig(previous => previous && ({...previous,runs:[run,...(previous.runs ?? [])]}));
    }, action === "run");
  }
  const active = config?.runs?.some(run => run.status === "running");
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => { void fetch(endpoint).then(r => r.ok ? r.json() : undefined).then(value => {
      if (value) setConfig(previous => previous && ({...previous,runs:value.runs}));
    }).catch(() => {}); },1500);
    return () => clearInterval(timer);
  },[active,endpoint]);
  const selected = config?.backends.find(option => option.id === backend);
  const details = config?.backends.filter(option => option.detail);
  let chosen: typeof defaultReviewer.model;
  const choices: MenuEntry[] = [];
  for (const group of models.groups) {
    choices.push({ type: "label", id: "group:" + group.id, text: group.name });
    for (const item of group.models) {
      const id = key(group.id, item.id);
      choices.push({id, label: item.name});
      if (id === model) chosen = { provider: group.id, model: item.id };
    }
  }
  if (model && !chosen) choices.unshift({id:model,label:"Previously selected model unavailable",disabled:true});
  choices.unshift({id:"",label:"Use the session model"});
  return <Modal open title="Reviewer settings" closeLabel="Close" onClose={close}
    footer={<><Button variant="outline" onClick={close}>Close</Button>
      <Button variant="outline" disabled={!config || saving || active} onClick={() => submit("run")}>Request review</Button>
      <Button variant="primary" disabled={saving || selected?.status !== "ready" || !!(selected?.modelOverride && model && !chosen) || !Number.isInteger(every) || every < 0 || every > 1000}
        onClick={() => submit("save")}>Save</Button></>}>
    {error && <p role="alert">{error}</p>}
    {!config && !error && <p role="status">Loading reviewer settings…</p>}
    {config && <>
      <Picker label="Reviewer backend" value={backend} select={id => { setBackend(id); setModel(""); }}
        items={config.backends.map(option => ({id:option.id,label:option.label + (option.status === "disabled"
          ? " (not enabled)" : option.status === "incompatible" ? " (incompatible)" : ""),disabled:option.status !== "ready"}))} />
      {!!details?.length && <ul>{details.map(option =>
        <li key={option.id}><strong>{option.label}:</strong> {option.detail}</li>)}</ul>}
      {selected?.modelOverride && <><Picker label="Reviewer model" value={model} select={setModel} items={choices} />
      {!directory && <p>DSH’s model directory is unavailable.</p>}
      {models.failures.map(item => <p key={item.id} role="status">{item.name}: {item.message}</p>)}</>}
      <p><label>Automatic review interval <Input type="number" min={0} max={1000} step={1} value={every}
        onChange={e => setEvery(e.currentTarget.valueAsNumber)} /></label></p>
      <p>0 turns: off. 1 turn: after every completed turn. Request review uses the saved backend.</p>
      {config.runs?.map(run => <details key={run.id} open>
        <summary>{run.backend} · {run.status} · {new Date(run.time).toLocaleTimeString()}</summary>
        {run.error && <p role="alert">{run.error}</p>}
        {reviewerFindings(run.findings)}
      </details>)}
    </>}
  </Modal>;
}
