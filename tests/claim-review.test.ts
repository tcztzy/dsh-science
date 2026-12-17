import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { claimSchema, reviewClaim } from "../src/claim-review";
import { ResearchStore, researchResponse } from "../src/research";
import { parseDelimited } from "../src/delimited";

const label = "Denominator";
const evidence = "11111111-1111-4111-8111-111111111111";
const report = "22222222-2222-4222-8222-222222222222";
const sha256 = "a".repeat(64);

it("finds a wrong printed denominator even when the exact evidence bytes are valid", async () => {
  const root = await mkdtemp(join(tmpdir(),"science-claim-"));
  const store = new ResearchStore(root);
  try {
    const write = (path: string,text: string) => store.writeVersion("s1",{ path,title:path,bytes:Buffer.from(text) });
    const table = await write("numbers.json",'{"total":18,"success":9}');
    const draft = await write("draft.md", "Among 20 evaluated cases, 9 succeeded. Reported success was 50%.");
    const corrected = await write("draft.md", "Among 18 evaluated cases, 9 succeeded. Reported success was 50%.");
    const claims = [{ label, evidence_version:table.id, before:"Among ", after:" evaluated cases",
      measure:{ type:"json_value",pointer:"/total" }},
    { label:"Success rate",evidence_version:table.id,before:"Reported success was ",after:"%.",
      measure:{ type:"json_percent",numerator:"/success",denominator:"/total" }}];
    expect(await store.queueClaimReview("s1", draft.id, claims)).toMatch(z.regexes.uuid4);
    await store.queueClaimReview("s1", corrected.id, claims);
    await vi.waitFor(async () => {
      const [bad] = await store.claimReviews("s1",draft.id);
      const [good] = await store.claimReviews("s1",corrected.id);
      expect(bad.results?.map(r => [r.status,r.reported,r.observed])).toEqual([["mismatch",20,18],["matched",50,50]]);
      expect(bad.results?.[0].evidenceHash).toBe(table.asset.sha256);
      expect(good.results?.map(r => r.status)).toEqual(["matched","matched"]);
    });
    expect((await store.capsule("s1",draft.id)).length).toBeGreaterThan(0);
    const evidenceText = await researchResponse(store,new URL("https://dsh.test/?view=text&version="+table.id),"s1");
    expect(evidenceText.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await evidenceText.text()).toBe('{"total":18,"success":9}');
  } finally { await rm(root,{recursive:true,force:true}); }
});

it("reads quoted CSV records exactly and rejects incomplete or ambiguous evidence", async () => {
  const csv = 'id,status,note\r\n1,keep,"multi\nline"\r\n2,drop,"escaped ""quote"""\r\n3,keep,"comma, here"\r\n';
  expect(parseDelimited(csv,",",8,true)[1][2]).toBe("multi\nline");
  expect(() => parseDelimited(csv,",",2,true)).toThrow("row limit");
  const request = claimSchema.parse({ label,evidence_version:evidence,before:"N = ",after:" retained",
    measure:{type:"table_rows",where:{status:"keep"}} });
  const read = (text: string, data = csv) => reviewClaim(report,request,async id => id === report
    ? {text,path:"paper.md",sha256} : {text:data,path:"results.csv",sha256});
  expect(await read("N = 2 retained")).toMatchObject({status:"matched",observed:2,reported:2});
  expect(await read("N = 2 retained; N = 2 retained")).toMatchObject({status:"unverified",detail:expect.stringContaining("exactly one")});
  expect(await read("N = 2 retained",csv+'4,keep,"open')).toMatchObject({status:"unverified",detail:expect.stringContaining("Unclosed")});
});

