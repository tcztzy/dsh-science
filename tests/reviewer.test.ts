import { tempDir } from "./temp-dir";
import { expect, it, onTestFinished } from "vitest";
import { defaultReviewer } from "../src/reviewer-settings";
import { ResearchStore } from "../src/research.js";
import { reviewRunner, type ReviewEvent, type ReviewSession } from "../src/reviewer.js";

const missing = /not present in the review packet/;
const different = /different version/;
it.each([
  ["grounded", "current", undefined],
  ["invented quote", "current", missing],
  ["invented evidence", "nonexistent", missing],
  ["wrong version", "prior", different],
  ["explicit citation", "prior", different],
  ["historical", "prior", undefined],
  ["comparison", "prior", undefined],
  ["tool output", "current", undefined],
  ["wrong output", "prior", different],
] as const)("records Reviewer findings only when grounded: %s", async (kind, version, error) => {
  const dir = tempDir();
  const store = new ResearchStore(dir);
  const id = "fixture";
  const table = { path: "counts.txt", title: "Counts" };
  const previous = await store.writeVersion(id, {
    ...table, bytes: Buffer.from("Observed: 20\n"), series: { id: "counts", number: 1 },
  });
  const evidence = await store.writeVersion(id, {
    ...table, bytes: Buffer.from("Observed: 18\n"), series: { id: "counts", number: 2, parent: previous.id },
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
    assistant(1, prior),
    {seq:2,type:"user/message",data:{source:{kind:"user"},content:[{type:"text",text:"Confirm the current sample count."}]}},
    {seq:3,type:"tool/result",data:{meta:{versions:implicit ? [evidence.id] : []}}},
    assistant(4, comparing ? comparison : implicit ? claim : claim + cite(evidence.id)),
    {seq:5,type:"turn/end",data:{reason:{kind:"completed"}}},
    assistant(6, "An unfinished answer."),
  ];
  const session: ReviewSession = {id, snapshotEvents:(from,end) => events.filter(e => e.seq >= from && e.seq < end)};
  const quotes: Partial<Record<typeof kind, string>> = {
    "invented quote": "Never said this.", historical: oldClaim, comparison, "explicit citation": current,
  };
  const finding = {
    verdict: "contradicted", messageSeq: kind === "historical" ? 1 : 4, quote: quotes[kind] ?? claim,
    evidence:[{relation:"challenges",detail:"Inspect the cited table.",ref:{prior:previous.id,current:evidence.id,nonexistent:"nonexistent"}[version]}],
  };
  let packet = "", disposed = false;
  const runner = await reviewRunner(() => ({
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
  }),store,{async register({init,apply}) {
    return {stateOf: () => events.reduce(apply,init())};
  }},{load:()=>defaultReviewer,save:async()=>{}},async key=>key===id?events:[]);
  onTestFinished(runner.close);
  const run = await runner.start(id);
  expect(run.status).toBe("running");
  const reopened = new ResearchStore(dir);
  await expect.poll(async () => (await runner.runs(id))[0]?.status)
    .toBe(error ? "error" : "complete");
  const [saved] = await runner.runs(id);
  expect(saved.childId).toBe("fixture-child");
  expect(packet).toContain("Observed: 18");
  expect(packet).toContain("Observed: 20");
  expect(packet).toContain(comparing ? comparison : claim);
  expect(packet).not.toContain("An unfinished answer.");
  if (error) {
    expect(saved.findings).toBeUndefined();
    expect(saved.error).toMatch(error);
    expect(reopened.assessments(id)).toHaveLength(0);
  } else {
    expect(saved.findings).toMatchObject([{verdict:finding.verdict,quote:finding.quote,detail:"Inspect the cited table."}]);
    expect(reopened.assessments(id)).toMatchObject([{claim:finding.quote,verdict:finding.verdict,agent_session_id:"fixture-child",session_id:id, evidence:[{relation:"challenges",source_ref:{artifact_version_id:finding.evidence[0].ref}}]}]);
  }
  expect(disposed).toBe(false);
});
