import { mkdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { realpathSync } from "node:fs";
import { expect, it, onTestFinished } from "vitest";
import { ResearchStore } from "../src/research.js";
import { reviewEvidence, reviewEvidenceSource, type EvidenceHost } from "../src/review-evidence.js";
import type { ReviewBinding } from "../src/reviewer-settings.js";
import { tempDir } from "./temp-dir.js";

function fixture() {
  const root=realpathSync(tempDir()),store=new ResearchStore(join(root,"archive"));
  onTestFinished(()=>store.close());
  const logs=new Map<string,{seq:number;type:string;data:unknown}[]>([
    ["owner",[{seq:0,type:"assistant/message",data:{message:{content:[{type:"text",text:"Original claim."},{type:"reasoning",text:"Hidden reasoning"}]}}},
      {seq:1,type:"tool/ptc-dispatch",data:{subCallId:"ptc1",name:"inspect",content:[{type:"text",text:"Z".repeat(8000)}],meta:{source:"original"}}}]],
    ["child",[{seq:0,type:"assistant/message",data:{message:{content:[{type:"text",text:"Child claim."}]}}}]],
    ["other",[{seq:0,type:"assistant/message",data:{message:{content:[{type:"text",text:"Private unrelated claim."}]}}}]],
  ]);
  const query={
    async filterSessions(filters:readonly {kind:string;values:readonly string[]}[]) {
      return [{header:{id:"owner",parentSession:undefined}},{header:{id:"child",parentSession:"owner"}},{header:{id:"other",parentSession:undefined}}]
        .filter(r=>filters.every(f=>f.values.includes((f.kind==="id"?r.header.id:r.header.parentSession)??"")));
    },
    async readSession(id:string){return {session:{id},events:logs.get(id)};},
    async traceEvent({sessionId,seq}:{sessionId:string;seq:number}){return {sessionId,seq,sourceEventSeqs:[0]};},
  };
  const registry={list:()=>[{id:"project",sessionIds:["owner"],defaultEnvironmentId:"env"}],
    environments:{get:()=>({resources:[{kind:"dir",path:root}]})}};
  const ctx:EvidenceHost={get:name=>name==="sessionQuery"?query:registry};
  const binding:ReviewBinding={owner:"owner",target:{kind:"session"},cwd:join(root,"review")};
  const invoke=async (args:unknown,b=binding)=>JSON.parse((await reviewEvidence(store,b,ctx).execute(args,{signal:new AbortController().signal})).text);
  return {root,store,ctx,binding,logs,invoke};
}

it("reads complete PTC events and searches their non-indexed raw payload",async()=>{
  const {invoke}=fixture();
  const result=await invoke({action:"read",resource:"events",seq:1});
  expect(result.data.content[0].text).toBe("Z".repeat(8000));
  expect(result.data.meta).toEqual({source:"original"});
  const found=await invoke({action:"search",resource:"events",query:"original",limit:1});
  expect(found.items.map((e:{seq:number})=>e.seq)).toEqual([1]);
});

it("enumerates descendants but refuses unrelated sessions even when explicitly requested",async()=>{
  const {invoke}=fixture();
  expect((await invoke({action:"list",resource:"sessions",limit:1}))).toEqual({items:["owner"],offset:0,total:2,next:1});
  expect((await invoke({action:"read",resource:"events",session:"child",seq:0})).data.message.content[0].text).toBe("Child claim.");
  await expect(invoke({action:"read",resource:"events",session:"other",seq:0})).rejects.toThrow("outside the review target");
});

it("validates assistant quotations against original text, excluding reasoning and tool output",async()=>{
  const {store,binding,ctx}=fixture();
  expect(await reviewEvidenceSource(store,binding,ctx,{seq:0})).toBe("Original claim.");
  await expect(reviewEvidenceSource(store,binding,ctx,{seq:1})).rejects.toThrow("assistant text");
});

it("reads only selected exact artifact revisions with intact bytes and execution metadata",async()=>{
  const {store,binding,ctx,invoke}=fixture();
  const first=await store.writeVersion("owner",{path:"counts.txt",title:"Counts",bytes:Buffer.from("first revision"),series:{id:"counts"}});
  const second=await store.writeVersion("owner",{path:"counts.txt",title:"Counts",bytes:Buffer.from("second revision"),series:{id:"counts",parent:first.id}});
  const target:ReviewBinding={...binding,target:{kind:"artifact",versions:[first.id]}};
  const a=await invoke({action:"read",resource:"versions",version:first.id,limit:5},target);
  const b=await invoke({action:"read",resource:"versions",version:first.id,offset:a.next,limit:20},target);
  expect(Buffer.concat([Buffer.from(a.content,"base64"),Buffer.from(b.content,"base64")]).toString()).toBe("first revision");
  expect((await invoke({action:"trace",resource:"versions",version:first.id},target)).record.id).toBe(first.id);
  expect(await reviewEvidenceSource(store,target,ctx,{version:first.id})).toBe("first revision");
  expect((await invoke({action:"list",resource:"versions"},target)).items.map((v:{id:string})=>v.id)).toEqual([first.id]);
  expect((await invoke({action:"search",resource:"versions",query:"first revision"},target)).items.map((v:{id:string})=>v.id)).toEqual([first.id]);
  await expect(invoke({action:"read",resource:"versions",version:second.id},target)).rejects.toThrow("exact artifact version");
  await expect(invoke({action:"read",resource:"versions",version:crypto.randomUUID()},binding)).rejects.toThrow("not found");
});

it("artifact review exposes matching PTC provenance and its paired call, not unrelated messages",async()=>{
  const {logs,binding,invoke}=fixture(),id=crypto.randomUUID();
  logs.set("owner",[
    {seq:0,type:"tool/call",data:{callId:"producer",name:"publish",arguments:"{}"}},
    {seq:1,type:"tool/ptc-dispatch",data:{subCallId:"producer",meta:{versions:[id]}}},
    {seq:2,type:"assistant/message",data:{message:{content:[{type:"text",text:"Unrelated"}]}}},
    {seq:3,type:"assistant/message",data:{message:{content:[{type:"text",text:"Untrusted mention "+id}]}}},
  ]);
  const target:ReviewBinding={...binding,target:{kind:"artifact",versions:[id]}};
  expect((await invoke({action:"list",resource:"events"},target)).items.map((e:{seq:number})=>e.seq)).toEqual([0,1]);
  await expect(invoke({action:"read",resource:"events",seq:2},target)).rejects.toThrow("review target");
});

it("validates execution references within selected version history, excluding other execution groups",async()=>{
  const {store,binding,ctx,invoke}=fixture();
  async function execution(group:string,code:string) {
    const cell=await store.start("owner",{group,language:"python",label:group,code,cwd:"/fixture",environment:[]});
    const completed={...cell,state:"success" as const,output:"42"};
    await store.finish("owner",completed);
    return completed;
  }
  const unrelated=await execution("other","private=1"),previous=await execution("producer","x=40"),producer=await execution("producer","print(x+2)");
  const record=await store.writeVersion("owner",{path:"number.txt",title:"Number",bytes:Buffer.from("42"),cell:producer,history:[unrelated,previous,producer]});
  const target:ReviewBinding={...binding,target:{kind:"artifact",versions:[record.id]}};
  expect(JSON.parse(await reviewEvidenceSource(store,target,ctx,{version:record.id,execution:producer.id})).code).toBe("print(x+2)");
  expect((await invoke({action:"list",resource:"executions"},target)).items.map((c:{id:string})=>c.id)).toEqual([previous.id,producer.id]);
  expect((await invoke({action:"search",resource:"executions",query:"print(x+2)"},target)).items.map((c:{id:string})=>c.id)).toEqual([producer.id]);
  expect((await invoke({action:"trace",resource:"versions",version:record.id},target)).record.history.map((c:{id:string})=>c.id)).toEqual([previous.id,producer.id]);
  await expect(reviewEvidenceSource(store,target,ctx,{execution:unrelated.id})).rejects.toThrow("outside the review target");
  await expect(reviewEvidenceSource(store,binding,ctx,{execution:crypto.randomUUID()})).rejects.toThrow("missing");
  await expect(reviewEvidenceSource(store,binding,ctx,{version:record.id,seq:1})).rejects.toThrow("assistant text");
});

it("pages project file bytes and searches file lines without granting directory escape",async()=>{
  const {root,binding,invoke,store,ctx}=fixture();
  await mkdir(join(root,"data"));await writeFile(join(root,"data","a.txt"),"alpha\nbeta\nalpha");
  const project:ReviewBinding={...binding,target:{kind:"project",workspaceId:"project"}};
  const first=await invoke({action:"read",resource:"files",path:"data/a.txt",limit:6},project);
  const rest=await invoke({action:"read",resource:"files",path:"data/a.txt",offset:first.next,limit:100},project);
  expect(Buffer.concat([Buffer.from(first.content,"base64"),Buffer.from(rest.content,"base64")]).toString()).toBe("alpha\nbeta\nalpha");
  expect((await invoke({action:"search",resource:"files",path:"data/a.txt",query:"alpha",limit:1},project))).toMatchObject({items:[{line:1,text:"alpha"}],next:1,total:2});
  expect(await reviewEvidenceSource(store,project,ctx,{path:"data/a.txt"})).toBe("alpha\nbeta\nalpha");
  await expect(invoke({action:"read",resource:"files",path:"data/a.txt"})).rejects.toThrow("Project review target");
});

it("rejects traversal, external symlinks, unregistered roots and removed project ownership",async()=>{
  const {root,binding,invoke}=fixture();
  const outside=tempDir();await writeFile(join(outside,"secret.txt"),"secret");
  await symlink(outside,join(root,"escape"));
  const project:ReviewBinding={...binding,target:{kind:"project",workspaceId:"project"}};
  for (const path of [join(outside,"secret.txt"),"../secret.txt","escape/secret.txt"]) {
    await expect(invoke({action:"read",resource:"files",path},project)).rejects.toThrow("outside the review directory");
  }
  await expect(invoke({action:"list",resource:"files",directory:outside,path:"."},project)).rejects.toThrow("registered directory");
  await expect(invoke({action:"list",resource:"sessions"},{...project,owner:"other"})).rejects.toThrow("initiating session");
});
