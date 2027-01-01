import { Button, Input, SegmentedControl } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useT, displayError, errorText, type DisplayError } from "./locale";
import { post, scienceEndpoint } from "./science-api";

/** Manual cells use the session's native tool dispatcher; no chat message is submitted. */
export function Notebook({ session, refresh, children, suggestedNotebook }: { session: string; refresh: () => void; children: ReactNode; suggestedNotebook?:string }) {
  const t = useT();
  const id = useId();
  const endpoint = scienceEndpoint("notebook", session);
  const [chosenNotebook,setNotebook]=useState<string>();
  const notebook=chosenNotebook ?? suggestedNotebook ?? "";
  const [opened,setOpened]=useState<{path:string;exists:boolean;language?:string;cells:{index:number;source:string}[]}>();
  const [cellIndex,setCellIndex]=useState<number>();
  const [language, setLanguage] = useState<"python" | "r">("python");
  const [code, setCode] = useState("");
  const [environment, setEnvironment] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<DisplayError>("");
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => pending.current?.abort(), []);
  const load = async () => {
    try {
      const url=new URL(endpoint);
      url.searchParams.set("path",notebook.trim());
      const response=await fetch(url,{credentials:"same-origin"});
      const data=await response.json();
      if(!response.ok) throw new Error(data.error);
      setOpened(data);setNotebook(data.path);setCellIndex(undefined);setCode("");setError("");
      if(data.language==="python" || data.language==="r") setLanguage(data.language);
    } catch(error) {setError(displayError(error));}
  };
  const run = async () => {
    const controller = new AbortController();
    pending.current = controller;
    setRunning(true); setError("");
    try {
      const response = await fetch(endpoint, post({ language, code, notebook:notebook.trim(),cell_index:cellIndex,expected_source:opened?.cells.find(c=>c.index===cellIndex)?.source,environment: environment.trim() || undefined }, controller.signal));
      if (!response.ok) throw new Error((await response.json()).error);
      // Refresh the selected document after the run; preserve the current cell text.
      const url=new URL(endpoint);url.searchParams.set("path",notebook.trim());
      const read=await fetch(url,{credentials:"same-origin"});
      if(read.ok) {const data=await read.json();setOpened(data);if(cellIndex===undefined) setCellIndex(data.cells.at(-1)?.index);}
    } catch (error) {
      setError(controller.signal.aborted ? ["notebook.cancellationRequested"] : displayError(error));
    } finally {
      pending.current = undefined; setRunning(false); refresh();
    }
  };
  return <section aria-label={t("notebook.run")}>
    <div className="dsh-science-actions">
      <Input aria-label={t("notebook.path")} placeholder="analysis.ipynb" disabled={running} value={notebook}
        onChange={event=>{setNotebook(event.currentTarget.value);setOpened(undefined);setCellIndex(undefined);}} />
      <Button disabled={running || !notebook.trim()} onClick={()=>void load()}>{t("notebook.open")}</Button>
    </div>
    {opened && opened.path===notebook.trim() && <label>{t("notebook.cell")} <select aria-label={t("notebook.cell")} disabled={running}
        value={cellIndex===undefined?"":String(cellIndex)} onChange={event=>{
          const index=event.target.value===""?undefined:Number(event.target.value);
          setCellIndex(index);setCode(opened.cells.find(c=>c.index===index)?.source ?? "");
        }}>
      <option value="">{t("notebook.newCell")}</option>
      {opened.cells.map(c=><option key={c.index} value={c.index}>{t("notebook.numberedCell",{number:c.index+1})} · {c.source.split("\n")[0].slice(0,40)}</option>)}
    </select></label>}
    <div className="dsh-science-actions">
      <SegmentedControl id={id} label={t("notebook.language")} value={language} disabled={running} onChange={setLanguage}
        options={[{value:"python",label:"Python"},{value:"r",label:"R"}]} />
      <Input aria-label={t("notebook.kernelEnvironment")} placeholder={t("notebook.currentEnvironment")} maxLength={64} disabled={running}
        value={environment} onChange={event => setEnvironment(event.currentTarget.value)} />
    </div>
    <div role="tabpanel" id={id + "-" + language + "-panel"} aria-labelledby={id + "-" + language}>
      <textarea className="dsh-science-cell-code" aria-label={t("notebook.cellCode")} rows={6} value={code} disabled={running}
        onChange={event => setCode(event.target.value)} spellCheck={false} />
    </div>
    <p>{t("notebook.executionGuide")}</p>
    <div className="dsh-science-actions">
      <Button variant="primary" disabled={running || !notebook.trim() || !code.trim()} onClick={() => void run()}>{t("notebook.run")}</Button>
      {running && <Button variant="outline" onClick={() => pending.current?.abort()}>{t("notebook.cancel")}</Button>}
      {children}
    </div>
    {error && <p role="alert">{errorText(t,error)}</p>}
  </section>;
}
