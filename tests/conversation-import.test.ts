import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { checksum } from "../src/capsule";
import { tempDir } from "./temp-dir";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { checkSessionLog, deriveEventMessage, interruptedTurnClosers, SessionId, type SessionEvent } from "@deepseek-ai/dsh-session";
import { afterEach, expect, it, vi } from "vitest";
import { conversationImport, type ImportHost } from "../src/conversation-import";
import { ResearchStore, researchResponse } from "../src/research";
import { importMarker } from "../src/claude-import";
import type { ReviewEvent } from "../src/reviewer";
import { exportClaudeSession } from "../tools/export-claude-science.mjs";

const id = "aaa11111-1111-4111-8111-111111111111";
const database = (dir: string) => new DatabaseSync(join(dir, "operon-cli.db"));
function message(role: "assistant" | "user", content: string | object[]) {
  return JSON.stringify({ role, content });
}

function fixture(text: string) {
  const dir = tempDir();
  using db = database(dir);
  db.exec(`
      CREATE TABLE projects(id, name);
      CREATE TABLE frames(id, root_frame_id, conversation_type, is_hidden, name, created_at, updated_at, model, project_id);
      CREATE TABLE frame_messages(frame_id, idx, msg_json);
      CREATE TABLE artifacts(id, root_frame_id, filename, is_ephemeral, created_at);
      CREATE TABLE artifact_versions(artifact_id, id, version_number, size_bytes, checksum, storage_path, created_at, language, extracted_code);
    `);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 0, 'Title', 1, 2, NULL, NULL)").run(id, id);
  db.prepare("INSERT INTO frame_messages VALUES (?, 1, ?)").run(id, message("user", text));
  return dir;
}
afterEach(() => vi.unstubAllEnvs());

function importer() {
  const text = "a".repeat(32_768) + "末尾🌱";
  const root = fixture(text);
  vi.stubEnv("DSH_SCIENCE_CLAUDE_DIR", root);
  const sessionIds: string[] = [];
  const attachSession = vi.fn(async (value: string) => { sessionIds.push(value); });
  const workspace = { id:"work", title:"Project", defaultEnvironmentId:"environment", sessionIds, attachSession };
  const saved: unknown[] = [];
  const create = vi.fn(async (...[key, meta, {seed}]: Parameters<ImportHost["sessionData"]["create"]>) => ({
    header: {id:key, ...meta, isSeeded:false}, events: seed.slice() as {type:string; seq:number; time:number; data:unknown}[],
  }));
  type Stored = Awaited<ReturnType<typeof create>>;
  const stored = new Map<string,Stored>();
  const dispose = vi.fn(async () => {});
  const createFromData = vi.fn<ImportHost["agents"]["createFromData"]>(async data => {
    const {header, events} = data as Stored;
    if (stored.has(header.id)) throw new Error("Duplicate session");
    if (header.id === id) saved.push(...events);
    stored.set(header.id, {header, events:[...events,
      {type:"session/end-seed",seq:events.length,time:10,data:{}},
      {type:"permission/preset",seq:events.length+1,time:11,data:{preset:"workspace-write"}},
    ]});
    return {dispose};
  });
  const resume = vi.fn(async () => ({dispose}));
  const host: ImportHost = {
    sessionData:{ create },
    agents:{ createFromData, resume, get:()=>undefined },
    sessionProjections:{ getProjectionsFromCache:()=>undefined },
    workspaceRegistry: { list: () => [workspace], resolveBySession: key => sessionIds.includes(key) ? workspace : undefined,
      environments: { mainDirectory: () => root } },
  };
  const backend = {
    stat: async (key: string) => stored.get(key),
    open: vi.fn(async (key:string, access:"read") => ({
      read:async (from=0, length?:number) => {
        if (access !== "read") throw new Error("Unexpected write");
        return {events:stored.get(key)!.events.slice(from,length === undefined ? undefined : from+length)};
      },
      close:async () => {},
    })),
  };
  function interrupt(count: number) {
    createFromData.mockImplementationOnce(async data => {
      const {header,events} = data as Stored;
      stored.set(header.id, {header,events:events.slice(0,count)});
      throw new Error("Incomplete external record");
    });
  }
  // Recreate the importer and store to exercise retries after a restart.
  const openStore = () => new ResearchStore(join(root, "state"));
  const run = async (query = "", payload?: unknown) => {
    const handler = conversationImport(host, backend, openStore());
    const request = new Request("http://local/" + query, { method: payload ? "POST" : "GET" });
    return (await handler(request, payload)).json();
  };
  const post = async () => (await run("", { workspace: "work", sessions: [id] })).results[0];
  const listed = async () => (await run()).conversations.find((c: { id: string }) => c.id === id)?.imported;
  const available = () => run("?availability=true&includeHidden=true");
  return {
    dir: root, openStore, interrupt, post, listed, available, run, saved, text, sessionIds,
    attachSession, create, createFromData, resume, dispose, open: backend.open, host, stored,
    view:async(view:string) => (await researchResponse(openStore(),new URL("http://local/?view="+view),id,async(key=id)=>stored.get(key)?.events as ReviewEvent[] ?? [])).json(),
  };
}

