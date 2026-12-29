import { Button, Menu, Modal, type MenuEntry } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState } from "react";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import { useMenu, useSnapshot } from "./research-navigation";
import type { ReviewRun } from "../src/reviewer";
import type { BackendOption, defaultReviewer } from "../src/reviewer-settings";
import { fetchJson, loadUntilUnmount, post, request, scienceEndpoint, useAction } from "./science-api";
import { displayArtifactText } from "../src/artifact-reference";

export function reviewerFindings(findings: ReviewRun["findings"]) {
  return findings?.map((item,i) => <p key={i}><strong>{item.verdict}</strong> · <q>{displayArtifactText(item.quote)}</q>
    {" "}{displayArtifactText(item.detail)}</p>);
}

type ModelState = { groups: readonly { id:string; name:string; models: readonly { id:string; name:string }[] }[];
  failures: readonly {id:string;name:string;message:string}[] };
type Directory = {
  store: ObservableSnapshot<ModelState>;
  load():Promise<unknown>;
};
export type ModelDirectorySource = { directoryFor(id:string): Directory };
const emptyModels: ModelState = {groups:[],failures:[]};
const noDirectory = { getSnapshot: () => emptyModels, subscribe: () => () => {} };
type Config = { runs?:ReviewRun[]; backends:BackendOption[]; settings:typeof defaultReviewer };
function Picker({label,value,items,select}: {label:string;value:string;items:MenuEntry[];select: (id:string) => void}) {
  const { menu, trigger } = useMenu(select);
  const row = items.find(item => item.id === value);
  return <p><span>{label} </span><Menu {...menu} autoFocus items={items} selectedId={value}
    anchor={<Button variant="outline" aria-label={label} {...trigger}>{row && "label" in row ? row.label : "Unavailable"} ▾</Button>} /></p>;
}

export function useReviewer(session: string, source?: ModelDirectorySource, openSession?: (id:string)=>Promise<void>) {
  const [open, setOpen] = useState(false);
  const reviewer = open && <Reviewer session={session} source={source} openSession={openSession} close={() => setOpen(false)} />;
  return { reviewer, openReviewer: () => setOpen(true) };
}

export function Reviewer({session,close,source,openSession}: {session:string;close: () => void;source?:ModelDirectorySource;openSession?:(id:string)=>Promise<void>}) {
  let directory: Directory | undefined;
  try { directory = source?.directoryFor(session); } catch {}
  const models = useSnapshot(directory?.store ?? noDirectory);
  useEffect(() => { void directory?.load().catch(() => {}); },[directory]);
  const [config,setConfig] = useState<Config>();
  const [choosing,setChoosing] = useState(false);
  const { backend, model:override } = config?.settings ?? {backend:""};
  const key = (provider:string, model:string) => JSON.stringify([provider,model]);
  const model = override ? key(override.provider,override.model) : "";
  const { busy: saving, run: submitAction, error, setError } = useAction();
  const endpoint = scienceEndpoint("reviewer", session);
  useEffect(() => loadUntilUnmount(signal => fetchJson<Config>(endpoint, {signal}), setConfig, setError), [endpoint,setError]);
  function edit(change: Partial<Config["settings"]>) {
    setConfig(prev => prev && {...prev, settings:{...prev.settings,...change}});
  }
  function submit(action: "run" | "save") {
    void submitAction(async () => {
      if (action === "save") {
        await fetchJson(endpoint, post({backend, model:selected?.modelOverride ? override : undefined}));
        return close();
      }
      setChoosing(true);
      try {
        const {run} = await fetchJson<{run: ReviewRun|null}>(endpoint + "&action=run", post({}));
        if(run?.childId && openSession) await openSession(run.childId);
        close();
      } finally { setChoosing(false); }
    }, action === "run");
  }
  const active = config?.runs?.some(run => run.status === "running");
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      void request<Config>(endpoint).then(({runs}) => setConfig(previous => previous && {...previous,runs})).catch(() => {});
    },1500);
    return () => clearInterval(timer);
  },[active,endpoint]);
  const selected = config?.backends.find(option => option.id === backend);
  const details = config?.backends.filter(option => option.detail);
  const modelsById = new Map<string, NonNullable<typeof override>>();
  const choices: MenuEntry[] = [];
  for (const group of models.groups) {
    choices.push({ type: "label", id: "group:" + group.id, text: group.name });
    for (const item of group.models) {
      const id = key(group.id, item.id);
      choices.push({id, label: item.name});
      modelsById.set(id, { provider: group.id, model: item.id });
    }
  }
  const unavailable = !!model && !modelsById.has(model);
  if (unavailable) choices.unshift({id:model,label:"Previously selected model unavailable",disabled:true});
  choices.unshift({id:"",label:"Use the session model"});
  if(choosing) return null;
  return <Modal open title="Reviewer settings" closeLabel="Close" onClose={close}
    footer={<><Button variant="outline" onClick={close}>Close</Button>
      <Button variant="outline" disabled={!config || saving || active || selected?.status !== "ready"} onClick={() => submit("run")}>Request review</Button>
      <Button variant="primary" disabled={saving || selected?.status !== "ready" || (selected?.modelOverride && unavailable)}
        onClick={() => submit("save")}>Save</Button></>}>
    {error && <p role="alert">{error}</p>}
    {!config && !error && <p role="status">Loading reviewer settings…</p>}
    {config && <>
      <Picker label="Reviewer backend" value={backend} select={id => edit({backend:id, model:undefined})}
        items={config.backends.map(option => ({id:option.id,label:option.label + (option.status === "disabled"
          ? " (not enabled)" : option.status === "incompatible" ? " (incompatible)" : ""),disabled:option.status !== "ready"}))} />
      {!!details?.length && <ul>{details.map(option =>
        <li key={option.id}><strong>{option.label}:</strong> {option.detail}</li>)}</ul>}
      {selected?.modelOverride && <><Picker label="Reviewer model" value={model} select={id => edit({model:modelsById.get(id)})} items={choices} />
      {!directory && <p>DSH’s model directory is unavailable.</p>}
      {models.failures.map(item => <p key={item.id} role="status">{item.name}: {item.message}</p>)}</>}
      <p>Request review uses the saved backend.</p>
      <a href={scienceEndpoint("research",session,{view:"assessments",format:"micropublications"})} download>Export Micropublications</a>
      {config.runs?.map(run => <details key={run.id} open>
        <summary>{run.backend} · {run.status} · {new Date(run.time).toLocaleTimeString()}</summary>
        {run.childId && openSession && <Button variant="outline" onClick={() => { void submitAction(async () => { await openSession(run.childId!); close(); }); }}>Open review session</Button>}
        {run.error && <p role="alert">{run.error}</p>}
        {reviewerFindings(run.findings)}
      </details>)}
    </>}
  </Modal>;
}
