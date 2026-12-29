import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it, vi } from "vitest";

const dsh = process.env.DSH_SCIENCE_TEST_DSH;
const reviewProvider = process.env.DSH_SCIENCE_TEST_REVIEW_PROVIDER ?? "spawn";

it.skipIf(!dsh)("loads Science and checks independent read-only Review Sessions", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "science-host-")));
  const cwd = join(root, "workspace");
  mkdirSync(cwd);
  const env = {
    PATH: process.env.PATH, HOME: root, TMPDIR: root, DSH_HOME: join(root, "dsh"),
    DSH_TELEMETRY_MODE: "DISABLED", DSH_TELEMETRY_DISABLED: "1",
    npm_config_cache: join(root, "npm"), npm_config_offline: "true", SCIENCE_PROBE_LOG:join(root,"requests.jsonl"),
  };
  let child: ReturnType<typeof spawn> | undefined;
  try {
    const archive = execFileSync("npm", ["pack", "--silent", "--ignore-scripts", "--pack-destination", root],
      { encoding: "utf8", env, timeout: 30_000 }).trim();
    execFileSync("tar", ["-xzf", archive], { cwd: root });
    // Use the packed files and already installed dependencies; no package or model downloads.
    const bundle = join(root, "package");
    symlinkSync(resolve("node_modules"), join(bundle, "node_modules"), "junction");
    execFileSync(dsh!, ["plugin", "--profile", "web", "add", "--offline", "link:" + bundle], { cwd, env, timeout: 30_000 });
    // A fixed local adapter exercises actual model declarations and native spawn.
    // Remote model providers and the title-model request are disabled.
    const patch=join(root,"offline.patch.yml");
    writeFileSync(patch,`- id: science
  config:
    provider: ${reviewProvider}
    reviewInstruction: VERIFY-FIXTURE-INSTRUCTION
- id: session-log-deepseek
  config:
    enabled: false
- id: llm-deepseek
  disabled: true
- id: llm-deepseek-account
  disabled: true
- id: llm-pi-ai
  disabled: true
- id: session-title-llm
  disabled: true
- id: agent-default-model
  config:
    provider: offline
    model: fixed
- insert:
    - id: science-test-model
      name: ./offline.mjs
    - id: science-test-observer
      name: ./observer.mjs
`);
    writeFileSync(join(root,"offline.mjs"),`import { appendFileSync } from 'node:fs';
export const inject=['llm','agents'];
let host;
export function apply(ctx) {
 host=ctx;
 const model={provider:'offline',id:'fixed',name:'Fixed',inputModalities:['text'],context:{contextWindow:131072}};
 ctx.llm.registerAdapter(['offline'],{providerInfo:id=>({id,name:id}),listModels:async()=>[model],resolveModel:async()=>model,
 providerRetryPolicy:()=>undefined,imageRequestPricing:()=>undefined,prepareCall:async()=>({model,stream}),stream});
}
async function* stream({messages,tools=[]}) {
 const reviewer=tools.some(tool=>tool.name==='review_evidence');
 if(reviewer){
  const agent=host.agents.list().find(agent=>agent.ctx.tools.getAll(agent).some(tool=>tool.name==='review_evidence'));
  const events=await agent.session.readEvents();
  appendFileSync(process.env.SCIENCE_PROBE_LOG,JSON.stringify({kind:'review-session',id:agent.id,header:agent.session.header,
   sandbox:agent.ctx.get('sandboxPolicy').resolve({session:agent.session}),
   approval:events.findLast(event=>event.type==='approval/policy')?.data})+'\\n');
 }
 const text=JSON.stringify(messages.filter(m=>m.role==='user'));
 appendFileSync(process.env.SCIENCE_PROBE_LOG,JSON.stringify({kind:'request',reviewer,names:tools.map(t=>t.name),text})+'\\n');
 if(!reviewer && messages.at(-1)?.role==='user' && JSON.stringify(messages.at(-1)).includes('START-ORDINARY-NAMED-CHILD')) {
  const id=crypto.randomUUID(),name='subagent',args=JSON.stringify({name:'science-reviewer',description:'Ordinary same-name task',prompt:'ORDINARY-SAME-NAME-CHILD'});
  yield {type:'block-start',index:0,blockType:'tool-call'};
  yield {type:'tool-call-delta',index:0,id,name,argumentsDelta:args};
  yield {type:'block-end',index:0,block:{type:'tool-call',id,name,arguments:args}};
  yield {type:'usage',usage:{inputTokens:1,outputTokens:1}};
  yield {type:'finish',reason:{kind:'tool-calls'}};return;
 }
 const block={type:'text',text:reviewer?'{"findings":[]}':'Fixed main reply.'};
 yield {type:'block-start',index:0,blockType:block.type};
 yield {type:'text-delta',index:0,text:block.text};
 yield {type:'block-end',index:0,block};
 yield {type:'usage',usage:{inputTokens:1,outputTokens:1}};
 yield {type:'finish',reason:{kind:'stop'}};
}
`);
    writeFileSync(join(root,"observer.mjs"),`import { appendFileSync } from 'node:fs';
export function apply(ctx) {
 const log=row=>appendFileSync(process.env.SCIENCE_PROBE_LOG,JSON.stringify(row)+'\\n');
 ctx.on('agent/created',async({agent})=>{
  if(agent.session.header.agentPreset==='science'){
   agent.ctx.get('permissionPresets').set(agent.session,'danger-full-access');
   log({kind:'parent-policy',sandbox:agent.ctx.get('sandboxPolicy').resolve({session:agent.session})});
  }
 },{global:true});
 ctx.on('user-questions/request',(request,next)=>{
  if(!request.questions.some(question=>question.id==='review-target'))return next();
  log({kind:'selection',questions:request.questions});
  return {answers:request.questions.map(question=>({id:question.id,selected:['Session']}))};
 },{global:true});
}
`);
    child = spawn(dsh!, ["web", "--patch", patch, "--host", "127.0.0.1", "--port", "0", "--no-open"], { cwd, env });
    let log = "";
    child.stdout?.on("data", (chunk: Buffer) => { log += chunk.toString(); });
    child.stderr?.on("data", (chunk: Buffer) => { log += chunk.toString(); });
    const url = await vi.waitFor(() => {
      const ready = /http:\/\/127\.0\.0\.1:\d+\/\?token=[^\s]+/u.exec(log)?.[0];
      expect(ready, "Isolated Web host did not report its address").toBeDefined();
      return ready!;
    }, { timeout: 30_000 });
    const origin = new URL(url).origin;
    const bootstrap = await fetch(url, { redirect:"manual" });
    const cookie = bootstrap.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
    expect(cookie.length).toBeGreaterThan(0);
    async function request(path: string, body?: unknown) {
      const response = await fetch(origin + path, {
        method: body === undefined ? "GET" : "POST",
        headers: { Cookie:cookie, "Sec-Fetch-Site":"same-origin", ...(body !== undefined && { Origin:origin, "Content-Type":"application/json" }) },
        ...(body !== undefined && { body:JSON.stringify(body) }),
      });
      return { status:response.status, body:await response.json() as unknown };
    }
    function rpc(method: string, args: object) {
      return request("/api/" + method, { type:"client-request", rpcId:randomUUID(), method, payload:{ args } });
    }
    expect(await rpc("agentPresets/list", {})).toMatchObject({ status:200, body:{ result:{ ok:true, value:{
      presets:expect.arrayContaining([expect.objectContaining({ id:"science" })]),
    }}}});
    const sessionId = "session-" + randomUUID();
    expect(await rpc("session/create", { request:{ cwd, agentPreset:"science", sessionId } })).toMatchObject({
      status:200, body:{ result:{ ok:true, value:{ sessionId, agentPreset:"science" } } },
    });
    expect(await request("/api/dsh-science/research?sessionId=" + sessionId)).toMatchObject({
      status:200, body:{ cells:[], versions:[] },
    });
    expect(await request("/api/dsh-science/reviewer?sessionId=" + sessionId)).toMatchObject({
      status:200, body:{ backends:expect.arrayContaining([expect.objectContaining({ id:"spawn", status:"ready" })]), settings:{backend:reviewProvider}, runs:[] },
    });
    expect(await rpc("agentPresets/list", {})).not.toMatchObject({body:{result:{value:{presets:expect.arrayContaining([expect.objectContaining({id:"science-reviewer"})])}}}});
    expect(await request("/api/dsh-science/notebook?sessionId=" + sessionId,
      { language:"python", code:"print(42)", notebook:"probe.ipynb" })).toMatchObject({
      status:422, body:{ error:expect.stringContaining("Prepare the project's locked Python environment") },
    });
    const reviewerEndpoint="/api/dsh-science/reviewer?sessionId="+sessionId;
    expect(await request(reviewerEndpoint,{backend:"spawn",every:1})).toMatchObject({
      status:200,body:{settings:{backend:"spawn"}},
    });
    expect((await request(reviewerEndpoint)).body).not.toHaveProperty("settings.every");
    expect(await rpc("session/selectModel",{request:{sessionId,provider:"offline",model:"fixed"}})).toMatchObject({
      body:{result:{ok:true,value:{selected:{provider:"offline",model:"fixed"}}}},
    });
    async function send(text:string) {
      expect(await rpc("session/prompt",{request:{sessionId,requestId:randomUUID(),mode:"queue",content:[{type:"text",text}]}}))
        .toMatchObject({body:{result:{ok:true,value:{accepted:true}}}});
      expect(await rpc("session/wait",{request:{sessionId,timeoutMs:5000}}))
        .toMatchObject({body:{result:{ok:true,value:{reason:"idle"}}}});
    }
    function records() {
      return readFileSync(env.SCIENCE_PROBE_LOG,"utf8").trim().split("\n")
        .map(line=>JSON.parse(line) as {kind:string;reviewer:boolean;names:string[];text:string;id:string;header:{agentPreset:string;parentSession?:string;cwd:string};sandbox:{mode:string};approval:{policy:string};questions:{options:{label:string}[]}[]});
    }
    expect(await rpc("commands/list",{agentId:sessionId})).toMatchObject({body:{result:{ok:true,value:expect.arrayContaining([expect.objectContaining({name:"review"})])}}});
    // A focused review starts before this session has any assistant reply.
    const cmd=await rpc("commands/execute",{agentId:sessionId,line:"/review Check sample counts",submittedAttachments:[]});
    expect(cmd).toMatchObject({body:{result:{ok:true,value:{result:{kind:"success"}}}}});
    await vi.waitFor(async()=>expect(await request(reviewerEndpoint)).toMatchObject({body:{runs:[
      expect.objectContaining({status:"complete",backend:reviewProvider,findings:[]}),
    ]}}),{timeout:5000});
    const reviewCall=records().find(row=>row.kind==="request"&&row.reviewer);
    expect(reviewCall?.names.toSorted()).toEqual(["review_calculate","review_evidence","review_publish"]);
    expect(reviewCall?.text).toContain("VERIFY-FIXTURE-INSTRUCTION");
    expect(reviewCall?.text).toContain("Check sample counts");
    const reviewSession=records().find(row=>row.kind==="review-session");
    expect(reviewSession).toMatchObject({header:{agentPreset:"minimal"},sandbox:{mode:"read-only"},approval:{policy:"never"}});
    expect(reviewSession?.id).not.toBe(sessionId);
    expect(reviewSession?.header.parentSession).toBeUndefined();
    expect(reviewSession?.header.cwd).not.toBe(cwd);
    expect(records().find(row=>row.kind==="parent-policy")).toMatchObject({sandbox:{mode:"danger-full-access"}});

    await send("Ordinary fixture.");
    expect(records().filter(row=>row.kind==="request"&&!row.reviewer).at(-1)).toMatchObject({
      names:expect.arrayContaining(["python","write","subagent"]),
    });
    await send("START-ORDINARY-NAMED-CHILD");
    await vi.waitFor(()=>expect(records().find(row=>!row.reviewer&&row.text?.includes("ORDINARY-SAME-NAME-CHILD"))).toMatchObject({
      names:expect.arrayContaining(["write"]),
    }),{timeout:5000});
    expect(records().filter(row=>row.kind==="review-session")).toHaveLength(1);
    expect(await request(reviewerEndpoint)).toMatchObject({body:{runs:[expect.objectContaining({status:"complete"})]}});

    // The bare command uses the native question service; the test answerer chooses Session.
    expect(await rpc("commands/execute",{agentId:sessionId,line:"/review",submittedAttachments:[]}))
      .toMatchObject({body:{result:{ok:true,value:{result:{kind:"success"}}}}});
    expect(records().find(row=>row.kind==="selection")?.questions[0].options.map(option=>option.label)).toEqual(["Session"]);
    await vi.waitFor(async()=>expect(await request(reviewerEndpoint)).toMatchObject({body:{runs:[
      expect.objectContaining({status:"complete"}),expect.objectContaining({status:"complete"}),
    ]}}),{timeout:5000});


  } finally {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      await Promise.race([exited, new Promise<void>(done => setTimeout(done, 3000).unref())]);
      if (child.exitCode === null && child.signalCode === null) { child.kill("SIGKILL"); await exited; }
    }
    rmSync(root, { force:true, recursive:true });
  }
}, 90_000);
