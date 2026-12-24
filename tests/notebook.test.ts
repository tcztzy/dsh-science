import { describe, expect, it, vi } from "vitest";
import { notebookRoute, type NotebookHost } from "../src/notebook.js";

const agents: NotebookHost["agents"] = {
  get: () => ({runMaintenance: task => task(new AbortController().signal)}),
};
const connection = { isTrustedRequest: () => true };

function notebook(guard: NotebookHost["connection"] = connection, sessions = agents) {
  const execute = vi.fn<NotebookHost["tools"]["execute"]>(async () => ({ results: [{ result: { content: [] } }] }));
  const route = notebookRoute({ connection: guard, agents: sessions, tools: { execute } });
  return { route, execute };
}

function cellRequest(body: object, headers: Record<string, string> = {}) {
  return new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({notebook:"analysis.ipynb",...body}),
  });
}

describe("manual notebook", () => {
  it("rejects cross-origin code before dispatch", async () => {
    const { route, execute } = notebook();
    const response = await route.fetch(cellRequest(
      { language: "python", code: "x=1" }, { origin: "https://other.example", "sec-fetch-site": "cross-site" },
    ));
    expect(response.status).toBe(403);
    expect(execute).not.toHaveBeenCalled();
  });
  it("accepts the authenticated Desktop forwarder after native source validation", async () => {
    const trusted = vi.fn(() => true);
    const { route, execute } = notebook({ isTrustedRequest: trusted });
    // The owner-only route receives loopback traffic without Origin or Sec-Fetch-Site
    // after the Desktop web-document forwarder validates and replaces credentials.
    const request = cellRequest({language:"python",code:"print(21 * 2)"}, {host:"127.0.0.1:8000"});
    expect((await route.fetch(request)).status).toBe(200);
    expect(trusted).toHaveBeenCalledExactlyOnceWith(request);
    expect(execute).toHaveBeenCalledOnce();
  });
  it.each([
    ["native Host source rejection", {isTrustedRequest:() => false}, 403],
    ["missing native guard", {}, 403],
    ["legacy Host authentication rejection", {requestRejection:() => 401 as const}, 401],
  ] as const)("fails closed on %s even when the client metadata is absent", async (_, connection, status) => {
    const { route, execute } = notebook(connection);
    const response = await route.fetch(cellRequest({language:"python",code:"print(42)"}));
    expect(response.status).toBe(status);
    expect(execute).not.toHaveBeenCalled();
  });
  it("uses the same live agent and native tool pipeline", async () => {
    const agent = agents.get("s")!;
    const { route, execute } = notebook(connection, { get: () => agent });
    const response = await route.fetch(cellRequest(
      { language: "r", code: "x <- 1", environment: "stats" },
      { origin: "http://localhost", "sec-fetch-site": "same-origin" },
    ));
    expect(response.status).toBe(200);
    expect(execute).toHaveBeenCalledOnce();
    expect(execute.mock.calls[0][0]).toMatchObject({agent,calls:[{type:"tool-call",name:"r",
      arguments:JSON.stringify({code:"x <- 1",notebook:"analysis.ipynb",environment:"stats",human_description:"Manual notebook cell"})}]});
  });
  it("does not start a manual cell while DSH owns the agent for another turn", async () => {
    const route = notebookRoute({
      connection,
      agents: { get: () => ({runMaintenance() { throw new Error('agent "s" already has active work'); }}) },
      tools: { execute: async () => { throw new Error("unexpected dispatch"); } },
    });
    const response = await route.fetch(cellRequest({language:"python",code:"x = 1"}, {"sec-fetch-site":"same-origin"}));
    expect(response.status).toBe(409);
  });
});
