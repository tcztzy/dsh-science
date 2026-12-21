import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { expect, it } from "vitest";
import { z } from "zod";
import { ResearchStore, researchResponse, workspaceFile } from "../src/research";
import { imageQuoteText } from "../client/image-quote";

it("versions actual bytes, keeps old versions, and discloses declared rather than traced inputs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-test-"));
  try {
    const root = join(dir, "workspace");
    await mkdir(root);
    const store = new ResearchStore(join(dir, "state"));
    await writeFile(join(root, "table.csv"), "x\n1\n");
    await writeFile(join(root, "analysis.py"), "print(1)\n");
    await writeFile(join(root, "data.csv"), "y\n2\n");
    expect((await store.index("s1")).versions).toEqual([]);
    const first = await store.fileVersion("s1", root, { path: "table.csv", inputs: ["data.csv"], source: "analysis.py" });
    await writeFile(join(root, "table.csv"), "x\n3\n");
    const second = await store.fileVersion("s1", root, { path: "table.csv" });
    expect(first.id).toMatch(z.regexes.uuid4);
    expect(first.series.id).toMatch(z.regexes.uuid4);
    expect(first.series.id).not.toBe(first.id);
    expect(first.id).not.toBe(second.id);
    expect(first.series).toMatchObject({ number: 1 });
    expect(second.series).toEqual({ id: first.series!.id, number: 2, parent: first.id });
    const forked = await store.fileVersion("s1", root, { path: "data.csv", version_of: first.id });
    expect(forked.series).toEqual({ id: first.series!.id, number: 3, parent: first.id });
    const reopened = new ResearchStore(join(dir, "state"));
    expect((await reopened.bytes("s1", first.id)).data.toString()).toBe("x\n1\n");
    expect((await reopened.get("s1", forked.id)).series).toEqual(forked.series);
    await expect(store.fileVersion("s1", root, { path: "data.csv", version_of: "missing" })).rejects.toThrow("not found");

    expect(first.asset.sha256).not.toBe(second.asset.sha256);
    expect((await store.bytes("s1", first.id)).data.toString()).toBe("x\n1\n");
    expect((await store.bytes("s1", second.id)).data.toString()).toBe("x\n3\n");
    expect((await store.index("s1")).versions).toHaveLength(3);
    const results = await Promise.all([
      store.fileVersion("s1", root, { path: "data.csv", version_of: first.series!.id }),
      store.fileVersion("s1", root, { path: "data.csv", version_of: first.series!.id }),
    ]);
    expect(results.map(v => v.series.number)).toEqual([4, 5]);
    expect(results[1]!.series.parent).toBe(results[0]!.id);
    const archived = unzipSync(await reopened.downloadArtifacts("s1", [results[1]!.id]));
    expect(Object.keys(archived)).toEqual(["data.csv"]);
    expect(Buffer.from(archived["data.csv"]!).toString()).toBe("y\n2\n");
    await expect(store.downloadArtifacts("s1", [first.id])).rejects.toThrow("no longer the latest");

    await expect(store.get("s1", "../" + first.id)).rejects.toThrow("Invalid artifact version");
    await expect(store.get("s2", first.id)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await store.review("s1", first.id)).map(f => f.message).join(" ")).toContain("not traced during execution");
    await writeFile(join(dir, "state", "s1", "versions", first.id, "artifact"), "x\n7\n");
    await expect(store.bytes("s1", first.id)).rejects.toThrow("checksum mismatch");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("does not read paths outside the workspace or oversized and non-regular inputs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-test-"));
  try {
    const root = join(dir, "workspace");
    await mkdir(root);
    await writeFile(join(dir, "outside"), "secret");
    await symlink(join(dir, "outside"), join(root, "link"));
    await writeFile(join(root, "inside"), "1234567");
    for (const target of ["../outside", join(dir, "outside"), "link", "."]) {
      await expect(workspaceFile(root, target)).rejects.toThrow();
    }
    await expect(workspaceFile(root, "inside", 5)).rejects.toThrow();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("uses the producing tool result to scope native messages and independent findings to one figure version", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-context-"));
  try {
    const store = new ResearchStore(dir);
    const original = await store.writeVersion("s1", { path:"fit.png", title:"Fit", bytes:Buffer.from("first") });
    const cell = await store.start("s1", { code:"plot(5)", group:"test", language:"python", label:"Fit", cwd:".", environment:[] });
    cell.state = "success";
    cell.output = "n=6";
    const figure = await store.reviseKernelArtifact("s1", original.id, {
      path:"fit.png", title:"Fit", bytes:Buffer.from("second"), cell, code:cell.code, history:[cell],
      runtime:{name:"project",version:"3.14.7",packages:[["matplotlib","3.11.2"]]},
    });
    const quote = imageQuoteText(undefined, {x:.5,y:.9}, "Larger labels", "fit.png", original.id)
      .split("\n").map(line => "> " + line).join("\n");
    const block = (text:string) => ({type:"text",text});
    const user = (text:string) => ({type:"user/message",data:{source:{kind:"user"},content:[block(text)]}});
    const events = [
      {type:"turn/start",data:{turn:1}}, user(quote),
      {type:"assistant/message",data:{turn:1,message:{content:[{type:"reasoning",text:"private"}]}}},
      {type:"tool/result",data:{turn:1,meta:{versions:[figure.id],cell:cell.id},message:{content:[block("internal")]}}},
      {type:"assistant/message",data:{turn:1,message:{content:[block("Updated the labels.")]}}},
      {type:"turn/end",data:{turn:1}}, {type:"turn/start",data:{turn:2}},
      user("LATER CELL {{artifact:" + figure.id + "}}"),
      {type:"tool/result",data:{turn:2,meta:{versions:[figure.id],cell:"another"},message:{content:[]}}},
      {type:"turn/end",data:{turn:2}},
    ].map((event,seq) => ({...event,seq}));
    const messages = async (id:string) => (await researchResponse(store,
      new URL("http://localhost/?view=messages&version=" + id), "s1", async () => events)).json();
    expect(await messages(figure.id)).toEqual({ messages:[
      {index:1,role:"user",text:quote}, {index:4,role:"assistant",text:"Updated the labels."},
    ], pending:false });
    expect((await messages(original.id)).messages).toEqual([]);

    const step = (callId:string, name:string, args:object) => [
      {type:"tool/call",data:{turn:1,callId,name,arguments:JSON.stringify(args)}},
      {type:"tool/result",data:{turn:1,message:{toolCallId:callId,content:[block("private envelope")]}}},
    ];
    const edit = (id:string, file_path:string, newText = "plot(5)") => {
      const [call,result] = step(id,"edit",{file_path,old_string:"plot(3)",new_string:"plot(5)"});
      return [call,{...result,data:{...result.data,meta:{diffs:[{oldText:"plot(3)",newText}]}}}];
    };
    const run = step("draw","python",{code:cell.code});
    const turn = [
      ...events.slice(0,3),
      ...edit("other","unrelated.py","other(plot(5))"),
      ...edit("change","scripts/fit.py"),
      run[0], {...run[1],data:{...run[1].data,meta:{cell:cell.id,versions:[figure.id]}}},
      ...edit("later","later.py"),
      ...events.slice(4),
    ].map((event,seq) => ({...event,seq}));
    const activity = await (await researchResponse(store,
      new URL("http://localhost/?view=messages&version=" + figure.id), "s1", async () => turn)).json();
    expect(activity.messages).toEqual([
      {index:1,role:"user",text:quote},
      {index:6,role:"tool",title:"Edited fit.py",language:"diff",code:"-plot(3)\n+plot(5)"},
      {index:8,role:"tool",title:"Fit",language:"python",code:"plot(5)",output:"n=6",artifacts:1,
        file:"fit.png",environment:"project"},
      {index:11,role:"assistant",text:"Updated the labels."},
    ]);

    const finding = {verdict:"pass" as const,messageSeq:4,quote:"Updated the labels.",detail:"Checked",evidence:figure.id};
    await store.saveReviewerRun("s1", {id:"review_"+"a".repeat(32),time:"2026-12-16",lastSeq:5,
      status:"complete",backend:"fixture",fingerprint:"fixture",findings:[finding,
        {...finding,detail:"Other version",evidence:original.id}, {...finding,detail:"General",evidence:undefined}]});
    const detail = await (await researchResponse(store, new URL("http://localhost/?version=" + figure.id), "s1")).json();
    expect(detail.findings).toEqual([finding]);
    const legacy = await store.get("s1", original.id);
    expect(legacy.runtime).toBeUndefined();
    expect(legacy.history).toEqual([]);
    expect(legacy.environment).toEqual([]);
  } finally { await rm(dir, {recursive:true,force:true}); }
});

