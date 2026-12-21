import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";
import { expect, it, vi } from "vitest";
import { projectArtifacts, projectArtifactSelection, artifactCards } from "../src/project-artifacts";
import { researchResponse, ResearchStore, type Version } from "../src/research";

function v(id: string, number: number, series: string, extra: Partial<Version> = {}): Version {
  return {id,series:{id:series,number},title:"Plot", asset:{path:"linear-fit.png",sha256:"x",bytes:1},
    time:"2026-12-18T03:00:00Z",inputs:[],environment:[],...extra};
}

it("groups by version series, not filename, even when timestamps match", () => {
  const cards = artifactCards([v("v1",1,"first"),v("v2",2,"first",{hidden:true}),v("other",1,"second")]);
  expect(cards).toEqual([
    expect.objectContaining({id:"v2",name:"linear-fit.png",version:2,versionCount:2,hidden:true}),
    expect.objectContaining({id:"other",name:"linear-fit.png",version:1,versionCount:1}),
  ]);
});

it("reads only the owning workspace, preserving exact source sessions and partial results", async () => {
  const versions = vi.fn(async (session: string) => {
    if (session === "corrupt") throw new Error("unavailable");
    return [v(session,1,"shared")];
  });
  const workspaces = [{title:"First",sessionIds:["anchor","neighbor","corrupt"]},{title:"Second",sessionIds:["foreign"]}];
  const result = await projectArtifacts({versions},"anchor",workspaces);
  expect(result.workspace).toBe("First");
  expect(result.groups.map(g => [g.sessionId,g.files[0].id])).toEqual([["anchor","anchor"],["neighbor","neighbor"]]);
  expect(result.unavailable).toBe(1);
  expect(versions).not.toHaveBeenCalledWith("foreign");
  expect((await projectArtifacts({versions},"unassigned",workspaces)).groups.map(g => g.sessionId)).toEqual(["unassigned"]);
});

it.each([["png","image/png"],["svg","application/octet-stream"],["csv","text/csv"],["pdf","application/pdf"],["typ","application/octet-stream"]])(
  "keeps a %s download's original attachment type and bytes", async (ext,type) => {
    const data = Buffer.from([0,127,255]);
    const record = v("version",1,"series",{asset:{path:"example."+ext,sha256:"x",bytes:data.length}});
    const bytes = vi.fn(async () => ({record,data}));
    const response = await researchResponse({bytes} as unknown as ResearchStore,new URL("http://local/?view=file&version=version"),"session");
    expect(bytes).toHaveBeenCalledWith("session","version");
    expect(response.headers.get("content-type")).toBe(type);
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="example.'+ext+'"');
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(data);
  },
);

it("rejects cross-workspace selections and keeps exact version identity for workspace export", () => {
  const id = "1372a39b-670b-4d0f-a5de-ab53c9805328";
  const entry = "owner:" + id;
  const workspaces = [{ title:"Here",sessionIds:["anchor","owner"] },{title:"Other",sessionIds:["foreign"]}];
  expect(projectArtifactSelection("anchor",workspaces,[entry,entry])).toEqual([{session:"owner",id}]);
  expect(() => projectArtifactSelection("anchor",workspaces,["foreign:"+id])).toThrow("from this workspace");
});

it("archives exact versions and provenance independently of the work files, with isolated latest-only project export", async () => {
  const dir = await mkdtemp(join(tmpdir(),"science-project-fixture-"));
  try {
    const first = join(dir,"first"), second = join(dir,"second");
    await Promise.all([mkdir(first),mkdir(second)]);
    const home = join(dir,"state");
    const store = new ResearchStore(home);
    await writeFile(join(first,"analysis.py"),"print(1)\n");
    await writeFile(join(first,"counts.csv"),"n\n1\n");
    const v1 = await store.fileVersion("sourceA",first,{path:"counts.csv",source:"analysis.py"});
    await writeFile(join(first,"counts.csv"),"n\n2\n");
    const v2 = await store.fileVersion("sourceA",first,{path:"counts.csv",source:"analysis.py"});
    await writeFile(join(first,"unpublished.csv"),"n\n42\n");
    await writeFile(join(second,"counts.csv"),"n\n9\n");
    const foreign = await store.fileVersion("sourceB",second,{path:"counts.csv"});
    await rm(first,{recursive:true});
    const reopen = new ResearchStore(home);
    const catalog = [{title:"Project A",sessionIds:["anchorA","sourceA"]},{title:"Project B",sessionIds:["anchorB","sourceB"]}];
    expect((await projectArtifacts(reopen,"anchorA",catalog)).groups).toEqual([
      { sessionId:"sourceA",files:[expect.objectContaining({id:v2.id,versionCount:2})] },
    ]);
    expect(() => projectArtifactSelection("anchorA",catalog,["sourceB:"+foreign.id])).toThrow("from this workspace");
    const v1Bytes = await researchResponse(reopen,new URL("http://local/?view=file&version="+v1.id),"sourceA");
    expect(await v1Bytes.text()).toBe("n\n1\n");
    const metadata = await researchResponse(reopen,new URL("http://local/?view=metadata&version="+v1.id),"sourceA");
    expect(await metadata.json()).toMatchObject({id:v1.id,code:"print(1)\n",source:{path:"analysis.py"}});
    const selected = projectArtifactSelection("anchorA",catalog,["sourceA:"+v2.id]);
    const archive = unzipSync(await reopen.downloadArtifactSelection(selected));
    expect(Object.keys(archive)).toEqual(["counts.csv"]);
    expect(Buffer.from(archive["counts.csv"]!).toString()).toBe("n\n2\n");
    await expect(reopen.downloadArtifactSelection([{session:"sourceA",id:v1.id}])).rejects.toThrow("no longer the latest");
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
});