it(`retains full messages and retries only attachment with native session data`, async () => {
  const io = importer();
  io.attachSession.mockRejectedValueOnce(new Error("failed to attach"));
  expect((await io.post()).error).toBeTruthy();
  expect(io.attachSession).toHaveBeenCalledOnce();
  expect(await io.listed()).toBe(false);
  expect(await io.post()).toEqual({id, existing:false});
  expect(io.attachSession).toHaveBeenCalledTimes(2);
  expect(io.sessionIds).toEqual([id]);
  expect(await io.listed()).toBe(true);
  expect((await io.post()).existing).toBe(true);
  expect(io.create).toHaveBeenCalledOnce();
  expect(io.create).toHaveBeenCalledWith(id, expect.objectContaining({cwd:io.dir}), expect.objectContaining({signal:expect.any(AbortSignal)}));
  expect(io.createFromData).toHaveBeenCalledWith(await io.create.mock.results[0].value,{signal:io.create.mock.calls[0][2].signal});
  expect(io.createFromData).toHaveBeenCalledOnce();
  expect(io.dispose).toHaveBeenCalledOnce();
  expect(io.resume).not.toHaveBeenCalled();
  expect(io.open.mock.calls.filter(([key]) => key !== id)).toEqual([]);
  expect(io.saved).toContainEqual(expect.objectContaining({
    type:"user/message", data:expect.objectContaining({content:[{type:"text",text:io.text}]}),
  }));
  expect((await io.view("imports"))[0].messages[0].text).toBe(io.text);
});

it("lists source project IDs without merging equal names or hiding unresolved and unassigned sources", async () => {
  const io = importer();
  using db = database(io.dir);
  db.exec("INSERT INTO projects VALUES ('a','Same name'),('b','Same name'),('unnamed',NULL)");
  const cases = [
    {projectId:"a", projectName:"Same name"}, {projectId:"b", projectName:"Same name"},
    {projectId:"unnamed"}, {projectId:"missing"}, {},
  ];
  for (const [i, project] of cases.entries()) {
    const key = `00000000-0000-4000-8000-${String(i).padStart(12,"0")}`;
    db.prepare("INSERT INTO frames VALUES (?,?,'agent',?,NULL,1,2,NULL,?)").run(key,key,Number(i===0),project.projectId ?? null);
    db.prepare("INSERT INTO frame_messages VALUES (?,0,?)").run(key,message("user","source"));
  }
  const visible = await io.run();
  expect(visible.conversations).toHaveLength(5);
  const all = await io.run("?includeHidden=true");
  expect(all.conversations).toHaveLength(6);
  for (const [i, project] of cases.entries()) {
    const entry = all.conversations.find((row:{id:string}) => row.id.endsWith(String(i).padStart(12,"0")));
    expect(entry).toMatchObject(project);
    expect(entry.projectId).toBe(project.projectId);
    expect(entry.projectName).toBe("projectName" in project ? project.projectName : undefined);
  }
  expect(all.workspaces).toEqual([{id:"work",title:"Project",directory:io.dir}]);
});

it("preserves the source project name with its frame ID without importing project instructions", async () => {
  const io = importer();
  using db = database(io.dir);
  db.exec("ALTER TABLE projects ADD COLUMN instructions; INSERT INTO projects VALUES ('source','Original name','private project settings'); UPDATE frames SET project_id='source'");
  expect(await io.post()).toMatchObject({id,messages:1});
  db.exec("UPDATE projects SET name='Changed name'");
  const marker = io.saved.at(-1);
  expect(marker).toMatchObject({type:importMarker,data:{workspaceId:"work",
    sourceFrames:[{id,project_id:"source"}],sourceEvidence:{sourceProject:{id:"source",name:"Original name"}}}});
  expect(JSON.stringify(marker)).not.toContain("private project settings");
});

