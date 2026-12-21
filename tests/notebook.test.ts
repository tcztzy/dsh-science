import { describe, expect, it, vi } from "vitest";
import { notebookRoute, type NotebookHost } from "../src/notebook.js";

const agents: NotebookHost["agents"] = {
  get: () => ({runMaintenance: task => task(new AbortController().signal)}),
};
const connection = { isTrustedRequest: () => true };

describe("manual notebook", () => {
  it("rejects cross-origin code before dispatch", async () => {
    let calls = 0;
    const route = notebookRoute({ connection, agents, tools: {execute: async () => { calls++; return {results:[]}; }} });
    const response = await route.fetch(new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
      method:"POST", headers:{origin:"https://other.example","sec-fetch-site":"cross-site","content-type":"application/json"},
      body:JSON.stringify({language:"python",code:"x=1"}),
    }));
    expect(response.status).toBe(403); expect(calls).toBe(0);
  });
  it("accepts the authenticated Desktop forwarder after native source validation", async () => {
    const trusted = vi.fn(() => true);
    const execute = vi.fn(async () => ({results:[{result:{content:[]}}]}));
    const route = notebookRoute({ connection:{isTrustedRequest:trusted}, agents, tools:{execute} });
    // The owner-only route receives loopback traffic without Origin or Sec-Fetch-Site
    // after the Desktop web-document forwarder validates and replaces credentials.
    const request = new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
      method:"POST",headers:{host:"127.0.0.1:8000","content-type":"application/json"},
      body:JSON.stringify({language:"python",code:"print(21 * 2)"}),
    });
    expect((await route.fetch(request)).status).toBe(200);
    expect(trusted).toHaveBeenCalledExactlyOnceWith(request);
    expect(execute).toHaveBeenCalledOnce();
  });
  it.each([
    ["native Host source rejection", {isTrustedRequest:() => false}, 403],
    ["missing native guard", {}, 403],
    ["legacy Host authentication rejection", {requestRejection:() => 401 as const}, 401],
  ] as const)("fails closed on %s even when the client metadata is absent", async (_, connection, status) => {
    const execute = vi.fn(async () => ({results:[]}));
    const route = notebookRoute({ connection, agents, tools:{execute} });
    const response = await route.fetch(new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
      method:"POST",headers:{"content-type":"application/json"},
      body:JSON.stringify({language:"python",code:"print(42)"}),
    }));
    expect(response.status).toBe(status);
    expect(execute).not.toHaveBeenCalled();
  });
  it("uses the same live agent and native tool pipeline", async () => {
    const agent = agents.get("s")!;
    let execution: unknown;
    const route = notebookRoute({connection,agents:{get:() => agent},tools:{execute:async input => {execution=input; return {results:[{result:{content:[]}}]};}}});
    const response = await route.fetch(new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
      method:"POST",headers:{origin:"http://localhost","sec-fetch-site":"same-origin","content-type":"application/json"},
      body:JSON.stringify({language:"r",code:"x <- 1",environment:"stats"}),
    }));
    expect(response.status).toBe(200);
    expect(execution).toMatchObject({agent,calls:[{type:"tool-call",name:"r",
      arguments:JSON.stringify({code:"x <- 1",environment:"stats",human_description:"Manual notebook cell"})}]});
  });
  it("does not start a manual cell while DSH owns the agent for another turn", async () => {
    const route = notebookRoute({
      connection,
      agents: { get: () => ({runMaintenance() { throw new Error('agent "s" already has active work'); }}) },
      tools: { execute: async () => { throw new Error("unexpected dispatch"); } },
    });
    const response = await route.fetch(new Request("http://dsh.internal/api/dsh-science/notebook?sessionId=s", {
      method:"POST",headers:{"sec-fetch-site":"same-origin","content-type":"application/json"},
      body:JSON.stringify({language:"python",code:"x = 1"}),
    }));
    expect(response.status).toBe(409);
  });
});