it("exports a standard notebook without mixing kernel generations and serves hostile markup only as a download", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-test-"));
  try {
    const store = new ResearchStore(dir);
    const add = async (code: string, group: string) => {
      const cell = await store.start("s1", { code, group, language: "python", label: "run", cwd: ".", environment: [] });
      expect((await store.cells("s1")).cells.find(c => c.id === cell.id)?.state).toBe("running");
      cell.state = "success";
      await store.finish("s1", cell);
      return cell;
    };
    const cell = await add("x = 1", "g_" + "1".repeat(32));
    await add("x = 2", "g_" + "2".repeat(32));
    const v = await store.writeVersion("s1", { title: "Test", path: "test.html", bytes: Buffer.from("<script>alert(1)</script>"),
      cell, code: cell.code, history: [cell] });
    const notebook = await store.notebook("s1", "python", v.id);
    expect(notebook.cells.map(c => c.source)).toEqual(["x = 1"]);
    expect((await store.notebook("s1", "python", undefined, cell.group)).cells.map(c => c.source)).toEqual(["x = 1"]);
    const file = new URL(`https://example.test/api?version=${v.id}&view=file`);
    const download = await researchResponse(store, file, "s1");
    expect(download.headers.get("content-type")).toBe("application/octet-stream");
    expect(download.headers.get("content-disposition")).toMatch(/^attachment/u);
    file.searchParams.set("view", "image");
    expect((await researchResponse(store, file, "s1")).status).toBe(415);
    // DSH derives download suffixes from the MIME type, even with a suggested name.
    for (const [view, type] of [
      ["script", "text/x-python"], ["notebook", "application/x-ipynb+json"], ["metadata", "application/json"],
    ] as const) {
      file.searchParams.set("view", view);
      const headers = (await researchResponse(store, file, "s1")).headers;
      expect(headers.get("content-type")).toBe(type);
      expect(headers.get("content-disposition")).not.toContain(v.id);
    }
    const audit = JSON.parse(await readFile(join(dir, "s1", "versions", v.id, "metadata.json"), "utf8"));
    expect(audit.history).toHaveLength(1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("downloads session notebooks with recorded text, excluding active cells and separating kernel runs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-notebooks-"));
  try {
    const store = new ResearchStore(dir);
    const url = new URL("https://example.test/api?view=notebooks");
    await expect(researchResponse(store, url, "s1")).rejects.toThrow("No execution records");
    for (const [i, language, state] of [[1, "python", "success"], [2, "r", "error"], [3, "python", "running"]] as const) {
      const cell = await store.start("s1", { code: `print(${i})`, group: "g_" + String(i).repeat(32), language,
        label: "run", cwd: ".", environment: [] });
      expect(cell.id).toMatch(z.regexes.uuid4);
      if (state !== "running") await store.finish("s1", { ...cell, state, output: "Recorded " + i, error: state === "error" ? "Failure" : undefined });
    }
    const res = await researchResponse(store, url, "s1");
    expect(res.headers.get("content-disposition")).toContain('filename="notebooks.zip"');
    const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const notebooks = Object.values(zip).map(bytes => JSON.parse(Buffer.from(bytes).toString()));
    expect(notebooks.map((n): string => n.cells[0].source).sort()).toEqual(["print(1)", "print(2)"]);
    const errorCell = notebooks.find(n => n.metadata.kernelspec.name === "ir").cells[0];
    expect(errorCell.outputs.map((o: { data: Record<string, string> }) => o.data["text/plain"])).toEqual(["Recorded 2", "Failure"]);
    expect((await store.notebookArchive("s1")).length).toBeGreaterThan(0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("preserves the exact Claude v1 UUID and its pin after importing a same-name v2", async () => {
  const { createHash } = await import("node:crypto");
  const { execFileSync } = await import("node:child_process");
  const dir = await mkdtemp(join(tmpdir(), "research-import-"));
  try {
    const root = join(dir, "workspace"), state = join(dir, "state");
    await mkdir(root);
    const store = new ResearchStore(state);
    const v1 = "11111111-1111-4111-8111-111111111111", v2 = "22222222-2222-4222-8222-222222222222";
    const series = "33333333-3333-4333-8333-333333333333";
    const session = "44444444-4444-4444-8444-444444444444";
    const hash = (x: string) => createHash("sha256").update(x).digest("hex");
    await writeFile(join(root,"v1.csv"),"total\n18\n");
    await writeFile(join(root,"v2.csv"),"total\n20\n");
    const version = (versionId: string, versionNumber: number, text: string) => ({ versionId, versionNumber, seriesId: series,
      name: "figure.csv", file: `v${versionNumber}.csv`, bytes: Buffer.byteLength(text), sha256: hash(text) });
    const bundle = { format: "claude-science-local-v1", session,
      versions: [version(v1,1,"total\n18\n"),version(v2,2,"total\n20\n")],
      messages: [{ role: "user", index: 5, text: `Open artifacts:\n\nfigure.csv (version_id: ${v1}) — image/png\nAnnotations:\n  ① at (60.0%, 38.0%) — "Check the old denominator"` }],
    };
    await writeFile(join(root,"claude-science.json"),JSON.stringify(bundle));
    const result = await store.importClaude("s1",root,"claude-science.json");
    expect(result.ids).toEqual([v1, v2]);
    expect((await store.importClaude("s1",root,"claude-science.json")).ids).toEqual(result.ids);
    expect((await store.index("s1")).versions).toHaveLength(2);
    expect((await store.bytes("s1",v1)).data.toString()).toBe("total\n18\n");
    expect((await store.bytes("s1",v2)).data.toString()).toBe("total\n20\n");
    expect((await store.get("s1",v1)).messages?.[0].text).toContain("Check the old denominator");
    expect((await store.get("s1",v2)).messages).toEqual([]);
    const next = await store.fileVersion("s1", root, { path: "v2.csv", version_of: v1 });
    expect(next.series).toEqual({ id: series, number: 3, parent: v1 });
    expect((await store.imported("s1"))[0].messages).toHaveLength(1);
    await expect(store.get("s2",v1)).rejects.toMatchObject({code:"ENOENT"});
    bundle.versions[1].sha256 = "f".repeat(64);
    await writeFile(join(root,"claude-science.json"),JSON.stringify(bundle));
    await expect(store.importClaude("s2",root,"claude-science.json")).rejects.toThrow("checksum mismatch");
    expect((await store.index("s2")).versions).toEqual([]);
    await writeFile(join(dir,"capsule.tar.gz"), await store.capsule("s1",v1));
    expect(execFileSync("tar", ["-tzf", join(dir,"capsule.tar.gz")],{encoding:"utf8"})).toContain("artifact/figure.csv");
    expect(execFileSync("tar", ["-xOzf",join(dir,"capsule.tar.gz"),"artifact/figure.csv"],{encoding:"utf8"})).toBe("total\n18\n");
  } finally { await rm(dir,{recursive:true,force:true}); }
});

it("renames a series without changing old version references or archived bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "artifact-rename-"));
  try {
    const home = join(dir, "archive");
    const store = new ResearchStore(home);
    const file = join(dir, "counts.csv");
    await writeFile(file, "group,n\na,9\n");
    const first = await store.fileVersion("s1", dir, { path: "counts.csv" });
    const metadata = join(home, "s1", "versions", first.id, "metadata.json");
    const original = await readFile(metadata);
    await writeFile(file, "group,n\na,10\n");
    const second = await store.fileVersion("s1", dir, { path: "counts.csv" });
    await expect(store.renameArtifact("s1", first.id, "../elsewhere.csv")).rejects.toThrow("valid artifact name");
    await expect(store.renameArtifact("s2", first.id, "other.csv")).rejects.toMatchObject({ code: "ENOENT" });
    await store.renameArtifact("s1", second.id, "计数结果 v2.csv");
    const reopened = new ResearchStore(home);
    expect((await reopened.versions("s1")).map(v => v.title)).toEqual(["计数结果 v2.csv", "计数结果 v2.csv"]);
    expect(await readFile(metadata)).toEqual(original);
    const old = await researchResponse(reopened, new URL("http://local/?view=file&version=" + first.id), "s1");
    expect(old.headers.get("content-disposition")).toContain(encodeURIComponent("计数结果 v2.csv"));
    expect(await old.text()).toBe("group,n\na,9\n");
    expect((await reopened.get("s1", first.id)).asset).toEqual(first.asset);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("stores artifact visibility by series without deleting old versions or forbidding an explicit export", async () => {
  const dir = await mkdtemp(join(tmpdir(), "artifact-flags-"));
  try {
    const home = join(dir, "archive");
    const store = new ResearchStore(home);
    const file = join(dir, "counts.csv");
    await writeFile(file, "n\n9\n");
    const first = await store.fileVersion("s1", dir, { path: "counts.csv" });
    await writeFile(file, "n\n10\n");
    const second = await store.fileVersion("s1", dir, { path: "counts.csv" });
    await store.setArtifactFlag("s1", first.id, "starred", true);
    expect((await store.versions("s1")).every(v => v.starred && !v.hidden)).toBe(true);
    await store.setArtifactFlag("s1", second.id, "hidden", true);
    const reopened = new ResearchStore(home);
    expect((await reopened.versions("s1")).every(v => v.hidden && !v.starred)).toBe(true);
    expect((await reopened.bytes("s1", first.id)).data.toString()).toBe("n\n9\n");
    expect(Buffer.from(unzipSync(await reopened.downloadArtifacts("s1",[second.id]))["counts.csv"]!).toString()).toBe("n\n10\n");
    await reopened.setArtifactFlag("s1", second.id, "hidden", false);
    expect((await reopened.get("s1", first.id)).hidden).toBeUndefined();
    expect((await reopened.get("s1", first.id)).starred).toBeUndefined();
    await expect(reopened.setArtifactFlag("s2", first.id, "hidden", true)).rejects.toMatchObject({ code: "ENOENT" });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("scopes automatic versions to the session, workspace and normalized relative path", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-paths-"));
  try {
    const store = new ResearchStore(join(dir, "state"));
    const a = join(dir, "a"), b = join(dir, "b");
    for (const root of [a, b]) {
      await mkdir(root);
      await writeFile(join(root, "plot.csv"), "x\n1\n");
    }
    const first = await store.fileVersion("s1", dir, { path: "a/plot.csv" });
    const other = await store.fileVersion("s1", dir, { path: "b/plot.csv" });
    expect(other.series.id).not.toBe(first.series.id);
    expect(other.series.number).toBe(1);
    const next = await store.fileVersion("s1", dir, { path: "./a/plot.csv" });
    expect(next.series).toMatchObject({ id: first.series.id, number: 2, parent: first.id });
    const local = await store.fileVersion("s1", a, { path: "plot.csv" });
    expect((await store.fileVersion("s1", b, { path: "plot.csv" })).series.id).not.toBe(local.series.id);
    expect((await store.fileVersion("s2", a, { path: "plot.csv" })).series.id).not.toBe(local.series.id);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("restores archived bytes as a new version without execution evidence and serializes file saves", async () => {
  const dir = await mkdtemp(join(tmpdir(), "research-restore-"));
  try {
    const store = new ResearchStore(join(dir, "state"));
    await writeFile(join(dir, "table.csv"), "x\n9\n");
    const original = await store.writeVersion("s1", {
      title: "Original", path: "table.csv", bytes: Buffer.from("x\n1\n"), code: "print(1)",
      history: [{ id: "old-cell", group: "test", label: "test", cwd: ".", time: "2026-01-01", language: "python", code: "print(1)", state: "success", versions: [], environment: [] }],
    });
    const before = await store.get("s1", original.id);
    const [restored, saved] = await Promise.all([
      store.restoreVersion("s1", original.id),
      store.fileVersion("s1", dir, { path: "table.csv", version_of: original.id }),
    ]);
    expect(restored.id).not.toBe(original.id);
    expect(restored.series).toEqual({ id: original.id, number: 2, parent: original.id });
    expect(saved.series.number).toBe(3);
    expect((await store.bytes("s1", restored.id)).data.toString()).toBe("x\n1\n");
    expect(await store.get("s1", original.id)).toEqual(before);
    const record = await store.get("s1", restored.id);
    expect(record.history).toEqual([]);
    expect(record.code).toBeUndefined();
    expect(record.cell).toBeUndefined();
    expect(record.origin).toBeUndefined();
  } finally { await rm(dir, { recursive: true, force: true }); }
});
