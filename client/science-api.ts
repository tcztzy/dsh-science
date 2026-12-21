import { useState } from "react";

export function scienceEndpoint(route: string, sessionId: string, params: Record<string, string> = {}) {
  return new URL("api/dsh-science/" + route + "?" + new URLSearchParams({sessionId, ...params}), document.baseURI).href;
}

export function post(body: object): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}

/** Keep an old response from replacing the next session or version after cleanup. */
export function loadUntilUnmount<T>(
  load: (signal: AbortSignal) => Promise<T> | undefined, receive: (value: T) => void, fail: (message: string) => void,
  refreshMs?: number,
) {
  const controller = new AbortController();
  const { signal } = controller;
  const read = () => void load(signal)?.then(value => {
    if (!signal.aborted) receive(value);
  }).catch(error => {
    if (!signal.aborted) fail(error.message);
  });
  read();
  const timer = refreshMs && setInterval(() => { if (!document.hidden) read(); }, refreshMs);
  return () => {
    controller.abort();
    if (timer) clearInterval(timer);
  };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(task: () => Promise<void>, clearError = true) {
    setBusy(true);
    if (clearError) setError("");
    try { await task(); }
    catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return { busy, error, setError, run };
}

export function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  return fetch(url, { signal, credentials: "same-origin" }).then(async response => {
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(body?.error ?? "Science data is not available in this DSH session.");
    }
    return response.json() as Promise<T>;
  });
}
