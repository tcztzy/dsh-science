import { useState } from "react";

export function scienceEndpoint(route: string, sessionId: string, params: Record<string, string> = {}) {
  return new URL("api/dsh-science/" + route + "?" + new URLSearchParams({sessionId, ...params}), document.baseURI).href;
}

export function post(body: object, signal?: AbortSignal): RequestInit {
  return { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal };
}

export async function fetchJson<T>(url: string | URL, init: RequestInit, fallback?: string): Promise<T> {
  const response = await fetch(url, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || fallback);
  return data;
}

/** A fixed interval polls visible tabs. A callback can instead schedule the next read after a result. */
export function loadUntilUnmount<T>(
  load: string | ((signal: AbortSignal) => Promise<T> | undefined), receive: (value: T) => void, fail: (message: string) => void,
  refreshMs?: number | ((value: T) => number | false),
) {
  const controller = new AbortController();
  const { signal } = controller;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const fetchData = typeof load === "string" ? () => request<T>(load, signal) : () => load(signal);
  const read = () => void fetchData()?.then(value => {
    if (signal.aborted) return;
    receive(value);
    const delay = typeof refreshMs === "function" && refreshMs(value);
    if (delay) retry = setTimeout(read, delay);
  }).catch(error => {
    if (!signal.aborted) fail(error.message);
  });
  read();
  const timer = typeof refreshMs === "number" && setInterval(() => { if (!document.hidden) read(); }, refreshMs);
  return () => {
    controller.abort();
    clearTimeout(retry);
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
