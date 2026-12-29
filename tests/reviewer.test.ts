import { tempDir } from "./temp-dir";
import { expect, it, onTestFinished,vi } from "vitest";
import { defaultReviewer,type ReviewBinding } from "../src/reviewer-settings";
import { ResearchStore } from "../src/research.js";
import { reviewRunner, type ReviewEvent, type Agent,type ReviewHost } from "../src/reviewer.js";

const missingQuote = /Review quote was not found in the cited source/;
const missingEvidence = /Artifact version not found/;
const different = /different version/;
it.each([
  ["grounded", "current", undefined],
  ["invented quote", "current", missingQuote],
  ["invented evidence", "nonexistent", missingEvidence],
  ["wrong version", "prior", different],
  ["explicit citation", "prior", different],
  ["historical", "prior", undefined],
  ["comparison", "prior", undefined],
  ["tool output", "current", undefined],
  ["wrong output", "prior", different],
] as const)("records Reviewer findings only when grounded: %s", async (kind, version, error) => {
  const dir = tempDir();
  vi.stubEnv("TMPDIR",dir);
  onTestFinished(()=>{vi.unstubAllEnvs();});
  const store = new ResearchStore(dir);
  const id = "fixture";
  const table = { path: "counts.txt", title: "Counts" };
  const previous = await store.writeVersion(id, {
    ...table, bytes: Buffer.from("Observed: 20\n"), series: { id: "counts" },
  });
  const evidence = await store.writeVersion(id, {
    ...table, bytes: Buffer.from("Observed: 18\n"), series: { id: "counts", parent: previous.id },
  });
  const cite = (ref:string) => " {{artifact:" + ref + "}}";
  const oldClaim = "The prior table reported 20 samples.";
  const prior = oldClaim + cite(previous.id);
  const current = "The current table reports 18." + cite(evidence.id);
  const comparison = prior + " " + current;
  const claim = "There were 20 samples.";
  const implicit = kind === "tool output" || kind === "wrong output";
  const comparing = kind === "comparison" || kind === "explicit citation";
  const assistant = (seq: number, text: string) => ({
    seq, type: "assistant/message", data: { message: { content: [{ type: "text", text }] } },
  });
  const events:ReviewEvent[] = [
    assistant(1, "Earlier context ".repeat(400) + prior),
    {seq:2,type:"user/message",data:{source:{kind:"user"},content:[{type:"text",text:"Confirm the current sample count."}]}},
    {seq:3,type:"tool/result",data:{meta:{versions:implicit ? [evidence.id] : []}}},
    assistant(4, comparing ? comparison : implicit ? claim : claim + cite(evidence.id)),
    {seq:5,type:"turn/end",data:{reason:{kind:"completed"}}},
    ...Array.from({length:16},(_,index)=>assistant(6+index,"Later context "+index)),
    assistant(22, "An unfinished answer."),
  ];
  const quotes: Partial<Record<typeof kind, string>> = {
    "invented quote": "Never said this.", historical: oldClaim, comparison, "explicit citation": current,
  };
  const finding = {
    verdict: "contradicted", messageSeq: kind === "historical" ? 1 : 4, quote: quotes[kind] ?? claim,
    evidence:[{relation:"challenges",detail:"Inspect the cited table.",ref:{prior:previous.id,current:evidence.id,nonexistent:"00000000-0000-4000-8000-000000000099"}[version]}],
  };
  let prompt = "", disposed = false, childId="";
  const bindings=new Map<string,ReviewBinding>();
  const pending=Promise.withResolvers<void>();
  const owner:Agent={id,model:{current:()=>({provider:"example",model:"inherited"})},followup(){},whenIdle:async()=>{},cancel(){}};
  const host:ReviewHost={
    agents:{get:key=>key===id?owner:undefined,async create(options) {
      childId=options.sessionId;
      expect(options.meta).toMatchObject({agentPreset:"minimal"});
      expect(bindings.get(childId)).toMatchObject({owner:id,target:{kind:"session"},cwd:options.meta.cwd});
      const agent:Agent={...owner,id:childId,followup(message){
        prompt=JSON.stringify(message);
        pending.resolve();
      },whenIdle:()=>pending.promise};
      return {agent,async dispose(){disposed=true;}};
    }},
    workspaceRegistry:{resolveBySession:()=>undefined},
    userQuestions:{async ask(){throw new Error("An explicit focus should resolve the Session without asking.");}},
    sessionQuery:{async readSession(key){return {session:{id:key,createdAt:0},events:key===id?events:[
      assistant(0,kind === "grounded" ? "Review\n```json\n" + JSON.stringify({findings:[finding]}) + "\n```" : JSON.stringify({findings:[finding]})),{seq:1,type:"turn/end",data:{reason:{kind:"completed"}}},
    ]};}},
    get(name){return name==="sessionQuery"?{...this.sessionQuery,filterSessions:async()=>[{header:{id}}]}:this.workspaceRegistry;},
  };
  const runner = reviewRunner(host,store,{load:()=>defaultReviewer,save:async()=>{},
    getReview:key=>bindings.get(key),bind:async(key,binding)=>{bindings.set(key,binding);},
    reviews:key=>[...bindings].filter(([,binding])=>binding.owner===key)});
  onTestFinished(runner.close);
  const run = await runner.start(id,"Check uncertainty");
  expect(run?.status).toBe("running");
  const reopened = new ResearchStore(dir);
  await expect.poll(async () => (await runner.runs(id))[0]?.status)
    .toBe(error ? "error" : "complete");
  const [saved] = await runner.runs(id);
  expect(saved.childId).toBe(childId);
  expect(prompt).toContain("Check uncertainty");
  expect(prompt).not.toContain("Observed: 18");
  expect(prompt).not.toContain("Observed: 20");
  expect(prompt).not.toContain("An unfinished answer.");
  expect(prompt).not.toContain(claim);
  expect((await host.sessionQuery.readSession(id)).events).toEqual(events);
  if (error) {
    expect(saved.findings).toBeUndefined();
    expect(saved.error).toMatch(error);
    expect(reopened.assessments(id)).toHaveLength(0);
  } else {
    expect(saved.findings).toMatchObject([{verdict:finding.verdict,quote:finding.quote,detail:"Inspect the cited table."}]);
    expect(reopened.assessments(id)).toMatchObject([{claim:finding.quote,verdict:finding.verdict,agent_session_id:childId,session_id:id, evidence:[{relation:"challenges",source_ref:{artifact_version_id:finding.evidence[0].ref}}]}]);
  }
  expect(disposed).toBe(false);
});

