import { expect,it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { tempDir } from "./temp-dir";
import { ResearchStore,researchResponse } from "../src/research";
import { assessmentTool } from "../src/research-tools";
import { defaultReviewer,openAssessmentSettings } from "../src/reviewer-settings";

it("records independently assessed claims from root and nested child sessions with host ownership",async()=>{
  const home=tempDir(),store=new ResearchStore(home);
  const asset=await store.writeVersion("root",{title:"Audit",path:"overlap.tsv",bytes:Buffer.from("same\t80\n")});
  const owner=async(id:string)=>["root","child","grandchild"].includes(id)?"root":"unrelated";
  const tool=assessmentTool(store,{owner,events:async()=>[{seq:3,type:"assistant/message",data:{message:{content:[{type:"text",text:"80/80 are identical"}]}}}]});
  const dispatch=(id:string,input:unknown)=>tool.execute(input,{agent:{session:{id}},signal:new AbortController().signal});
  const input={claim:"80/80 public validation/test records are identical.",verdict:"supported",
    source_ref:{artifact_version_id:asset.id},evidence:[{relation:"supports",detail:"Matched all 80 records.",source_ref:{artifact_version_id:asset.id}}]};
  await dispatch("grandchild",input);
  await dispatch("root",{claim:"Historical Evo2 training leaked.",verdict:"inconclusive",evidence:[{detail:"No historical input manifest.",source_ref:{locator:"Historical training records unavailable"}}]});
  await expect(dispatch("child",{...input,session_id:"unrelated"})).rejects.toThrow("session_id");
  await expect(dispatch("child",{...input,source_ref:{session_id:"unrelated",message_seq:3}})).rejects.toThrow("outside");
  await expect(dispatch("child",{...input,source_ref:{artifact_version_id:crypto.randomUUID()}})).rejects.toThrow("does not exist");
  expect(store.assessments("root")).toHaveLength(2);
  expect(store.assessmentsByAgent("root","grandchild")).toMatchObject([{session_id:"root",agent_session_id:"grandchild",
    claim:input.claim,source_ref:{session_id:"root",artifact_version_id:asset.id}}]);
  expect(store.assessments("child")).toEqual([]);
  const api=await researchResponse(store,new URL("http://localhost/?view=assessments"),"root");
  const rows=await api.json();
  expect(rows[0].created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u);
  const exported=await researchResponse(store,new URL("http://localhost/?view=assessments&format=micropublications"),"root");
  expect(exported.headers.get("content-type")).toBe("application/ld+json");
  const graph=(await exported.json())["@graph"];
  expect(graph.find((node:Record<string,string>)=>node["@id"]==="urn:uuid:"+rows[0].id)["prov:generatedAtTime"]).toBe(rows[0].created_at);
  expect(graph).toEqual(expect.arrayContaining([expect.objectContaining({"@type":"mp:Micropublication","dsh:verdict":"inconclusive"}),
    expect.objectContaining({"@type":"mp:Representation","mp:supports":expect.any(Object)})]));
  using db=new DatabaseSync(join(home,"science.db"),{readOnly:true});
  expect(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(row=>row.name))
    .toEqual(["artifact_versions","artifacts","assessments","execution_log"]);
  expect(db.prepare("PRAGMA table_info(assessments)").all().map(row=>row.name)).toEqual([
    "id","session_id","agent_session_id","claim","verdict","evidence","source_ref","created_at"]);
});

it("limits artifact assessment lookup to the target session and its host",async()=>{
  const store=new ResearchStore(tempDir()),version=crypto.randomUUID();
  const ref={session_id:"child",artifact_version_id:version};
  const evidence=[{detail:"Check child artifact",source_ref:ref}];
  const direct={claim:"Direct",verdict:"inconclusive" as const,source_ref:ref,evidence:[{detail:"Missing data"}]};
  store.saveAssessments("root","grandchild",[
    direct,
    {claim:"Evidence",verdict:"inconclusive",evidence},
    {...direct,claim:"Other session",source_ref:{session_id:"root",artifact_version_id:version}},
  ]);
  store.saveAssessments("child",null,[{...direct,claim:"Local",source_ref:{artifact_version_id:version}}]);
  store.saveAssessments("unrelated","outsider",[{...direct,claim:"Unrelated",evidence}]);
  const url=new URL(`http://localhost/?view=assessments&version=${version}`);
  const response=await researchResponse(store,url,"child",undefined,async()=>"root");
  const rows=await response.json();
  expect(rows.map((row:{claim:string})=>row.claim).sort()).toEqual(["Direct","Evidence","Local"]);
  expect(rows[0].created_at).toBeTypeOf("string");
  expect(store.assessArtifact("child",version,"root",true).map(row=>row.claim).sort()).toEqual(["Direct","Evidence"]);
});

it("stores settings in the native storage sidecar with no Science persistence record",async()=>{
  const records=new Map<string,unknown>();
  const settings=await openAssessmentSettings({async open(spec) {
    expect(spec.tables.sessions.valueSchema.parse({backend:"spawn",every:2})).toEqual({backend:"spawn"});
    return {table:()=>({get:id=>records.get(id),entries:()=>records.entries(),put:async(id,value)=>{records.set(id,value);}}),close(){}};
  }});
  expect(settings.load("root")).toEqual(defaultReviewer);
  records.set("root",{backend:"spawn",every:2});
  expect(settings.load("root")).toEqual({backend:"spawn"});
  await settings.save("root",{backend:"codex"});
  expect(records.get("root")).toEqual({backend:"codex"});
  expect(settings.load("another")).toEqual(defaultReviewer);
  await settings.close();
});
