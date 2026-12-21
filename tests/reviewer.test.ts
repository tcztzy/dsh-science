import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ResearchStore } from "../src/research.js";
import { reviewRunner, type ReviewSession } from "../src/reviewer.js";

it.each(["grounded", "invented quote", "invented evidence", "wrong version", "explicit citation", "historical", "comparison", "tool output", "wrong output"])("records Reviewer findings only when grounded: %s", async kind => {
  const dir = await mkdtemp(join(tmpdir(), "reviewer-test-"));
  const store = new ResearchStore(dir);
  const id = "fixture";
  const previous = await store.writeVersion(id, { path:"counts.txt", title:"Counts",
    bytes:Buffer.from("Observed: 20\n"), series:{id:"counts",number:1} });
  const evidence = await store.writeVersion(id, { path:"counts.txt", title:"Counts",
    bytes:Buffer.from("Observed: 18\n"), series:{id:"counts",number:2,parent:previous.id} });
  const cite = (ref:string) => " {{artifact:" + ref + "}}";
  const oldClaim = "The prior table reported 20 samples.";
  const comparison = oldClaim + cite(previous.id) + " The current table reports 18." + cite(evidence.id);
  const claim = "There were 20 samples.";
  const implicit = kind === "tool output" || kind === "wrong output";
  const session: ReviewSession = {id,snapshotEvents:() => [
    {seq:1,type:"assistant/message",data:{message:{content:[{type:"text",text:oldClaim + cite(previous.id)}]}}},
    {seq:2,type:"user/message",data:{source:{kind:"user"},content:[{type:"text",text:"Confirm the current sample count."}]}},
    {seq:3,type:"tool/result",data:{meta:{versions:implicit ? [evidence.id] : []}}},
    {seq:4,type:"assistant/message",data:{message:{content:[{type:"text",text:kind === "comparison" || kind === "explicit citation" ? comparison : implicit ? claim : claim + cite(evidence.id)}]}}},
    {seq:5,type:"turn/end",data:{reason:{kind:"completed"}}},
    {seq:6,type:"assistant/message",data:{message:{content:[{type:"text",text:"An unfinished answer."}]}}},
  ]};
  const finding = {verdict:"fail",messageSeq:kind === "historical" ? 1 : 4,
    quote:kind === "invented quote" ? "Never said this." : kind === "historical" ? oldClaim :
      kind === "comparison" ? comparison : kind === "explicit citation" ? "The current table reports 18." + cite(evidence.id) : claim,
    detail:"Inspect the cited table.",evidence:kind === "invented evidence" ? "nonexistent" :
      ["wrong version","wrong output","explicit citation","historical","comparison"].includes(kind) ? previous.id : evidence.id};
  const accepted = ["grounded","historical","comparison","tool output"].includes(kind);
  let packet = "", disposed = false;
  const runner = reviewRunner(() => ({
    agents:{get: key => key === id ? {id,session} : undefined},
    subagents:{
      getProvider: key => key === "spawn" ? {start() {},capabilities:{toolFilter:true}} : undefined,
      async startActivation(value) {
        const request = value as {prompt: Array<{text:string}>; toolFilter:{allow:string[]}; delivery:string};
        expect(request.toolFilter.allow).toEqual([]);
        expect(request.delivery).toBe("caller");
        packet = request.prompt[0].text;
        return {childId:"fixture-child",result:Promise.resolve({stopReason:"completed",
          output:[{type:"text",text:JSON.stringify({findings:[finding]})}]}),async dispose() { disposed = true; }};
      },
    },
  }),store);
  try {
    const run = await runner.start(id);
    expect(run.status).toBe("running");
    const reopened = new ResearchStore(dir);
    await expect.poll(async () => (await reopened.loadReviewerRuns(id))[0]?.status)
      .toBe(accepted ? "complete" : "error");
    const [saved] = await reopened.loadReviewerRuns(id);
    expect(saved.childId).toBe("fixture-child");
    expect(packet).toContain("Observed: 18");
    expect(packet).toContain("Observed: 20");
    expect(packet).toContain(kind === "comparison" || kind === "explicit citation" ? comparison : claim);
    expect(packet).not.toContain("An unfinished answer.");
    if (accepted) expect(saved.findings).toEqual([finding]);
    else {
      expect(saved.findings).toBeUndefined();
      expect(saved.error).toMatch(["wrong version","wrong output","explicit citation"].includes(kind) ? /different version/ : /not present in the review packet/);
    }
    expect(disposed).toBe(false);
  } finally {
    runner.close();
    await rm(dir,{recursive:true,force:true});
  }
});