it.each(["spawn","fork","acp","codex","claude-code"] as const)("uses native Review Sessions or rejects unsupported %s without switching",async backend=>{
  const dir=tempDir();
  vi.stubEnv("TMPDIR",dir);
  onTestFinished(()=>{vi.unstubAllEnvs();});
  const store=new ResearchStore(dir);
  const id="fixture",bindings=new Map<string,ReviewBinding>();
  const pending=Promise.withResolvers<void>();
  let count=0,prompt="",childId="";
  const owner:Agent={id,model:{current:()=>({provider:"example",model:"inherited"})},followup(){},whenIdle:async()=>{},cancel(){}};
  const host:ReviewHost={
    agents:{get:()=>owner,async create(options){
      count++;childId=options.sessionId;
      expect(options).toMatchObject({meta:{agentPreset:"minimal"},agentOptions:{provider:"example",model:"inherited"}});
      return {agent:{...owner,id:childId,followup(message){prompt=JSON.stringify(message);},whenIdle:()=>pending.promise},async dispose(){}};
    }},
    subagents:{getProvider:()=>({continuable:true,capabilities:{agentPreset:true,agentOptions:true}})},
    workspaceRegistry:{resolveBySession:()=>undefined},
    userQuestions:{async ask(){throw new Error("Unexpected target question.");}},
    sessionQuery:{async readSession(key){return {session:{id:key,createdAt:0},events:key===id?[]:[
      {seq:0,type:"assistant/message",data:{message:{content:[{type:"text",text:'## Observed data\n```json\n{"n":3}\n```\nThe mean was 2.'}]}}},
      {seq:1,type:"turn/end",data:{reason:{kind:"completed"}}},
    ]};}},
    get(name){return name==="sessionQuery"?{...this.sessionQuery,filterSessions:async()=>[{header:{id}}]}:this.workspaceRegistry;},
  };
  const runner=reviewRunner(host,store,{load:()=>({backend}),save:async()=>{},getReview:key=>bindings.get(key),
    bind:async(key,binding)=>{bindings.set(key,binding);},reviews:key=>[...bindings].filter(([,binding])=>binding.owner===key)});
  onTestFinished(runner.close);
  expect(runner).not.toHaveProperty("turn");
  expect(count).toBe(0);
  if(backend!=="spawn") {
    await expect(runner.start(id,"Check uncertainty")).rejects.toThrow(/scoped access|restrictions/);
    expect(count).toBe(0);
    expect(bindings.size).toBe(0);
    return;
  }
  await runner.start(id,"Check uncertainty");
  await expect(runner.start(id,"Check uncertainty")).rejects.toThrow("A review is already running.");
  expect(count).toBe(1);
  expect(prompt).toContain("Check uncertainty");
  pending.resolve();
  await expect.poll(async()=> (await runner.runs(id))[0]?.status).toBe("complete");
});