it("uses destination identity for detached retries even when projects share or change directories", async () => {
  const io = importer();
  const original = io.host.workspaceRegistry.list()[0];
  const other = {...original,id:"other",sessionIds:[],attachSession:vi.fn(async () => {})};
  io.host.workspaceRegistry.list = () => [original,other];
  io.attachSession.mockRejectedValueOnce(new Error("failed to attach"));
  expect((await io.post()).error).toBeTruthy();
  const before = structuredClone(io.stored.get(id));
  expect((await io.run("",{workspace:"other",sessions:[id]})).results[0].error).toMatch(/original workspace/u);
  expect(other.attachSession).not.toHaveBeenCalled();
  io.host.workspaceRegistry.environments.mainDirectory = () => join(io.dir,"new-directory");
  expect(await io.post()).toEqual({id,existing:false});
  expect(io.stored.get(id)).toEqual(before);
  expect(io.stored.get(id)?.header.cwd).toBe(io.dir);
  expect(io.createFromData).toHaveBeenCalledOnce();
});

it("uses native membership even if the session is not in the indexed workspace list", async () => {
  const io = importer();
  expect(await io.post()).toMatchObject({id,messages:1});
  const workspace = io.host.workspaceRegistry.list()[0];
  const marker = io.stored.get(id)!.events.find(e => e.type === importMarker)!;
  (marker.data as {workspaceId:string}).workspaceId = "previous-workspace";
  io.sessionIds.length = 0;
  io.host.workspaceRegistry.resolveBySession = key => key === id ? workspace : undefined;
  expect(await io.listed()).toBe(true);
  expect(await io.post()).toEqual({id,existing:true});
  expect(io.attachSession).toHaveBeenCalledOnce();
  const other = {...workspace,id:"other"};
  io.host.workspaceRegistry.list = () => [workspace,other];
  expect((await io.run("",{workspace:"other",sessions:[id]})).results[0].error).toMatch(/another workspace/u);
});

it.each([false,true])("only recovers an older detached import with confirmed artifact ownership (%s)", async known => {
  const io = importer();
  io.attachSession.mockRejectedValueOnce(new Error("failed to attach"));
  expect((await io.post()).error).toBeTruthy();
  const marker = io.stored.get(id)!.events.find(e => e.type === importMarker)!;
  delete (marker.data as {workspaceId?:string}).workspaceId;
  using catalog = new DatabaseSync(join(io.dir,"state","science.db"));
  if (known) catalog.prepare("INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,'series','work')").run(id);
  const before = structuredClone(io.stored.get(id));
  expect(await io.post()).toEqual(known ? {id,existing:false} : {id,error:"Stored conversation has no confirmed destination workspace."});
  expect(io.stored.get(id)).toEqual(before);
  expect(io.attachSession).toHaveBeenCalledTimes(known ? 2 : 1);
});

it.each([false,true])("rejects inconsistent artifact ownership before attaching or changing catalog rows (%s)", async mixed => {
  const io = importer();
  io.attachSession.mockRejectedValueOnce(new Error("failed to attach"));
  expect((await io.post()).error).toBeTruthy();
  using catalog = new DatabaseSync(join(io.dir,"state","science.db"));
  catalog.prepare("INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,'conflict','other'),(?,'unassigned',NULL)").run(id,id);
  if (mixed) catalog.prepare("INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,'original','work')").run(id);
  const before = catalog.prepare("SELECT * FROM artifacts ORDER BY id").all();
  expect((await io.post()).error).toMatch(/Imported artifacts belong/u);
  expect(catalog.prepare("SELECT * FROM artifacts ORDER BY id").all()).toEqual(before);
  expect(io.attachSession).toHaveBeenCalledOnce();
  expect(io.createFromData).toHaveBeenCalledOnce();
});

it("rejects an unpublished root with conflicting artifact ownership before creating its import marker", async () => {
  const io = importer();
  const store = io.openStore();
  expect(store.importedArtifactWorkspace(id)).toBeUndefined();
  store.close();
  using catalog = new DatabaseSync(join(io.dir,"state","science.db"));
  catalog.prepare("INSERT INTO artifacts(session_id,id,workspace_id) VALUES (?,'series','other')").run(id);
  expect((await io.post()).error).toMatch(/Imported artifacts belong to another workspace/u);
  expect(io.create).not.toHaveBeenCalled();
  expect(io.stored.has(id)).toBe(false);
  expect(io.attachSession).not.toHaveBeenCalled();
});

it.each([0,4,Infinity])("rejects %i initial events without a native completion boundary", async count => {
  const io = importer();
  io.interrupt(count);
  expect((await io.post()).error).toBeTruthy();
  const before = structuredClone(io.stored.get(id));
  expect((await io.post()).error).toMatch(/incomplete/u);
  expect(io.stored.get(id)).toEqual(before);
  expect(io.open).toHaveBeenCalledWith(id,"read");
  expect(io.create).toHaveBeenCalledOnce();
  expect(io.resume).not.toHaveBeenCalled();
  expect(io.attachSession).not.toHaveBeenCalled();
  expect(await io.listed()).toBe(false);
});

