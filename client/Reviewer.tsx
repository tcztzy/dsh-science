import { Button, Menu, Modal, type MenuEntry } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useState } from "react";
import type { ObservableSnapshot } from "@deepseek-ai/dsh-client-store";
import { useMenu, useSnapshot } from "./research-navigation";
import type { ReviewRun } from "../src/reviewer";
import type { BackendOption, defaultReviewer } from "../src/reviewer-settings";
import { fetchJson, loadUntilUnmount, post, request, scienceEndpoint, useAction } from "./science-api";
import { useT, errorText, type Translate } from "./locale";
import { displayArtifactText } from "../src/artifact-reference";

export function reviewerFindings(t:Translate, findings: ReviewRun["findings"]) {
  return findings?.map((item,i) => <p key={i}><strong>{t(`verdict.${item.verdict}`)}</strong> · <q>{displayArtifactText(item.quote)}</q>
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
  const t = useT();
  const { menu, trigger } = useMenu(select);
  const row = items.find(item => item.id === value);
  return <p><span>{label} </span><Menu {...menu} autoFocus items={items} selectedId={value}
    anchor={<Button variant="outline" aria-label={label} {...trigger}>{row && "label" in row ? row.label : t("reviewer.unavailable")} ▾</Button>} /></p>;
}

export function useReviewer(session: string, source?: ModelDirectorySource, openSession?: (id:string)=>Promise<void>) {
  const [open, setOpen] = useState(false);
  const reviewer = open && <Reviewer session={session} source={source} openSession={openSession} close={() => setOpen(false)} />;
  return { reviewer, openReviewer: () => setOpen(true) };
}

export function Reviewer({session,close,source,openSession}: {session:string;close: () => void;source?:ModelDirectorySource;openSession?:(id:string)=>Promise<void>}) {
  const t = useT();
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
  if (unavailable) choices.unshift({id:model,label:t("reviewer.selectedModelUnavailable"),disabled:true});
  choices.unshift({id:"",label:t("reviewer.useSessionModel")});
  if(choosing) return null;
  return <Modal open title={t("reviewer.settings")} closeLabel={t("close")} onClose={close}
    footer={<><Button variant="outline" onClick={close}>{t("close")}</Button>
      <Button variant="outline" disabled={!config || saving || active || selected?.status !== "ready"} onClick={() => submit("run")}>{t("review.request")}</Button>
      <Button variant="primary" disabled={saving || selected?.status !== "ready" || (selected?.modelOverride && unavailable)}
        onClick={() => submit("save")}>{t("save")}</Button></>}>
    {error && <p role="alert">{errorText(t,error)}</p>}
    {!config && !error && <p role="status">{t("reviewer.loadingSettings")}</p>}
    {config && <>
      <Picker label={t("reviewer.backend")} value={backend} select={id => edit({backend:id, model:undefined})}
        items={config.backends.map(option => ({id:option.id,label:option.label + (option.status === "disabled"
          ? " (" + t("reviewer.backendDisabled") + ")" : option.status === "incompatible" ? " (" + t("reviewer.backendIncompatible") + ")" : ""),disabled:option.status !== "ready"}))} />
      {!!details?.length && <ul>{details.map(option =>
        <li key={option.id}><strong>{option.label}:</strong> {t(option.status === "incompatible" ? "reviewer.unverifiedAdapter"
          : option.id === "spawn" ? "reviewer.agentServiceRequired" : "reviewer.adapterNotRegistered")}</li>)}</ul>}
      {selected?.modelOverride && <><Picker label={t("reviewer.model")} value={model} select={id => edit({model:modelsById.get(id)})} items={choices} />
      {!directory && <p>{t("reviewer.modelDirectoryUnavailable")}</p>}
      {models.failures.map(item => <p key={item.id} role="status">{item.name}: {item.message}</p>)}</>}
      <p>{t("reviewer.savedBackendNotice")}</p>
      <a href={scienceEndpoint("research",session,{view:"assessments",format:"micropublications"})} download>{t("review.exportMicropublications")}</a>
      {config.runs?.map(run => <details key={run.id} open>
        <summary>{run.backend} · {t(`status.${run.status}`)} · {new Date(run.time).toLocaleTimeString()}</summary>
        {run.childId && openSession && <Button variant="outline" onClick={() => { void submitAction(async () => { await openSession(run.childId!); close(); }); }}>{t("review.openSession")}</Button>}
        {run.error && <p role="alert">{run.error}</p>}
        {reviewerFindings(t,run.findings)}
      </details>)}
    </>}
  </Modal>;
}
