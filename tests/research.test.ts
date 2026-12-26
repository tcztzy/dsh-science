import { hash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { access, mkdir, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { expect, it } from "vitest";
import { z } from "zod";
import { ResearchStore, researchResponse, workspaceFile, type Language } from "../src/research";
import { researchSchema } from "../src/research-db";
import type { ReviewEvent } from "../src/reviewer";
import { imageQuoteText } from "../client/image-quote";
import { openTar } from "./archive";
import { blockquote } from "./figure-fixtures";
import { tempDir } from "./temp-dir";

async function workspace() {
  const dir = tempDir();
  const root = join(dir, "workspace");
  await mkdir(root);
  return { dir, root, home: join(dir, "state") };
}

function startCell(store: ResearchStore, code: string, language: Language, label = "run", group = crypto.randomUUID()) {
  return store.start("s1", { code, group, language, label, cwd: ".", environment: [] });
}

it("stores indexed, session-owned metadata in SQLite and archives only immutable bytes on disk", async () => {
  const { root, home } = await workspace();
  const store = new ResearchStore(home, session => session === "s1" ? "workspace-native-id" : undefined);
  await writeFile(join(root, "table.csv"), "x\n1\n");
  const first = await store.fileVersion("s1", root, {path:"table.csv"});
  await store.renameArtifact("s1", first.id, "Renamed");
  await store.setArtifactFlag("s1", first.id, "starred", true);
  const second = await store.fileVersion("s1", root, {path:"table.csv"});
  await store.fileVersion("s2", root, {path:"table.csv"});
  const cell = await startCell(store, "print(1)", "python");
  await store.finish("s1", {...cell, state:"success", output:"1"});
  await expect(access(join(home,"s1"))).rejects.toMatchObject({code:"ENOENT"});
  const db = new DatabaseSync(join(home,"science.db"), {readOnly:true});
  try {
    expect(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").all().map(row => row.name)).toEqual(
      ["artifact_versions","artifacts","assessments","execution_log"]);
    expect(db.prepare("SELECT session_id, workspace_id, display_name, flag FROM artifacts ORDER BY session_id").all()).toEqual([
      {session_id:"s1",workspace_id:"workspace-native-id",display_name:"Renamed",flag:"starred"},
      {session_id:"s2",workspace_id:null,display_name:null,flag:null},
    ]);
    expect(db.prepare("SELECT id,series_number,parent_id FROM artifact_versions WHERE session_id=? ORDER BY series_number").all("s1")).toEqual([
      {id:first.id,series_number:1,parent_id:null},{id:second.id,series_number:2,parent_id:first.id},
    ]);
    expect(db.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(db.prepare("PRAGMA integrity_check").get()).toEqual({integrity_check:"ok"});
  } finally { db.close(); }
  const reopened = new ResearchStore(home);
  expect(await reopened.versions("s1")).toHaveLength(2);
  expect((await reopened.summary("s1",first.id))).toMatchObject({displayName:"Renamed",starred:true});
  expect((await reopened.cells("s1")).cells).toMatchObject([{id:cell.id,state:"success",output:"1"}]);
  expect(await readdir(join(home,"artifacts"))).toEqual([first.asset.sha256]);
  expect((await readFile(join(home,"artifacts",first.asset.sha256))).toString()).toBe("x\n1\n");
  await expect(reopened.bytes("s2",first.id)).rejects.toMatchObject({code:"ENOENT"});
});

it("enforces series numbering and parent ownership in SQLite", () => {
  using db = new DatabaseSync(":memory:");
  db.exec(researchSchema);
  db.exec("INSERT INTO artifacts(session_id,id) VALUES ('s','a'),('s','b')");
  const insert = db.prepare(`INSERT INTO artifact_versions
    (session_id,id,artifact_id,series_number,parent_id,created_at,metadata,evidence)
    VALUES ('s',?,?,?,?,'2026-12-25T00:00:00.123Z','{}','{}')`);
  insert.run("v1","a",1,null);
  expect(() => insert.run("dup","a",1,null)).toThrow(/UNIQUE/);
  expect(() => insert.run("zero","a",0,null)).toThrow(/CHECK/);
  expect(() => insert.run("self","a",2,"self")).toThrow(/CHECK/);
  expect(() => insert.run("missing","a",2,"unknown")).toThrow(/FOREIGN KEY/);
  expect(() => insert.run("other","b",1,"v1")).toThrow(/FOREIGN KEY/);
});

it("versions actual bytes, keeps old versions, and discloses declared rather than traced inputs", async () => {
  const { root, home } = await workspace();
  const store = new ResearchStore(home);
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
  expect(second.series).toEqual({ id: first.series.id, number: 2, parent: first.id });
  const revise = (version_of: string) => store.fileVersion("s1", root, { path: "data.csv", version_of });
  const forked = await revise(first.id);
  expect(forked.series).toEqual({ id: first.series.id, number: 3, parent: first.id });
  const reopened = new ResearchStore(home);
  expect((await reopened.bytes("s1", first.id)).data.toString()).toBe("x\n1\n");
  expect((await reopened.get("s1", forked.id)).series).toEqual(forked.series);
  await expect(revise("missing")).rejects.toThrow("not found");

  expect(first.asset.sha256).not.toBe(second.asset.sha256);
  expect((await store.bytes("s1", first.id)).data.toString()).toBe("x\n1\n");
  expect((await store.bytes("s1", second.id)).data.toString()).toBe("x\n3\n");
  expect((await store.index("s1")).versions).toHaveLength(3);
  const results = await Promise.all([revise(first.series.id), revise(first.series.id)]);
  expect(results.map(v => v.series.number)).toEqual([4, 5]);
  expect(results[1]!.series.parent).toBe(results[0]!.id);
  const archived = unzipSync(await reopened.downloadArtifacts("s1", [results[1]!.id]));
  expect(Object.keys(archived)).toEqual(["data.csv"]);
  expect(Buffer.from(archived["data.csv"]!).toString()).toBe("y\n2\n");
  await expect(store.downloadArtifacts("s1", [first.id])).rejects.toThrow("no longer the latest");

  await expect(store.get("s1", "../" + first.id)).rejects.toThrow("Invalid artifact version");
  await expect(store.get("s2", first.id)).rejects.toMatchObject({ code: "ENOENT" });
  expect((await store.review("s1", await store.get("s1", first.id))).map(f => f.message).join(" ")).toContain("not traced during execution");
  await writeFile(join(home, "artifacts", first.asset.sha256), "x\n7\n");
  await expect(store.bytes("s1", first.id)).rejects.toThrow("checksum mismatch");
});

it("does not read paths outside the workspace or oversized and non-regular inputs", async () => {
  const { dir, root } = await workspace();
  await writeFile(join(dir, "outside"), "secret");
  await symlink(join(dir, "outside"), join(root, "link"));
  await writeFile(join(root, "inside"), "1234567");
  for (const target of ["../outside", join(dir, "outside"), "link", "."]) {
    await expect(workspaceFile(root, target)).rejects.toThrow();
  }
  await expect(workspaceFile(root, "inside", 5)).rejects.toThrow();
});

it("allocates series numbers from SQLite for separate writers and preserves an unnumbered original", async () => {
  const { home } = await workspace();
  const store = new ResearchStore(home);
  const other = new ResearchStore(home);
  const original = await store.writeVersion("s1", {title:"Counts",path:"counts.csv",bytes:Buffer.from("n\n1\n")});
  expect(original.series).toBeUndefined();
  const restored = await store.restoreVersion("s1",original.id);
  expect(restored.series).toEqual({id:original.id,number:2,parent:original.id});
  const revised = await Promise.all([store,other].map(writer => writer.writeVersion("s1", {
    title:"Counts",path:"counts.csv",bytes:Buffer.from("n\n2\n"),series:{id:original.id,parent:original.id},
  })));
  expect(revised.map(v=>v.series!.number).sort((a,b)=>a-b)).toEqual([3,4]);
  for (const version of revised) expect((await store.get("s1",version.id)).series).toEqual(version.series);
  using catalog = new DatabaseSync(join(home,"science.db"), {readOnly:true});
  expect(catalog.prepare("SELECT series_number FROM artifact_versions WHERE artifact_id=? ORDER BY series_number").all(original.id))
    .toEqual([{series_number:null},{series_number:2},{series_number:3},{series_number:4}]);
});

it("uses the producing tool result to scope native messages and independent findings to one figure version", async () => {
  const store = new ResearchStore(tempDir());
  const original = await store.writeVersion("s1", { path:"fit.png", title:"Fit", bytes:Buffer.from("first") });
  const cell = await startCell(store, "plot(5)", "python", "Fit");
  cell.state = "success";
  cell.output = "n=6";
  cell.runtime={name:"project",version:"3.14.7",packages:[["matplotlib","3.11.2"]]};
  await store.finish("s1",cell);
  const figure = await store.reviseKernelArtifact("s1", original.id, {
    path:"fit.png", title:"Fit", bytes:Buffer.from("second"), cell, code:cell.code, history:[cell],
  });
  const quote = blockquote(imageQuoteText(undefined, {x:.5,y:.9}, "Larger labels", "fit.png", original.id));
  const event = (type: string, data: ReviewEvent["data"]) => ({ type, data });
  const message = (text: string, type = "text") => ({ content: [{ type, text }] });
  const user = (text: string) => event("user/message", { source: { kind: "user" }, ...message(text) });
  const events = [
    event("turn/start", { turn: 1 }),
    user(quote),
    event("assistant/message", { turn: 1, message: message("private", "reasoning") }),
    event("tool/result", { turn: 1, meta: { versions: [figure.id], cell: cell.id }, message: message("internal") }),
    event("assistant/message", { turn: 1, message: message("Updated the labels.") }),
    event("turn/end", { turn: 1 }),
    event("turn/start", { turn: 2 }),
    user("LATER CELL {{artifact:" + figure.id + "}}"),
    event("tool/result", { turn: 2, meta: { versions: [figure.id], cell: "another" }, message: { content: [] } }),
    event("turn/end", { turn: 2 }),
  ].map((event, seq) => ({ ...event, seq }));
  const messages = async (id: string, history: readonly ReviewEvent[] = events) => (await researchResponse(store,
    new URL("http://localhost/?view=messages&version=" + id), "s1", async () => history)).json();
  expect(await messages(figure.id)).toEqual({ messages:[
    {index:1,role:"user",text:quote}, {index:4,role:"assistant",text:"Updated the labels."},
  ], pending:false });
  expect((await messages(original.id)).messages).toEqual([]);

  const step = (callId: string, name: string, args: object, meta: NonNullable<ReviewEvent["data"]>["meta"]) => [
    event("tool/call", { turn: 1, callId, name, arguments: JSON.stringify(args) }),
    event("tool/result", { turn: 1, message: { toolCallId: callId, ...message("private envelope") }, meta }),
  ];
  const edit = (id: string, file_path: string, newText = "plot(5)") =>
    step(id, "edit", { file_path, old_string: "plot(3)", new_string: "plot(5)" }, { diffs: [{ oldText: "plot(3)", newText }] });
  const turn = [
    ...events.slice(0,3),
    ...edit("other","unrelated.py","other(plot(5))"),
    ...edit("change","scripts/fit.py"),
    ...step("draw", "python", { code: cell.code }, { cell: cell.id, versions: [figure.id] }),
    ...edit("later","later.py"),
    ...events.slice(4),
  ].map((event,seq) => ({...event,seq}));
  const activity = await messages(figure.id, turn);
  expect(activity.messages).toEqual([
    {index:1,role:"user",text:quote},
    {index:6,role:"tool",title:"Edited fit.py",language:"diff",code:"-plot(3)\n+plot(5)"},
    {index:8,role:"tool",title:"Fit",language:"python",code:"plot(5)",output:"n=6",artifacts:1,
      file:"fit.png",environment:"project"},
    {index:11,role:"assistant",text:"Updated the labels."},
  ]);

  const finding = {verdict:"supported" as const,messageSeq:4,quote:"Updated the labels.",detail:"Checked",evidence:figure.id};
  store.saveAssessments("s1","fixture-child",[
    {claim:finding.quote,verdict:finding.verdict,source_ref:{message_seq:4,session_id:"s1",artifact_version_id:figure.id},
      evidence:[{relation:"supports",detail:"Checked",source_ref:{session_id:"s1",artifact_version_id:figure.id}}]},
    {claim:finding.quote,verdict:finding.verdict,source_ref:{message_seq:4,session_id:"s1",artifact_version_id:original.id},
      evidence:[{relation:"supports",detail:"Other version",source_ref:{session_id:"s1",artifact_version_id:original.id}}]},
    {claim:finding.quote,verdict:finding.verdict,source_ref:{message_seq:4,session_id:"s1"},
      evidence:[{relation:"supports",detail:"General",source_ref:{session_id:"s1",message_seq:4}}]},
  ]);
  const detail=await (await researchResponse(store,new URL("http://localhost/?version="+figure.id),"s1")).json();
  expect(detail.findings).toEqual([finding]);
  const unexecuted = await store.get("s1", original.id);
  expect(unexecuted.runtime).toBeUndefined();
  expect(unexecuted.history).toEqual([]);
  expect(unexecuted.environment).toEqual([]);
});

it("exports a standard notebook without mixing kernel generations and serves hostile markup only as a download", async () => {
  const dir = tempDir();
  const store = new ResearchStore(dir);
  const add = async (code: string) => {
    const cell = await startCell(store, code, "python");
    expect((await store.cells("s1")).cells.find(c => c.id === cell.id)?.state).toBe("running");
    cell.state = "success";
    await store.finish("s1", cell);
    return cell;
  };
  const cell = await add("x = 1");
  await add("x = 2");
  const current = await add("x = 3");
  const v = await store.writeVersion("s1", { title: "Test", path: "test.html", bytes: Buffer.from("<script>alert(1)</script>"),
    cell, code: cell.code, history: [cell] });
  const request = (view: string, selection = "version=" + v.id) =>
    researchResponse(store, new URL(`https://example.test/api?${selection}&view=${view}`), "s1");
  const sources = async (selection?: string) => {
    const notebook = await (await request("notebook", selection)).json();
    return notebook.cells.map((c: {source: string}) => c.source);
  };
  expect(await sources()).toEqual(["x = 1"]);
  expect(await sources("group=" + cell.group)).toEqual(["x = 1"]);
  expect(await sources("group=" + current.group)).toEqual(["x = 3"]);
  const download = await request("file");
  expect(download.headers.get("content-type")).toBe("application/octet-stream");
  expect(download.headers.get("content-disposition")).toMatch(/^attachment/u);
  expect((await request("image")).status).toBe(415);
  // DSH derives download suffixes from the MIME type, even with a suggested name.
  for (const [view, type] of [
    ["script", "text/x-python"], ["notebook", "application/x-ipynb+json"], ["metadata", "application/json"],
  ] as const) {
    const { headers } = await request(view);
    expect(headers.get("content-type")).toBe(type);
    expect(headers.get("content-disposition")).not.toContain(v.id);
  }
  const audit = await store.get("s1",v.id);
  expect(audit.history).toHaveLength(1);
});

it("downloads session notebooks with recorded text, excluding active cells and separating kernel runs", async () => {
  const store = new ResearchStore(tempDir());
  const url = new URL("https://example.test/api?view=notebooks");
  await expect(researchResponse(store, url, "s1")).rejects.toThrow("No execution records");
  const group = crypto.randomUUID();
  const runs = [
    [1, "python", "success", group], [2, "r", "error", group],
    [3, "python", "running"], [4, "python", "success"],
  ] as const;
  for (const [i, language, state, id] of runs) {
    const cell = await startCell(store, `print(${i})`, language, "run", id);
    expect(cell.id).toMatch(z.regexes.uuid4);
    if (state !== "running") await store.finish("s1", { ...cell, state, output: "Recorded " + i, error: state === "error" ? "Failure" : undefined });
  }
  const res = await researchResponse(store, url, "s1");
  expect(res.headers.get("content-disposition")).toContain('filename="notebooks.zip"');
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const notebooks = Object.values(zip).map(bytes => JSON.parse(Buffer.from(bytes).toString()));
  expect(notebooks.map((n): string => n.cells[0].source).sort()).toEqual(["print(1)", "print(2)", "print(4)"]);
  const errorCell = notebooks.find(n => n.metadata.kernelspec.name === "ir").cells[0];
  expect(errorCell.outputs.map((o: { data: Record<string, string> }) => o.data["text/plain"])).toEqual(["Recorded 2", "Failure"]);
  expect((await store.notebookArchive("s1")).length).toBeGreaterThan(0);
});

it("preserves the exact Claude v1 UUID and its pin after importing a same-name v2", async () => {
  const { root, home } = await workspace();
  const store = new ResearchStore(home);
  const v1 = "11111111-1111-4111-8111-111111111111", v2 = "22222222-2222-4222-8222-222222222222";
  const series = "33333333-3333-4333-8333-333333333333";
  const session = "44444444-4444-4444-8444-444444444444";
  await writeFile(join(root,"v1.csv"),"total\n18\n");
  await writeFile(join(root,"v2.csv"),"total\n20\n");
  const version = (versionId: string, versionNumber: number, text: string) => ({ versionId, versionNumber, seriesId: series,
    name: "figure.csv", file: `v${versionNumber}.csv`, bytes: Buffer.byteLength(text), sha256: hash("sha256", text) });
  const bundle = { format: "claude-science-local-v1", session,
    versions: [{...version(v1,1,"total\n18\n"),createdAt:"2025-03-24T10:17:01Z"},version(v2,2,"total\n20\n")],
    messages: [{ role: "user", index: 5, text: `Open artifacts:\n\nfigure.csv (version_id: ${v1}) — image/png\nAnnotations:\n  ① at (60.0%, 38.0%) — "Check the old denominator"` }],
  };
  const manifest = "claude-science.json";
  const save = () => writeFile(join(root, manifest), JSON.stringify(bundle));
  await save();
  const result = await store.importClaude("s1", root, manifest);
  expect(result.ids).toEqual([v1, v2]);
  expect((await store.importClaude("s1", root, manifest)).ids).toEqual(result.ids);
  expect((await store.index("s1")).versions).toHaveLength(2);
  using catalog = new DatabaseSync(join(home,"science.db"), {readOnly:true});
  expect(catalog.prepare("SELECT id,series_number FROM artifact_versions ORDER BY series_number").all()).toEqual([
    {id:v1,series_number:1},{id:v2,series_number:2},
  ]);
  expect(await store.summary("s1",v1)).toMatchObject({
    series:{id:series,number:1},origin:{session,seriesId:series,versionNumber:1},time:"2025-03-24T10:17:01.000Z",
  });
  expect((await store.bytes("s1",v1)).data.toString()).toBe("total\n18\n");
  expect((await store.bytes("s1",v2)).data.toString()).toBe("total\n20\n");
  expect((await store.get("s1",v1)).messages?.[0].text).toContain("Check the old denominator");
  expect((await store.get("s1",v2)).messages).toEqual([]);
  const next = await store.fileVersion("s1", root, { path: "v2.csv", version_of: v1 });
  expect(next.series).toEqual({ id: series, number: 3, parent: v1 });
  const restored = await store.restoreVersion("s1",v2);
  expect(restored.series).toEqual({id:series,number:4,parent:v2});
  expect((await store.get("s1",restored.id)).series).toEqual(restored.series);
  expect(result.source.messages).toHaveLength(1);
  await expect(store.get("s2",v1)).rejects.toMatchObject({code:"ENOENT"});
  bundle.versions[1].sha256 = "f".repeat(64);
  await save();
  await expect(store.importClaude("s2", root, manifest)).rejects.toThrow("checksum mismatch");
  expect((await store.index("s2")).versions).toEqual([]);
  const capsule = openTar(await store.capsule("s1", v1));
  expect(capsule.list).toContain("artifact/figure.csv");
  expect(capsule.read("artifact/figure.csv").toString()).toBe("total\n18\n");
});

function countsArchive() {
  const dir = tempDir();
  const home = join(dir, "archive");
  const store = new ResearchStore(home);
  const save = async (text: string) => {
    await writeFile(join(dir, "counts.csv"), text);
    return store.fileVersion("s1", dir, { path: "counts.csv" });
  };
  return { store, home, save };
}

it("renames a series without changing old version references or archived bytes", async () => {
  const { store, home, save } = countsArchive();
  const first = await save("group,n\na,9\n");
  const storedEvidence = () => {
    const db = new DatabaseSync(join(home,"science.db"),{readOnly:true});
    try { return db.prepare("SELECT metadata,evidence FROM artifact_versions WHERE session_id=? AND id=?").get("s1",first.id); }
    finally { db.close(); }
  };
  const original = storedEvidence();
  const second = await save("group,n\na,10\n");
  await expect(store.renameArtifact("s1", first.id, "../elsewhere.csv")).rejects.toThrow("valid artifact name");
  await expect(store.renameArtifact("s2", first.id, "other.csv")).rejects.toMatchObject({ code: "ENOENT" });
  await store.renameArtifact("s1", second.id, "计数结果 v2.csv");
  const reopened = new ResearchStore(home);
  expect((await reopened.versions("s1")).map(v => v.title)).toEqual(["计数结果 v2.csv", "计数结果 v2.csv"]);
  expect(storedEvidence()).toEqual(original);
  const old = await researchResponse(reopened, new URL("http://local/?view=file&version=" + first.id), "s1");
  expect(old.headers.get("content-disposition")).toContain(encodeURIComponent("计数结果 v2.csv"));
  expect(await old.text()).toBe("group,n\na,9\n");
  expect((await reopened.get("s1", first.id)).asset).toEqual(first.asset);
});

it("stores artifact visibility by series without deleting old versions or forbidding an explicit export", async () => {
  const { store, home, save } = countsArchive();
  const first = await save("n\n9\n");
  const second = await save("n\n10\n");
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
});

it("scopes automatic versions to the session, workspace and normalized relative path", async () => {
  const dir = tempDir();
  const store = new ResearchStore(join(dir, "state"));
  const a = join(dir, "a"), b = join(dir, "b");
  for (const root of [a, b]) {
    await mkdir(root);
    await writeFile(join(root, "plot.csv"), "x\n1\n");
  }
  const publish = (root: string, path: string, session = "s1") => store.fileVersion(session, root, { path });
  const first = await publish(dir, "a/plot.csv");
  const other = await publish(dir, "b/plot.csv");
  expect(other.series.id).not.toBe(first.series.id);
  expect(other.series.number).toBe(1);
  const next = await publish(dir, "./a/plot.csv");
  expect(next.series).toMatchObject({ id: first.series.id, number: 2, parent: first.id });
  const local = await publish(a, "plot.csv");
  expect((await publish(b, "plot.csv")).series.id).not.toBe(local.series.id);
  expect((await publish(a, "plot.csv", "s2")).series.id).not.toBe(local.series.id);
});

it("restores archived bytes as a new version without execution evidence and serializes file saves", async () => {
  const dir = tempDir();
  const store = new ResearchStore(join(dir, "state"));
  await writeFile(join(dir, "table.csv"), "x\n9\n");
  const cell = await startCell(store, "print(1)", "python");
  cell.state = "success";
  await store.finish("s1", cell);
  const original = await store.writeVersion("s1", {
    title: "Original", path: "table.csv", bytes: Buffer.from("x\n1\n"), code: cell.code, cell, history: [cell],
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
});