it("recreates an unpublished session after its source leaves the visible catalog", async () => {
  const {dir, post, listed, saved, create, createFromData, sessionIds} = importer();
  createFromData.mockRejectedValueOnce(new Error("before first publication"));
  expect((await post()).error).toBeTruthy();
  using db = database(dir);
  db.exec("UPDATE frames SET is_hidden = 1");
  expect(await listed()).toBeUndefined();
  expect(await post()).toMatchObject({id,messages:1});
  expect(saved).toEqual(create.mock.calls[0][2].seed);
  expect(sessionIds).toEqual([id]);
  expect(await listed()).toBeUndefined();
});

it("initializes a complete first batch after a crash before announcement, even without the source", async () => {
  const io=importer();
  io.dispose.mockRejectedValueOnce(new Error("interrupted"));
  expect((await io.post()).error).toBeTruthy();
  const {events}=io.stored.get(id)!;
  events.pop(); // Only the first native batch reached storage.
  const first=events.slice();
  expect(await io.listed()).toBe(false);
  using db=database(io.dir);
  db.exec("DELETE FROM frames");
  expect(await io.post()).toEqual({id,existing:false});
  expect(io.resume).toHaveBeenCalledWith({resumeSessionId:id,signal:expect.any(AbortSignal)});
  expect(io.dispose).toHaveBeenCalledTimes(2);
  expect(io.createFromData).toHaveBeenCalledOnce();
  expect(io.attachSession).toHaveBeenCalledOnce();
  expect(await io.post()).toEqual({id,existing:true});
  expect(io.resume).toHaveBeenCalledOnce();
  expect(events).toEqual(first);
});

it("does not attach or modify a conflicting session during recovery", async () => {
  const io=importer();
  io.attachSession.mockRejectedValueOnce(new Error("failed to attach"));
  expect((await io.post()).error).toBeTruthy();
  const {events}=io.stored.get(id)!;
  events.splice(io.saved.length-1,1);
  const before=events.slice();
  expect((await io.post()).error).toBeTruthy();
  expect(io.sessionIds).toEqual([]);
  expect(io.attachSession).toHaveBeenCalledOnce();
  expect(io.createFromData).toHaveBeenCalledOnce();
  expect(events).toEqual(before);
});

it("never silently filters out an oversized source row", async () => {
  const dir = fixture("x".repeat(1_048_577));
  const output = join(dir, "output");
  await expect(exportClaudeSession({"data-dir":dir, session:id, output})).rejects.toThrow(/message.*limit/i);
  expect(existsSync(output)).toBe(false);
});

it("imports original bytes and ordered messages directly and through the portable export", async () => {
  const {dir, openStore, post, text, saved} = importer();
  const version = "22222222-2222-4222-8222-222222222222";
  const series = "33333333-3333-4333-8333-333333333333";
  const data = Buffer.from("n\n18\n");
  mkdirSync(join(dir, "artifacts"));
  const file = join(dir, "artifacts", "stored");
  writeFileSync(file, Buffer.alloc(data.length));
  using db = database(dir);
  db.prepare("INSERT INTO artifacts VALUES (?, ?, 'table.csv', 0, 1)").run(series, id);
  db.prepare("INSERT INTO artifact_versions VALUES (?, ?, 1, ?, ?, 'stored', 1, NULL, NULL)")
    .run(series, version, data.length, checksum(data));
  db.prepare("INSERT INTO frame_messages VALUES (?, 0, ?)").run(id, message("user", "first"));
  expect((await post()).error).toMatch(/checksum mismatch/);
  const store = openStore();
  expect(await store.versions(id)).toEqual([]);
  writeFileSync(file, data);
  expect(await post()).toEqual({id, messages:2, archived:2, artifacts:1, missing:0});
  const messages = saved.filter(e => (e as {type:string}).type === "user/message");
  expect(messages).toMatchObject(["first",text].map(text => ({data:{content:[{text}]}})));
  const output = join(dir, "portable");
  await exportClaudeSession({"data-dir":dir, session:id, output});
  await store.importClaude("copy", dir, "portable/claude-science.json");
  for (const session of [id, "copy"]) {
    const asset = await store.bytes(session, version);
    expect(asset.data).toEqual(data);
    expect(asset.record.origin).toEqual({provider:"claude-science", session:id, seriesId:series, versionNumber:1});
  }
});

