import { Button, Input, SegmentedControl } from "@deepseek-ai/dsh-client-ui-primitives";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Manual cells use the session's native tool dispatcher; no chat message is submitted. */
export function Notebook({ session, refresh, children }: { session: string; refresh: () => void; children: ReactNode }) {
  const id = useId();
  const endpoint = new URL("api/dsh-science/notebook?" + new URLSearchParams({sessionId:session}), document.baseURI).href;
  const [language, setLanguage] = useState<"python" | "r">("python");
  const [code, setCode] = useState("");
  const [environment, setEnvironment] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => pending.current?.abort(), []);
  const run = async () => {
    const controller = new AbortController();
    pending.current = controller;
    setRunning(true); setError("");
    try {
      const response = await fetch(endpoint, {method:"POST", headers:{"content-type":"application/json"},
        signal:controller.signal, body:JSON.stringify({language,code,environment:environment.trim() || undefined})});
      if (!response.ok) throw new Error((await response.json()).error);
    } catch (error) {
      setError(controller.signal.aborted ? "Cancellation requested. Check the execution log before running again." : String((error as Error).message));
    } finally {
      pending.current = undefined; setRunning(false); refresh();
    }
  };
  return <section aria-label="Run notebook cell">
    <div className="dsh-science-actions">
      <SegmentedControl id={id} label="Language" value={language} disabled={running} onChange={setLanguage}
        options={[{value:"python",label:"Python"},{value:"r",label:"R"}]} />
      <Input aria-label="Kernel environment" placeholder="Current environment" maxLength={64} disabled={running}
        value={environment} onChange={event => setEnvironment(event.currentTarget.value)} />
    </div>
    <div role="tabpanel" id={id + "-" + language + "-panel"} aria-labelledby={id + "-" + language}>
      <textarea className="dsh-science-cell-code" aria-label="Cell code" rows={6} value={code} disabled={running}
        onChange={event => setCode(event.target.value)} spellCheck={false} />
    </div>
    <p>Leave blank to share this chat’s kernel, or enter a Conda name or <code>project</code>.
      Switching environments or cancelling a running cell clears its variables.</p>
    <div className="dsh-science-actions">
      <Button variant="primary" disabled={running || !code.trim()} onClick={() => void run()}>Run cell</Button>
      {running && <Button variant="outline" onClick={() => pending.current?.abort()}>Cancel cell</Button>}
      {children}
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}
