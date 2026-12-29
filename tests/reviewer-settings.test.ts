import { expect,it } from "vitest";
import { defaultReviewer,openAssessmentSettings,reviewerBackends,reviewerSettings,type ReviewBinding } from "../src/reviewer-settings";

it("offers native Review Sessions and explains why registered adapters cannot run", () => {
  const entries = reviewerBackends({getProvider:id=>id==="fork"||id==="codex"?{}:undefined},{create(){}});
  expect(entries.map(({id,status,modelOverride})=>[id,status,modelOverride])).toEqual([
    ["spawn","ready",true],["fork","incompatible",undefined],["codex","incompatible",undefined],
    ["claude-code","disabled",undefined],["acp","disabled",undefined],
  ]);
  expect(entries.find(row=>row.id==="fork")?.detail).toContain("scoped access");
  expect(entries.find(row=>row.id==="claude-code")?.detail).toContain("not registered");
  expect(reviewerBackends().every(row=>row.status==="disabled")).toBe(true);
  expect(reviewerBackends(undefined,{create(){}})[0].status).toBe("ready");
});

it("reads legacy cadence settings but retains only the manual backend and model", () => {
  const model={provider:"example",model:"actual"};
  expect(defaultReviewer).toEqual({backend:"spawn"});
  expect(reviewerSettings.parse({backend:"spawn",every:1,model})).toEqual({backend:"spawn",model});
  expect(reviewerSettings.parse({backend:"codex",every:-1})).toEqual({backend:"codex"});
  expect(reviewerSettings.safeParse({backend:"!"}).success).toBe(false);
});

it("keeps settings and review bindings separate across reopen and lists by owner",async()=>{
  const tables=new Map<string,Map<string,unknown>>([["sessions",new Map([["root",{backend:"codex"}]])]]);
  const storage={async open(){return {
    table(name:string) {
      if(!tables.has(name)) tables.set(name,new Map());
      const records=tables.get(name)!;
      return {get:(id:string)=>records.get(id),entries:()=>records.entries(),
        put:async(id:string,value:unknown)=>{records.set(id,value);}};
    },close(){},
  };}};
  const first=await openAssessmentSettings(storage);
  const binding:ReviewBinding={owner:"root",target:{kind:"artifact",versions:["00000000-0000-4000-8000-000000000001"]},cwd:"/tmp/review"};
  await first.bind("review",binding);
  await first.bind("other",{owner:"another",target:{kind:"session"},cwd:"/tmp/other"});
  await first.close();
  const second=await openAssessmentSettings(storage);
  expect(second.load("root")).toEqual({backend:"codex"});
  expect(second.getReview("missing")).toBeUndefined();
  expect(second.getReview("review")).toEqual(binding);
  expect(second.reviews("root")).toEqual([["review",binding]]);
  expect(second.reviews("missing")).toEqual([]);
  await second.bind("project",{owner:"root",target:{kind:"project",workspaceId:"workspace"},cwd:"/tmp/project"});
  expect(second.reviews("root").map(([id])=>id)).toEqual(["review","project"]);
  await second.close();
});
