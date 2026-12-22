import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { checksum } from "../src/capsule";
import { tempDir } from "./temp-dir";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { checkSessionLog, deriveEventMessage, interruptedTurnClosers, SessionId, type SessionEvent } from "@deepseek-ai/dsh-session";
import { afterEach, expect, it, vi } from "vitest";
import { conversationImport, type ImportHost } from "../src/conversation-import";
import { ResearchStore } from "../src/research";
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
      CREATE TABLE frames(id, root_frame_id, conversation_type, is_hidden, name, created_at, updated_at, model);
      CREATE TABLE frame_messages(frame_id, idx, msg_json);
      CREATE TABLE artifacts(id, root_frame_id, filename, is_ephemeral, created_at);
      CREATE TABLE artifact_versions(artifact_id, id, version_number, size_bytes, checksum, storage_path, created_at, language, extracted_code);
    `);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 0, 'Title', 1, 2, NULL)").run(id, id);
  db.prepare("INSERT INTO frame_messages VALUES (?, 1, ?)").run(id, message("user", text));
  return dir;
}
afterEach(() => vi.unstubAllEnvs());

function importer(mode = "sessionData") {
  const text = "a".repeat(32_768) + "末尾🌱";
  const root = fixture(text);
  vi.stubEnv("DSH_SCIENCE_CLAUDE_DIR", root);
  const sessionIds: string[] = [];
  const attachSession = vi.fn(async (value: string) => { sessionIds.push(value); });
  const workspace = { id:"work", title:"Project", path:root, sessionIds, attachSession };
  const saved: unknown[] = [];
  const append = vi.fn(async (events: readonly unknown[]) => { saved.push(...events); });
  const interrupt = (count: number) => append.mockImplementationOnce(async events => {
    saved.push(...events.slice(0, count));
    throw new Error("write failed");
  });
  const handle = { append, flush:vi.fn(), close:vi.fn(), read:async () => ({events:saved.slice()}) };
  let storedId: string | undefined;
  const create = vi.fn(async (header: unknown) => {
    storedId = (header as {id:string}).id;
    return handle;
  });
  const host: ImportHost = {
    sessionData: mode === "sessionData" ? {
      async create(sessionId, _meta, { seed }) {
        const data = await create({id:sessionId});
        await data.append(seed);
        return data;
      },
    } : undefined,
    sessions: { prepare: sessionId => ({ header:{id:sessionId} }) },
    workspaceRegistry: { list: () => [workspace] },
  };
  const backend = {
    stat: async (key: string) => storedId === key ? {header:{cwd:root},eventCount:saved.length} : undefined,
    create, open:vi.fn(async () => handle),
  };
  // Recreate the importer and store to exercise retries after a restart.
  const openStore = () => new ResearchStore(join(root, "state"));
  const run = async (query = "", payload?: unknown) => {
    const handler = conversationImport(host, () => backend, openStore());
    const request = new Request("http://local/" + query, { method: payload ? "POST" : "GET" });
    return (await handler(request, payload)).json();
  };
  const post = async () => (await run("", { workspace: "work", sessions: [id] })).results[0];
  const listed = async () => (await run()).conversations.find((c: { id: string }) => c.id === id)?.imported;
  const available = () => run("?availability=true&includeHidden=true");
  return {
    dir: root, openStore, interrupt, post, listed, available, saved, text, sessionIds,
    attachSession, append, create, handle, open: backend.open, host,
  };
}

for (const mode of ["sessionData", "sessionPersistence"]) {
  it(`retains full messages and retries only attachment with ${mode}`, async () => {
    const io = importer(mode);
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
    expect(io.create).toHaveBeenCalledWith({id});
    expect(io.open).not.toHaveBeenCalled();
    expect(io.append).toHaveBeenCalledOnce();
    expect(io.append.mock.calls[0][0]).toContainEqual(expect.objectContaining({
      type:"user/message", data:expect.objectContaining({content:[{type:"text",text:io.text}]}),
    }));
    const store = io.openStore();
    expect((await store.imported(id))[0].messages[0].text).toBe(io.text);
  });

  it.each([0,4])(`resumes ${mode} after only %i events were stored`, async count => {
    const io = importer(mode);
    io.interrupt(count);
    expect((await io.post()).error).toBeTruthy();
    expect(io.attachSession).not.toHaveBeenCalled();
    expect(await io.listed()).toBe(false);
    expect(await io.post()).toEqual({id, existing:false});
    expect(io.saved).toEqual(io.append.mock.calls[0][0]);
    expect(io.open).toHaveBeenCalledWith(id,"write");
    expect(io.create).toHaveBeenCalledOnce();
    expect(io.attachSession).toHaveBeenCalledOnce();
    expect(await io.listed()).toBe(true);
  });
}

it("resumes an interrupted write after the source leaves the catalog", async () => {
  const {dir, post, listed, saved, append, sessionIds, interrupt} = importer();
  interrupt(2);
  expect((await post()).error).toBeTruthy();
  using db = database(dir);
  db.exec("UPDATE frames SET is_hidden = 1");
  expect(await listed()).toBe(false);
  expect(await post()).toEqual({id, existing:false});
  expect(saved).toEqual(append.mock.calls[0][0]);
  expect(sessionIds).toEqual([id]);
  expect(await listed()).toBeUndefined();
});

it("retries a failed flush without duplicating an already written conversation", async () => {
  const {post, listed, handle, sessionIds, append, attachSession} = importer();
  handle.flush.mockRejectedValueOnce(new Error("flush failed"));
  expect((await post()).error).toBeTruthy();
  sessionIds.push(id);
  expect(await listed()).toBe(false);
  expect(await post()).toEqual({id, existing:true});
  expect(handle.flush).toHaveBeenCalledTimes(2);
  expect(append).toHaveBeenCalledOnce();
  expect(attachSession).not.toHaveBeenCalled();
  expect(await listed()).toBe(true);
});

it("does not attach or modify a conflicting session during recovery", async () => {
  const {post, saved, append, attachSession} = importer("sessionPersistence");
  append.mockRejectedValueOnce(new Error("write failed"));
  expect((await post()).error).toBeTruthy();
  saved.push({type:"user/message",data:{content:[]}});
  expect((await post()).error).toBeTruthy();
  expect(attachSession).not.toHaveBeenCalled();
  expect(append).toHaveBeenCalledOnce();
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

it("imports completed calls with the original assistant ID and keeps private records out of the parent", async () => {
  const {dir, openStore, post, saved} = importer();
  const child = "b0033333-1234-4444-8123-444444444444";
  const other = "b0044444-1234-4444-8123-444444444444";
  using db = database(dir);
  db.exec(`
    ALTER TABLE frame_messages ADD COLUMN msg_uuid;
    CREATE TABLE transcript_annotations(root_frame_id, note);
    CREATE TABLE compaction_archives(frame_id, messages);
    CREATE TABLE oauth_tokens(secret);
    INSERT INTO oauth_tokens VALUES ('unrelated account');
  `);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 1, 'Subtask', 3, 4, 'm')").run(child,id);
  db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 0, 'Other', 3, 4, 'm')").run(other,other);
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
  expect(saved.at(-1)).toMatchObject({type:"agent-preset/selected",data:{agentPreset:"science"}});
  expect(saved.slice(4,7)).toMatchObject([
    {type:"assistant/message", data:{message:{id:uuid, content:[
      {type:"text",text:"Answer"}, {type:"tool-call",id:"call1",name:"python",arguments:'{"code":"x=21"}'},
    ]}}},
    {type:"tool/call",data:{turn:1,step:1,callId:"call1",name:"python",arguments:'{"code":"x=21"}'}},
    {type:"tool/result",surfaceOp:"append",data:{turn:1,step:1,message:{
      role:"tool",toolCallId:"call1",source:{kind:"tool",callId:"call1"},content:[{type:"text",text:"output"}],
    }}},
  ]);
  expect(JSON.stringify(saved)).not.toMatch(/private reasoning|child result|tool_result/u);
  const store = openStore();
  const raw = JSON.stringify(store.importArchive(id));
  expect(raw).not.toMatch(/unrelated|other conversation/u);
  const archive = JSON.parse(raw);
  expect(archive.frame_messages).toContainEqual({frame_id:id,idx:2,msg_json:msg,msg_uuid:uuid});
  expect(archive.transcript_annotations).toEqual([{root_frame_id:id,note:"annotation"}]);
  expect(archive.compaction_archives).toEqual([{frame_id:child,messages:"previous messages"}]);
  const activity = await store.claudeActivity(id);
  expect(activity.events).toMatchObject([
    {frame:id, index:2, blocks:[{type:"tool_use",input:{code:"x=21"}}]},
    {frame:id, index:3, blocks:[{type:"tool_result",content:"output"}]},
    {frame:child, index:0, blocks:[{type:"text",text:"child result"}]},
  ]);
  expect(JSON.stringify(activity)).not.toContain("private reasoning");
});

it("imports a long native conversation and available binary versions even when a source file is missing", async () => {
  const {dir, openStore, post} = importer();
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
  expect((await store.imported(id))[0].messages.at(-1)?.text).toBe("Message 1001");
  expect((await store.bytes(id,second)).data).toEqual(bytes);
  expect((await store.claudeActivity(id)).images).toEqual([{sha256:checksum(bytes),versionId:second}]);
  expect(store.importArchive(id)).toMatchObject({missingVersions:[first]});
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
  expect(surface.map(e => e.time)).toEqual([20,30,40,40,40]);
  expect(surface.map(e => deriveEventMessage(e))).toMatchObject([
    {role:"user",content:[{type:"text",text:"before"},{type:"image",attachment},{type:"text",text:"after"}]},
    {role:"assistant",content:[{type:"tool-call",id:"a",arguments:'{"key":"a"}'},{type:"tool-call",id:"b",arguments:'{"key":"b"}'}]},
    {role:"tool",toolCallId:"b",isError:true,content:[{type:"text",text:"failed"}]},
    {role:"tool",toolCallId:"a",content:[{type:"text",text:"done"},{type:"image",attachment}]},
    {role:"assistant",content:[{type:"text",text:"finished"}]},
  ]);
});

it("resumes a child import from the root journal and keeps nested sessions out of the parent's model history", async () => {
  const {dir, host, saved, post, sessionIds, attachSession} = importer();
  const child = "bbbb1111-1111-4111-8111-111111111111", grandchild = "cccc1111-1111-4111-8111-111111111111";
  using db = database(dir);
  db.exec("ALTER TABLE frames ADD COLUMN parent_frame_id");
  for (const [key,parent] of [[child,id], [grandchild,child]]) {
    db.prepare("INSERT INTO frames VALUES (?,?,'agent',1,'Subtask',3,4,'m',?)").run(key,id,parent);
    db.prepare("INSERT INTO frame_messages VALUES (?,0,?)").run(key,message("user","child only"));
  }
  const create = host.sessionData!.create.bind(host.sessionData);
  const children = new Map<string, unknown>();
  let fail = true;
  host.sessionData!.create = async (key,meta,{seed}) => {
    if (key === id) return create(key,meta,{seed});
    if (fail) { fail = false; throw new Error("interrupted before creating child"); }
    children.set(key, {meta,seed});
    return {flush:vi.fn(),close:vi.fn()};
  };
  expect((await post()).error).toBeTruthy();
  expect(attachSession).not.toHaveBeenCalled();
  db.exec("DELETE FROM frames");
  expect(await post()).toEqual({id,existing:false});
  expect(sessionIds).toEqual([id]);
  expect(JSON.stringify(saved)).not.toContain("child only");
  const catalog = (childId:string) => expect.objectContaining({type:"subagent/catalog",data:expect.objectContaining({childId,mode:"one-shot"})});
  expect(saved).toContainEqual(catalog(child));
  expect(children.get(child)).toMatchObject({meta:{parentSession:id,origin:"subagent",delegationDepth:1},
    seed:expect.arrayContaining([catalog(grandchild),expect.objectContaining({type:"subagent/descriptor",
      data:expect.objectContaining({mode:"one-shot"})})])});
  expect(children.get(grandchild)).toMatchObject({meta:{parentSession:child,origin:"subagent",delegationDepth:2},
    seed:expect.arrayContaining([expect.objectContaining({type:"user/message",data:expect.objectContaining({content:[{type:"text",text:"child only"}]})})])});
});
