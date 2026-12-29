import { expect, it, vi } from "vitest";
import { chooseReviewTarget } from "../src/review-target";
import type { Version } from "../src/research";
const agent={id:"session"};
const first="00000000-0000-4000-8000-000000000001";
const second="00000000-0000-4000-8000-000000000002";
const version=(id:string,number:number):Version=>({id,title:"result",asset:{path:"result.csv",sha256:"hash",bytes:1},series:{id:"series",number},inputs:[],environment:[],time:"2026-12-29"});
const workspaces={resolveBySession:()=>({id:"project",title:"Experiment"})};
it("asks for scope then exact revisions and snapshots All",async()=>{
  const ask=vi.fn().mockResolvedValueOnce({answers:[{id:"review-target",selected:["Artifact"]}]}).mockResolvedValueOnce({answers:[{id:"review-target",selected:["All"]}]});
  expect(await chooseReviewTarget(agent,"",{versions:async()=>[version(first,1),version(second,2)]},workspaces,{ask})).toEqual({kind:"artifact",versions:[first,second]});
  expect(ask.mock.calls[1][0].questions[0].options.map((item:{label:string})=>item.label)).toEqual(["All",`result.csv · v1 · ${first}`,`result.csv · v2 · ${second}`]);
});
it("omits unavailable object kinds and respects cancellation",async()=>{
  const ask=vi.fn().mockRejectedValue({code:"ASK_CANCELLED"});
  expect(await chooseReviewTarget(agent,"",{versions:async()=>[]},{resolveBySession:()=>undefined},{ask})).toBeUndefined();
  expect(ask.mock.calls[0][0].questions[0].options).toEqual([{label:"Session",description:"This session"}]);
});
it("resolves exact versions without substituting the latest or asking",async()=>{
  const ask=vi.fn();const store={versions:async()=>[version(first,1),version(second,2)]};
  expect(await chooseReviewTarget(agent,`review artifact ${first}`,store,workspaces,{ask})).toEqual({kind:"artifact",versions:[first]});
  await expect(chooseReviewTarget(agent,"review artifact 00000000-0000-4000-8000-000000000099",store,workspaces,{ask})).rejects.toThrow("unavailable");
  expect(await chooseReviewTarget(agent,"Review result.csv v1",store,workspaces,{ask})).toEqual({kind:"artifact",versions:[first]});
  await expect(chooseReviewTarget(agent,"检查 result.csv 第1版",{versions:async()=>[version(second,2)]},workspaces,{ask})).rejects.toThrow("unavailable");
  expect(ask).not.toHaveBeenCalled();
});
it("keeps ordinary custom review in this session and identifies Project",async()=>{
  const ask=vi.fn();const store={versions:async()=>[]};
  expect(await chooseReviewTarget(agent,"Check statistical assumptions",store,workspaces,{ask})).toEqual({kind:"session"});
  expect(await chooseReviewTarget(agent,"检查当前项目",store,workspaces,{ask})).toEqual({kind:"project",workspaceId:"project"});
  expect(ask).not.toHaveBeenCalled();
});
it("does not suppress failures from the native question service",async()=>{
  await expect(chooseReviewTarget(agent,"",{versions:async()=>[]},workspaces,{ask:async()=>{throw new Error("disconnected");}})).rejects.toThrow("disconnected");
});