it("projects only verified Markdown targets onto read-only names and retains each version's original source", async () => {
  const {dir, post, saved, openStore, createFromData} = importer();
  const series = "33333333-3333-4333-8333-333333333333";
  const versions = ["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","44444444-4444-4444-8444-444444444444"];
  const [first,second,missing] = versions;
  const question = "Compare\n\n" + JSON.stringify({type:"attachment",id:series,version_id:first,artifact_ref:"{{artifact:"+series+"}}"});
  const ordinary = "[data](data.csv:2) [site](https://example.org)";
  const reply = `![one]({{artifact:${first}}) [two]({{artifact:${second}}}) [missing]({{artifact:${missing}}}) ${ordinary}`;
  using db = database(dir);
  db.prepare("UPDATE frame_messages SET msg_json=?").run(message("user",question));
  db.prepare("INSERT INTO frame_messages VALUES (?,2,?), (?,3,?)").run(id,message("assistant",reply),id,message("user","[System] hidden"));
  db.prepare("INSERT INTO artifacts VALUES (?, ?, 'same plot (1).png', 0, 1)").run(series,id);
  mkdirSync(join(dir,"artifacts"));
  const store = openStore();
  for (const [i,version] of versions.entries()) {
    const bytes = Buffer.from(i === 1 ? "second" : "first");
    if (version !== missing) writeFileSync(join(dir,"artifacts",version),bytes);
    db.prepare("INSERT INTO artifact_versions VALUES (?,?,?,?,?,?,1,NULL,NULL)").run(series,version,i+1,bytes.length,checksum(bytes),version);
  }
  createFromData.mockRejectedValueOnce(new Error("before publication"));
  expect((await post()).error).toBeTruthy();
  expect(await post()).toEqual({id,messages:2,archived:3,artifacts:2,missing:1});
  const native = JSON.stringify(saved.slice(0,-1));
  expect(native).toContain("{{artifact:"+first+"}}");
  expect(native).not.toMatch(/\[System\]|artifact_ref/u);
  expect(native).toContain(`[missing]({{artifact:${missing}}}) ${ordinary}`);
  expect(saved.at(-1)).toMatchObject({data:{missingVersions:[missing],unprojected:[{idx:3,content:[{text:"[System] hidden"}]}]}});
  for (const version of [first,second]) {
    const path = join(store.home,"artifact-versions",version,"same plot (1).png");
    const bytes = Buffer.from(version === first ? "first" : "second");
    expect(native).toContain("/artifact-versions/"+version+"/same%20plot%20%281%29.png)");
    expect(readFileSync(path)).toEqual(bytes);
    expect(statSync(path).ino).toBe(statSync(join(store.artifactDirectory,checksum(bytes))).ino);
    expect(statSync(path).mode & 0o222).toBe(0);
    const source = await store.get(id,version);
    expect(source.messages?.map(m => m.text)).toEqual(version === first ? [question,reply] : [reply]);
  }
  expect(existsSync(join(store.home,"artifact-versions",missing))).toBe(false);
});