it("distinguishes matching metrics from the threshold recorded by the producing cell", async () => {
  const root = await mkdtemp(join(tmpdir(),"science-lineage-"));
  const store = new ResearchStore(root);
  try {
    const session = "s1";
    const write = (path: string, text: string) => store.writeVersion(session,{path,title:path,bytes:Buffer.from(text)});
    const samples = [[1,.95],[1,.80],[1,.10],[0,.75],[0,.20],[0,.05]];
    const metrics = (threshold: number) => {
      const tp = samples.filter(([y,p]) => y === 1 && p >= threshold).length;
      const fp = samples.filter(([y,p]) => y === 0 && p >= threshold).length;
      const fn = samples.filter(([y,p]) => y === 1 && p < threshold).length;
      return {tp,fp,fn,tn:samples.length-tp-fp-fn,f1:2*tp/(2*tp+fp+fn)};
    };
    expect(metrics(.327)).toEqual(metrics(.5));
    const values = await write("metrics.json",JSON.stringify(metrics(.327)));
    const draft = await write("paper.md","F1 was 0.667 at threshold .500.");
    const archivedFigure = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><text>F1 = 0.667</text></svg>');
    const fromCell = async (threshold: number) => {
      const cell = await store.start(session,{group:"test",language:"python",label:"figure",code:"fixture",cwd:".",environment:[]});
      cell.state = "success";
      cell.output = "threshold=" + threshold.toFixed(3) + "\n";
      return store.writeVersion(session,{path:"figure.svg",title:"figure",bytes:archivedFigure,cell,history:[cell]});
    };
    const wrong = await fromCell(.327);
    const without = await store.writeVersion(session,{path:"figure.svg",title:"figure",bytes:archivedFigure});
    const right = await fromCell(.5);
    expect(new Set([wrong,without,right].map(v => v.asset.sha256)).size).toBe(1);
    const checks = await Promise.all([wrong,without,right].map(figure => store.queueClaimReview(session,draft.id,[
      {label:"F1",before:"F1 was ",after:" at",tolerance:.0005,evidence_version:values.id,measure:{type:"json_value",pointer:"/f1"}},
      {label:"Threshold",before:"at threshold ",after:".",evidence_version:figure.id,
        measure:{type:"cell_output",before:"threshold=",after:"\n"}},
    ])));
    await vi.waitFor(async () => {
      const all = await store.claimReviews(session,draft.id);
      const results = checks.map(id => all.find(r => r.id === id)?.results);
      expect(results.map(r => r?.map(result => result.status))).toEqual([
        ["matched","mismatch"],["matched","unverified"],["matched","matched"],
      ]);
      expect(results[0]?.[1]).toMatchObject({evidenceVersion:wrong.id,cellId:wrong.cell,reported:.5,observed:.327});
      expect(results[1]?.[1]).toMatchObject({evidenceVersion:without.id,detail:expect.stringContaining("no captured output")});
      expect(results[2]?.[1]).toMatchObject({evidenceVersion:right.id,cellId:right.cell,reported:.5,observed:.5});
      expect(results[0]?.[1]?.evidenceExcerpt).toBe("threshold=0.327\n");

    });
    const url = new URL("https://dsh.test/?view=review-packet&version=" + draft.id + "&run=" + checks[0]);
    const response = await researchResponse(store,url,session);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="' + checks[0] + '.tar.gz"');
    const packet = join(root,"review.tar.gz");
    await writeFile(packet,Buffer.from(await response.arrayBuffer()));
    const tar = (flags: string, name?: string) => execFileSync("tar", [flags, packet, ...(name ? [name] : [])]);
    expect(tar("-tzf").toString().trimEnd().split("\n")).toEqual(["report/paper.md","evidence/1/metrics.json","evidence/2/figure.svg","review.json"]);
    expect(tar("-xOzf","evidence/2/figure.svg")).toEqual(archivedFigure);
    const manifest = JSON.parse(tar("-xOzf","review.json").toString());
    expect(manifest.evidence[1]).toMatchObject({version:wrong.id,sha256:wrong.asset.sha256});
    expect(manifest.batch.results[1]).toMatchObject({evidenceExcerpt:"threshold=0.327\n",status:"mismatch"});
    await expect(store.reviewPacket("another",draft.id,checks[0])).rejects.toThrow();
    await writeFile(join(store.root(session),"versions",wrong.id,"artifact"), Buffer.from("tampered"));
    await expect(store.reviewPacket(session,draft.id,checks[0])).rejects.toThrow("checksum mismatch");
  } finally { await rm(root,{recursive:true,force:true}); }
});
