import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ResearchStore } from "../src/research.js";
import { reviewRunner, type ReviewSession } from "../src/reviewer.js";

it.each(["grounded", "invented quote", "invented evidence"])("records Reviewer findings only when grounded: %s", async kind => {
  const dir = await mkdtemp(join(tmpdir(), "reviewer-test-"));
  const store = new ResearchStore(dir);
  const id = "fixture";
  const evidence = await store.writeVersion(id, { path:"counts.txt", title:"Counts", bytes:Buffer.from("Observed: 18\n") });
  const claim = "There were 20 samples.";
  const session: ReviewSession = {id,snapshotEvents:() => [
    {seq:1,type:"user/message",data:{source:{kind:"user"},content:[{type:"text",text:"Count the samples."}]}},
    {seq:2,type:"assistant/message",data:{message:{content:[{type:"text",text:claim + " {{artifact:" + evidence.id + "}}"}]}}},
    {seq:3,type:"turn/end",data:{reason:{kind:"completed"}}},
    {seq:4,type:"assistant/message",data:{message:{content:[{type:"text",text:"An unfinished answer."}]}}},
  ]};
  const finding = {verdict:"fail",messageSeq:2,quote:kind === "invented quote" ? "Never said this." : claim,
    detail:"The attached count is 18.",evidence:kind === "invented evidence" ? "nonexistent" : evidence.id};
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
      .toBe(kind === "grounded" ? "complete" : "error");
    const [saved] = await reopened.loadReviewerRuns(id);
    expect(saved.childId).toBe("fixture-child");
    expect(packet).toContain("Observed: 18");
    expect(packet).toContain(claim);
    expect(packet).not.toContain("An unfinished answer.");
    if (kind === "grounded") expect(saved.findings).toEqual([finding]);
    else {
      expect(saved.findings).toBeUndefined();
      expect(saved.error).toMatch(/not present in the review packet/);
    }
    expect(disposed).toBe(false);
  } finally {
    runner.close();
    await rm(dir,{recursive:true,force:true});
  }
});