it("imports completed calls with the original assistant ID and keeps private records out of the parent", async () => {
  const {dir, view, post, saved, stored} = importer();
  const child = "b0033333-1234-4444-8123-444444444444";
  const other = "b0044444-1234-4444-8123-444444444444";
  using db = database(dir);
  db.exec(`
    ALTER TABLE frame_messages ADD COLUMN msg_uuid;
    ALTER TABLE frames ADD COLUMN parent_frame_id;
    CREATE TABLE transcript_annotations(root_frame_id, note);
    CREATE TABLE compaction_archives(frame_id, messages);
    CREATE TABLE oauth_tokens(secret);
    INSERT INTO oauth_tokens VALUES ('unrelated account');
  `);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 1, 'Subtask', 3, 4, 'm', NULL, ?)").run(child,id,id);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 0, 'Other', 3, 4, 'm', NULL, NULL)").run(other,other);
  const uuid = "55555555-1111-4444-8123-444444444444";
  const msg = message("assistant", [
    {type:"thinking",thinking:"private reasoning"}, {type:"text",text:"Answer"},
    {type:"tool_use",id:"call1",name:"python",input:{code:"x=21"}},
  ]);
  const insert = db.prepare("INSERT INTO frame_messages VALUES (?,?,?,?)");
  insert.run(id,2,msg,uuid);
  insert.run(id, 3, message("user", [{ type: "tool_result", tool_use_id: "call1", content: "output" }]), null);
  insert.run(child, 0, message("assistant", "child result"), null);
  insert.run(other, 0, message("assistant", "other conversation"), null);
  db.prepare("INSERT INTO transcript_annotations VALUES (?, 'annotation'), (?, 'unrelated')").run(id, other);
  db.prepare("INSERT INTO compaction_archives VALUES (?, 'previous messages')").run(child);
  expect(await post()).toEqual({id, messages:3, archived:4, artifacts:0, missing:0});
  expect(saved.at(-2)).toMatchObject({type:"agent-preset/selected",data:{agentPreset:"science"}});
  expect(saved.at(-1)).toMatchObject({type:importMarker});
  expect(saved.filter(e=>["assistant/message","tool/call","tool/result"].includes((e as {type:string}).type))).toMatchObject([
    {type:"assistant/message", data:{message:{id:uuid, content:[
      {type:"text",text:"Answer"}, {type:"tool-call",id:"call1",name:"python",arguments:'{"code":"x=21"}'},
    ]}}},
    {type:"tool/call",data:{turn:1,step:1,callId:"call1",name:"python",arguments:'{"code":"x=21"}'}},
    {type:"tool/result",surfaceOp:"append",data:{turn:1,step:1,message:{
      role:"tool",toolCallId:"call1",source:{kind:"tool",callId:"call1"},content:[{type:"text",text:"output"}],
    }}},
  ]);
  expect(JSON.stringify(saved.slice(0,-1))).not.toMatch(/private reasoning|child result|tool_result/u);
  const source = (saved.at(-1) as {data:{sourceEvidence:unknown;unprojected:unknown[]}}).data;
  expect(JSON.stringify(source)).not.toMatch(/unrelated|other conversation/u);
  expect(source.sourceEvidence).toMatchObject({transcript_annotations:[{root_frame_id:id,note:"annotation"}],
    compaction_archives:[{frame_id:child,messages:"previous messages"}]});
  expect(source.unprojected).toContainEqual({frame_id:id,idx:2,content:[{type:"thinking",thinking:"private reasoning"}]});
  expect(stored.get(child)?.events).toContainEqual(expect.objectContaining({type:"assistant/message",
    data:expect.objectContaining({message:expect.objectContaining({content:[{type:"text",text:"child result"}]})})}));
  const activity=await view("claude-activity");
  expect(activity.events).toEqual(expect.arrayContaining([
    expect.objectContaining({frame:id,blocks:[expect.objectContaining({type:"tool_use",input:{code:"x=21"}})]}),
    expect.objectContaining({frame:id,blocks:[expect.objectContaining({type:"tool_result",content:[{type:"text",text:"output"}]})]}),
    expect.objectContaining({frame:child,blocks:[{type:"text",text:"child result"}]}),
  ]));
  expect(JSON.stringify(activity)).not.toContain("private reasoning");
});

it("imports a long native conversation and available binary versions even when a source file is missing", async () => {
  const {dir, openStore, post, view, saved} = importer();
  using db = database(dir);
  const row = db.prepare("INSERT INTO frame_messages VALUES (?,?,?)");
  for (let i = 2; i <= 1001; i++) row.run(id, i, message("assistant", "Message " + i));
  const series = "66666666-1234-4444-8123-444444444444";
  const first = "77777777-1234-4444-8123-444444444444";
  const second = "88888888-1234-4444-8123-444444444444";
  const bytes = Buffer.from([0, 1, 2, 255]);
  row.run(id, 1002, message("user", [{ type: "image", source: { type: "_disk_ref", path: checksum(bytes) + ".png" } }]));
  mkdirSync(join(dir, "artifacts"));
  writeFileSync(join(dir,"artifacts","data"),bytes);
  db.prepare("INSERT INTO artifacts VALUES (?, ?, 'table.npy', 0, 1)").run(series,id);
  db.prepare("INSERT INTO artifact_versions VALUES (?, ?, 1, 4, ?, 'missing', 1, NULL, NULL), (?, ?, 2, 4, ?, 'data', 2, NULL, NULL)")
    .run(series,first,checksum(bytes),series,second,checksum(bytes));
  expect(await post()).toEqual({id,messages:1001,archived:1002,artifacts:1,missing:1});
  const store = openStore();
  expect((await view("imports"))[0].messages.at(-1)?.text).toBe("Message 1001");
  expect((await store.bytes(id,second)).data).toEqual(bytes);
  expect((await view("claude-activity")).images).toEqual([{sha256:checksum(bytes),versionId:second}]);
  expect(saved.at(-1)).toMatchObject({type:importMarker,data:{missingVersions:[first]}});
});


