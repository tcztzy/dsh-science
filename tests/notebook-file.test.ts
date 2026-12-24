import { readFile, symlink, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect,it } from "vitest";
import { tempDir } from "./temp-dir";
import { prepareNotebook,completeNotebook,inspectNotebook } from "../src/notebook-file";
import { ResearchStore } from "../src/research";

it("opens a real existing notebook, updates only the selected cell, and preserves other edits",async()=>{
  const root=tempDir(),path="existing.ipynb";
  const original={nbformat:4,nbformat_minor:5,metadata:{kernelspec:{name:"python3",language:"python",display_name:"Python"},custom:"keep"},cells:[
    {id:"title",cell_type:"markdown",metadata:{},source:["# Title\n"]},
    {id:"analysis",cell_type:"code",metadata:{tags:["keep"]},source:["print(1)"],execution_count:1,outputs:[{output_type:"stream",name:"stdout",text:"1"}]},
  ]};
  const disk=join(root,path);
  await writeFile(disk,JSON.stringify(original));
  expect(await inspectNotebook(root,path)).toMatchObject({exists:true,language:"python",cells:[{index:1,source:"print(1)"}]});
  await expect(prepareNotebook(root,path,"python","print(2)",1)).rejects.toThrow("current source");
  const run=await prepareNotebook(root,path,"python","print(2)",1,"print(1)");
  expect(run.cellId).toBe("analysis");
  const modified=JSON.parse(await readFile(disk,"utf8"));
  modified.cells[0].source="Edited concurrently";
  await writeFile(disk,JSON.stringify(modified));
  await completeNotebook(root,run,{text:"2",count:2});
  const notebook=JSON.parse(await readFile(disk,"utf8"));
  expect(notebook.metadata).toEqual(original.metadata);
  expect(notebook.cells[0].source).toBe("Edited concurrently");
  expect(notebook.cells[1]).toMatchObject({id:"analysis",metadata:{tags:["keep"]},source:"print(2)",execution_count:2,
    outputs:[{output_type:"stream",name:"stdout",text:"2"}]});
  const next=await prepareNotebook(root,path,"python","print(2)",1);
  notebook.cells[1].source="User changed the code";
  await writeFile(disk,JSON.stringify(notebook));
  await expect(completeNotebook(root,next,{text:"stale"})).rejects.toThrow("changed");
  expect(JSON.parse(await readFile(disk,"utf8")).cells[1].source).toBe("User changed the code");
});

it("creates a standard notebook before execution, rejects escapes and links, and appends distinct cells", async()=>{
  const root=tempDir(),outside=tempDir();
  await mkdir(join(root,"sub"));
  await symlink(outside,join(root,"link"));
  const first=await prepareNotebook(root,"sub/run.ipynb","r","x <- 1");
  expect(JSON.parse(await readFile(join(root,first.path),"utf8"))).toMatchObject({nbformat:4,metadata:{kernelspec:{language:"r"}},cells:[
    {id:first.cellId,cell_type:"code",execution_count:null,source:"x <- 1",outputs:[]}]});
  await completeNotebook(root,first,{error:"Test error",count:1});
  const second=await prepareNotebook(root,first.path,"r","x+1");
  expect(first.cellId).not.toBe(second.cellId);
  expect((await inspectNotebook(root,first.path)).cells.map(c=>c.source)).toEqual(["x <- 1","x+1"]);
  await expect(prepareNotebook(root,first.path,"python","print(1)")).rejects.toThrow("language");
  for(const path of ["../escape.ipynb","link/escape.ipynb","wrong.py"]) await expect(prepareNotebook(root,path,"r","1")).rejects.toThrow(/workspace|ipynb/);
  await writeFile(join(outside,"file.ipynb"),"{}");
  await symlink(join(outside,"file.ipynb"),join(root,"alias.ipynb"));
  await expect(prepareNotebook(root,"alias.ipynb","r","1")).rejects.toThrow("regular file");
});

it("resolves artifact history by execution ID, never duplicates the historical code in artifact evidence",async()=>{
  const store=new ResearchStore(tempDir());
  const base={group:crypto.randomUUID(),language:"python" as const,label:"plot",cwd:".",environment:[],notebook:"analysis.ipynb",cellId:"same-cell"};
  const first=await store.start("s1",{...base,code:"print(1)"});
  await store.finish("s1",{...first,state:"success",output:"1"});
  const version=await store.writeVersion("s1",{title:"Figure",path:"plot.png",bytes:Buffer.from("snapshot"),cell:first,history:[first]});
  const next=await store.start("s1",{...base,code:"print(2)"});
  await store.finish("s1",{...next,state:"success",output:"2"});
  expect((await store.get("s1",version.id)).history).toMatchObject([{id:first.id,code:"print(1)",output:"1"}]);
  expect((await store.cells("s1")).cells).toHaveLength(2);
  await expect(store.finish("s1",{...first,state:"success",output:"changed"})).rejects.toThrow("finalized");
  const {DatabaseSync}=await import("node:sqlite");
  using db=new DatabaseSync(join(store.home,"science.db"),{readOnly:true});
  const row=db.prepare("SELECT evidence FROM artifact_versions WHERE id=?").get(version.id)!;
  expect(JSON.parse(String(row.evidence))).toEqual({history_ids:[first.id]});
  expect(db.prepare("SELECT notebook_path,cell_id FROM execution_log ORDER BY created_at").all()).toEqual([
    {notebook_path:"analysis.ipynb",cell_id:"same-cell"},{notebook_path:"analysis.ipynb",cell_id:"same-cell"}]);
});