it("probes only for visible, unimported conversations without exposing titles or importing", async () => {
  const {dir, available, post, create, attachSession} = importer();
  expect(await available()).toEqual({available:true});
  expect(create).not.toHaveBeenCalled();
  expect(attachSession).not.toHaveBeenCalled();
  using db = database(dir);
  db.exec("UPDATE frames SET is_hidden = 1");
  expect(await available()).toEqual({available:false});
  db.exec("UPDATE frames SET is_hidden = 0");
  expect(await post()).toMatchObject({id,messages:1});
  expect(await available()).toEqual({available:false});
});

it("does not attach a partially saved root if its source was removed", async () => {
  const {dir,post,interrupt,sessionIds,attachSession}=importer();
  interrupt(2);
  expect((await post()).error).toBeTruthy();
  using db=database(dir);
  db.exec("DELETE FROM frames");
  expect((await post()).error).toBeTruthy();
  expect(sessionIds).toEqual([]);
  expect(attachSession).not.toHaveBeenCalled();
});

it("preserves a portable transcript as read-only native tool-result metadata", async () => {
  const store=new ResearchStore(tempDir());
  const source={id,messages:[{role:"user",text:"portable source",index:0}]};
  const events=[{seq:1,type:"tool/result",data:{meta:{imported:source}}}] as ReviewEvent[];
  const result=await researchResponse(store,new URL("http://local/?view=imports"),"target",async()=>events);
  expect(await result.json()).toEqual([source]);
});

it("silently reports no available conversations without a Claude database", async () => {
  const {dir, available} = importer();
  vi.stubEnv("DSH_SCIENCE_CLAUDE_DIR", join(dir, "missing"));
  expect(await available()).toEqual({available:false});
});

it("projects paired parallel calls, errors and ordered image blocks onto DSH history for the next turn", async () => {
  const {dir, host, saved, post} = importer();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEklEQVQImWP4z8AAQVDqPwMDAEHSBfsYFwTiAAAAAElFTkSuQmCC", "base64");
  const folder = join(dir,"tool-results",id,"images");
  mkdirSync(folder,{recursive:true});
  writeFileSync(join(folder,"image.png"),png);
  const image = {type:"image",source:{type:"_disk_ref",path:"image.png"}};
  const inline = {type:"image",source:{type:"base64",media_type:"image/png",data:png.toString("base64")}};
  const attachment = {attachmentId:"sha256:"+checksum(png),mediaType:"image/png",bytes:png.length,width:3,height:2};
  host.attachments = { async saveImage({data,mediaType}) {
    expect(data).toEqual(png);
    expect(mediaType).toBe("image/png");
    return attachment;
  } };
  using db = database(dir);
  db.exec("DELETE FROM frame_messages");
  const rows = [
    {role:"user", _ts:20, content:[{type:"text",text:"before"}, image, {type:"text",text:"after"},
      {type:"text",text:"hidden",_harness_notice:true}]},
    {role:"assistant", _ts:30, content:["a","b","unanswered"].map(key => ({type:"tool_use",id:key,name:"plot",input:{key}}))},
    {role:"user", _ts:40, content:[
      {type:"tool_result",tool_use_id:"b",content:"failed",is_error:true},
      {type:"tool_result",tool_use_id:"a",content:[{type:"text",text:"done"},inline]},
      {type:"tool_result",tool_use_id:"orphan",content:"unrelated"},
    ]},
    {role:"assistant",content:"finished"},
    {role:"user", _harness_notice:true,content:["private",inline]},
  ];
  rows.forEach((row,i) => db.prepare("INSERT INTO frame_messages VALUES (?,?,?)").run(id,i,JSON.stringify(row)));
  expect(await post()).toMatchObject({messages:5,archived:5});
  const { events } = checkSessionLog(SessionId(id), undefined, saved as SessionEvent[], undefined, "snapshot");
  expect(interruptedTurnClosers(events)).toEqual([]);
  expect(events.filter(e => e.type === "tool/call").map(e => e.data.callId)).toEqual(["a","b"]);
  const surface = events.filter(e => e.surfaceOp === "append");
  expect(surface.map(e => e.time)).toEqual([20,20,30,40,40,40]);
  expect(surface[0]).toMatchObject({type:"system/message",data:{turn:1,step:1,
    message:{role:"system",content:[],source:{kind:"system-prompt"}}}});
  expect(surface.map(e => deriveEventMessage(e))).toMatchObject([
    null,
    {role:"user",content:[{type:"text",text:"before"},{type:"image",attachment},{type:"text",text:"after"}]},
    {role:"assistant",content:[{type:"tool-call",id:"a",arguments:'{"key":"a"}'},{type:"tool-call",id:"b",arguments:'{"key":"b"}'}]},
    {role:"tool",toolCallId:"b",isError:true,content:[{type:"text",text:"failed"}]},
    {role:"tool",toolCallId:"a",content:[{type:"text",text:"done"},{type:"image",attachment}]},
    {role:"assistant",content:[{type:"text",text:"finished"}]},
  ]);
});

const child = "bbbb1111-1111-4111-8111-111111111111", grandchild = "cccc1111-1111-4111-8111-111111111111";
function tree() {
  const io = importer();
  using db = database(io.dir);
  db.exec("ALTER TABLE frames ADD COLUMN parent_frame_id");
  for (const [key,parent] of [[child,id], [grandchild,child]]) {
    db.prepare("INSERT INTO frames VALUES (?,?,'agent',1,'Subtask',3,4,'m',NULL,?)").run(key,id,parent);
    db.prepare("INSERT INTO frame_messages VALUES (?,0,?)").run(key,message("user","child only"));
  }
  return io;
}

it("publishes only the root after children complete, without replaying a completed grandchild", async () => {
  const {create, dispose, saved, post, sessionIds, attachSession, stored, resume} = tree();
  create.mockRejectedValueOnce(new Error("before creating child"));
  expect((await post()).error).toBeTruthy();
  expect(stored.size).toBe(0);
  dispose.mockRejectedValueOnce(new Error("after storing grandchild"));
  expect((await post()).error).toBeTruthy();
  expect(attachSession).not.toHaveBeenCalled();
  expect(saved).toEqual([]);
  const log=stored.get(grandchild)!;
  log.events.push({type:"session/title",seq:log.events.length,time:12,data:{title:"Later title",messageSeqs:[],source:{kind:"user"}}});
  const before=structuredClone(log);
  expect(await post()).toMatchObject({id,messages:1});
  expect(stored.get(grandchild)).toEqual(before);
  expect(resume).not.toHaveBeenCalled();
  expect(create.mock.calls.map(([key])=>key)).toEqual([grandchild,grandchild,child,id]);
  expect(sessionIds).toEqual([id]);
  expect(JSON.stringify(saved)).not.toContain("child only");
  const catalog = (childId:string) => expect.objectContaining({type:"subagent/catalog",data:expect.objectContaining({childId,mode:"one-shot"})});
  expect(saved).toContainEqual(catalog(child));
  expect(stored.get(child)).toMatchObject({header:{parentSession:id,origin:"subagent",delegationDepth:1},
    events:expect.arrayContaining([catalog(grandchild),expect.objectContaining({type:"subagent/descriptor",
      data:expect.objectContaining({mode:"one-shot"})})])});
  expect(log).toMatchObject({header:{parentSession:child,origin:"subagent",delegationDepth:2},
    events:expect.arrayContaining([expect.objectContaining({type:"user/message",data:expect.objectContaining({content:[{type:"text",text:"child only"}]})})])});
});

it("rejects changed child history, wrong depth and incomplete records before publishing the root", async () => {
  const io=tree();
  io.dispose.mockRejectedValueOnce(new Error("interrupted"));
  expect((await io.post()).error).toBeTruthy();
  const {header, events}=io.stored.get(grandchild)!;
  header.delegationDepth=3;
  expect((await io.post()).error).toMatch(/different parent/u);
  header.delegationDepth=2;
  using db=database(io.dir);
  db.prepare("UPDATE frame_messages SET msg_json=? WHERE frame_id=?").run(message("user","edited"),grandchild);
  expect((await io.post()).error).toMatch(/differs/u);
  db.prepare("UPDATE frame_messages SET msg_json=? WHERE frame_id=?").run(message("user","child only"),grandchild);
  events.at(-2)!.data={inherited:true};
  expect((await io.post()).error).toMatch(/differs/u);
  events.splice(-2);
  const before=events.slice();
  expect((await io.post()).error).toMatch(/differs/u);
  expect(events).toEqual(before);
  expect(io.createFromData).toHaveBeenCalledOnce();
  expect(io.resume).not.toHaveBeenCalled();
  expect(io.attachSession).not.toHaveBeenCalled();
});

it("does not restart a stored child when DSH already has its title", async () => {
  const io=tree();
  io.dispose.mockRejectedValueOnce(new Error("interrupted"));
  expect((await io.post()).error).toBeTruthy();
  const log=io.stored.get(grandchild)!;
  log.events.pop();
  io.host.sessionProjections.getProjectionsFromCache=()=>({values:{title:"Subtask"}});
  expect(await io.post()).toMatchObject({id,messages:1});
  expect(io.resume).not.toHaveBeenCalled();
  expect(io.sessionIds).toEqual([id]);
});
