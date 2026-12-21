import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { checksum } from "../src/capsule";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it, vi } from "vitest";
import { conversationImport } from "../src/conversation-import";
import { ResearchStore } from "../src/research";
import { exportClaudeSession } from "../tools/export-claude-science.mjs";

const id = "aaa11111-1111-4111-8111-111111111111";
function fixture(root: string, text: string) {
  const db = new DatabaseSync(join(root, "operon-cli.db"));
  try {
    db.exec(`
      CREATE TABLE frames(id, root_frame_id, conversation_type, is_hidden, name, created_at, updated_at, model);
      CREATE TABLE frame_messages(frame_id, idx, msg_json);
      CREATE TABLE artifacts(id, root_frame_id, filename, is_ephemeral, created_at);
      CREATE TABLE artifact_versions(artifact_id, id, version_number, size_bytes, checksum, storage_path, created_at, language, extracted_code);
    `);
    db.prepare("INSERT INTO frames VALUES (?, ?, 'agent', 0, 'Title', 1, 2, NULL)").run(id, id);
    db.prepare("INSERT INTO frame_messages VALUES (?, 1, ?)").run(id, JSON.stringify({role:"user",content:text}));
  } finally { db.close(); }
}
afterEach(() => vi.unstubAllEnvs());

function importer(root: string, mode: string) {
  const text = "a".repeat(32_768) + "末尾🌱";
  fixture(root, text);
  vi.stubEnv("DSH_SCIENCE_CLAUDE_DIR", root);
  const sessionIds: string[] = [];
  const attachSession = vi.fn(async (value: string) => { sessionIds.push(value); });
  const workspace = { id:"work", title:"Project", path:root, sessionIds, attachSession };
  const saved: unknown[] = [];
  const append = vi.fn(async (events: readonly unknown[]) => { saved.push(...events); });
  const handle = { append, flush:vi.fn(), close:vi.fn(), read:async () => ({events:saved.slice()}) };
  let storedId: string | undefined;
  const create = vi.fn(async (header: unknown) => {
    storedId = (header as {id:string}).id;
    return handle;
  });
  const host = {
    sessionData: mode === "sessionData" ? {
      async create(sessionId: string, _meta: unknown, {seed}: {seed: readonly unknown[]}) {
        const data = await create({id:sessionId});
        await data.append(seed);
        return data;
      },
    } : undefined,
    sessions: { prepare: (sessionId: string) => {
      const events: unknown[] = [];
      return { header:{id:sessionId}, append(type: string, data: unknown) { events.push({type, data}); }, snapshotEvents: () => events };
    } },
    workspaceRegistry: { list: () => [workspace] },
  };
  const backend = {
    stat: async (key: string) => storedId === key ? {header:{cwd:root},eventCount:saved.length} : undefined,
    create, open:vi.fn(async () => handle),
  };
  // Recreate the importer and store to exercise retries after a restart.
  const run = () => conversationImport(host, () => backend, new ResearchStore(join(root, "state")));
  const post = async () => {
    const response = await run()(new Request("http://local/", {method:"POST"}), { workspace:"work", sessions:[id] });
    return (await response.json()).results[0];
  };
  const listed = async () => {
    const response = await run()(new Request("http://local/"));
    return (await response.json()).conversations.find((c: {id:string}) => c.id === id)?.imported;
  };
  const available = () => run()(new Request("http://local/?availability=true&includeHidden=true")).then(r => r.json());
  return {post, listed, available, saved, text, sessionIds, attachSession, append, create, handle, open:backend.open};
}

for (const mode of ["sessionData", "sessionPersistence"]) {
  it(`retains full messages and retries only attachment with ${mode}`, async () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-import-"));
    const {post, listed, text, sessionIds, attachSession, append, create, open} = importer(dir.path,mode);
    attachSession.mockRejectedValueOnce(new Error("failed to attach"));
    expect((await post()).error).toBeTruthy();
    expect(attachSession).toHaveBeenCalledOnce();
    expect(await listed()).toBe(false);
    expect(await post()).toEqual({id, existing:false});
    expect(attachSession).toHaveBeenCalledTimes(2);
    expect(sessionIds).toEqual([id]);
    expect(await listed()).toBe(true);
    expect((await post()).existing).toBe(true);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith({id});
    expect(open).not.toHaveBeenCalled();
    expect(append).toHaveBeenCalledOnce();
    expect(append.mock.calls[0][0]).toContainEqual(expect.objectContaining({
      type:"user/message", data:expect.objectContaining({content:[{type:"text",text}]}),
    }));
    const store = new ResearchStore(join(dir.path, "state"));
    expect((await store.imported(id))[0].messages[0].text).toBe(text);
  });

  it.each([0,4])(`resumes ${mode} after only %i events were stored`, async count => {
    using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-write-"));
    const {post, listed, saved, append, attachSession, create, open} = importer(dir.path,mode);
    append.mockImplementationOnce(async events => {
      saved.push(...events.slice(0,count));
      throw new Error("write failed");
    });
    expect((await post()).error).toBeTruthy();
    expect(attachSession).not.toHaveBeenCalled();
    expect(await listed()).toBe(false);
    expect(await post()).toEqual({id, existing:false});
    expect(saved).toEqual(append.mock.calls[0][0]);
    expect(open).toHaveBeenCalledWith(id,"write");
    expect(create).toHaveBeenCalledOnce();
    expect(attachSession).toHaveBeenCalledOnce();
    expect(await listed()).toBe(true);
  });
}

it("resumes an interrupted write after the source leaves the catalog", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-hidden-"));
  const {post, listed, saved, append, sessionIds} = importer(dir.path,"sessionData");
  append.mockImplementationOnce(async events => {
    saved.push(...events.slice(0, 2));
    throw new Error("write failed");
  });
  expect((await post()).error).toBeTruthy();
  using db = new DatabaseSync(join(dir.path, "operon-cli.db"));
  db.exec("UPDATE frames SET is_hidden = 1");
  expect(await listed()).toBe(false);
  expect(await post()).toEqual({id, existing:false});
  expect(saved).toEqual(append.mock.calls[0][0]);
  expect(sessionIds).toEqual([id]);
  expect(await listed()).toBeUndefined();
});

it("retries a failed flush without duplicating an already written conversation", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-flush-"));
  const {post, listed, handle, sessionIds, append, attachSession} = importer(dir.path,"sessionData");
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
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-conflict-"));
  const {post, saved, append, attachSession} = importer(dir.path,"sessionPersistence");
  append.mockRejectedValueOnce(new Error("write failed"));
  expect((await post()).error).toBeTruthy();
  saved.push({type:"user/message",data:{content:[]}});
  expect((await post()).error).toBeTruthy();
  expect(attachSession).not.toHaveBeenCalled();
  expect(append).toHaveBeenCalledOnce();
});

it("never silently filters out an oversized source row", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-limit-"));
  fixture(dir.path, "x".repeat(1_048_577));
  const output = join(dir.path, "output");
  await expect(exportClaudeSession({"data-dir":dir.path, session:id, output})).rejects.toThrow(/message.*limit/i);
  expect(existsSync(output)).toBe(false);
});

it("imports original bytes and ordered messages directly and through the portable export", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-asset-"));
  const {post, text, saved} = importer(dir.path,"sessionData");
  const version = "22222222-2222-4222-8222-222222222222";
  const series = "33333333-3333-4333-8333-333333333333";
  const data = Buffer.from("n\n18\n");
  mkdirSync(join(dir.path, "artifacts"));
  const file = join(dir.path, "artifacts", "stored");
  writeFileSync(file, Buffer.alloc(data.length));
  using db = new DatabaseSync(join(dir.path, "operon-cli.db"));
  db.prepare("INSERT INTO artifacts VALUES (?, ?, 'table.csv', 0, 1)").run(series, id);
  db.prepare("INSERT INTO artifact_versions VALUES (?, ?, 1, ?, ?, 'stored', 1, NULL, NULL)")
    .run(series, version, data.length, checksum(data));
  db.prepare("INSERT INTO frame_messages VALUES (?, 0, ?)").run(id, JSON.stringify({role:"user",content:"first"}));
  expect((await post()).error).toMatch(/checksum mismatch/);
  const store = new ResearchStore(join(dir.path, "state"));
  expect(await store.versions(id)).toEqual([]);
  writeFileSync(file, data);
  expect(await post()).toEqual({id, messages:2, archived:2, artifacts:1, missing:0});
  const messages = saved.filter(e => (e as {type:string}).type === "user/message");
  expect(messages).toMatchObject(["first",text].map(text => ({data:{content:[{text}]}})));
  const output = join(dir.path, "portable");
  await exportClaudeSession({"data-dir":dir.path, session:id, output});
  await store.importClaude("copy", dir.path, "portable/claude-science.json");
  for (const session of [id, "copy"]) {
    const asset = await store.bytes(session, version);
    expect(asset.data).toEqual(data);
    expect(asset.record.origin).toEqual({provider:"claude-science", session:id, seriesId:series, versionNumber:1});
  }
});

it("keeps raw messages, delegated work and annotations scoped to one session without replaying them", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-archive-"));
  const {post,saved} = importer(dir.path,"sessionData");
  const child = "b0033333-1234-4444-8123-444444444444";
  const other = "b0044444-1234-4444-8123-444444444444";
  using db = new DatabaseSync(join(dir.path, "operon-cli.db"));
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
  const msg = JSON.stringify({role:"assistant",content:[
    {type:"thinking",thinking:"private reasoning"}, {type:"text",text:"Answer"},
    {type:"tool_use",id:"call1",name:"python",input:{code:"x=21"}},
  ]});
  const insert = db.prepare("INSERT INTO frame_messages VALUES (?,?,?,?)");
  insert.run(id,2,msg,uuid);
  insert.run(id,3,JSON.stringify({role:"user",content:[{type:"tool_result",tool_use_id:"call1",content:"output"}]}),null);
  insert.run(child,0,JSON.stringify({role:"assistant",content:"child result"}),null);
  insert.run(other,0,JSON.stringify({role:"assistant",content:"other conversation"}),null);
  db.prepare("INSERT INTO transcript_annotations VALUES (?, 'annotation'), (?, 'unrelated')").run(id, other);
  db.prepare("INSERT INTO compaction_archives VALUES (?, 'previous messages')").run(child);
  expect(await post()).toEqual({id, messages:2, archived:4, artifacts:0, missing:0});
  expect(saved.at(-1)).toMatchObject({type:"agent-preset/selected",data:{agentPreset:"science"}});
  expect(saved).toContainEqual(expect.objectContaining({type:"assistant/message",data:expect.objectContaining({
    message:expect.objectContaining({id:uuid, content:[{type:"text",text:"Answer"}]}),
  })}));
  expect(JSON.stringify(saved)).not.toMatch(/private reasoning|x=21|child result|tool_result/u);
  const store = new ResearchStore(join(dir.path,"state"));
  const raw = readFileSync(join(store.root(id),"claude-science.json"),"utf8");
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
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-long-"));
  const {post} = importer(dir.path,"sessionData");
  using db = new DatabaseSync(join(dir.path, "operon-cli.db"));
  const row = db.prepare("INSERT INTO frame_messages VALUES (?,?,?)");
  for (let i=2; i<=1001; i++) row.run(id,i,JSON.stringify({role:"assistant",content:"Message " + i}));
  const series = "66666666-1234-4444-8123-444444444444";
  const first = "77777777-1234-4444-8123-444444444444";
  const second = "88888888-1234-4444-8123-444444444444";
  const bytes = Buffer.from([0, 1, 2, 255]);
  row.run(id,1002,JSON.stringify({role:"user",content:[{type:"image",source:{type:"_disk_ref",path:checksum(bytes) + ".png"}}]}));
  mkdirSync(join(dir.path, "artifacts"));
  writeFileSync(join(dir.path,"artifacts","data"),bytes);
  db.prepare("INSERT INTO artifacts VALUES (?, ?, 'table.npy', 0, 1)").run(series,id);
  db.prepare("INSERT INTO artifact_versions VALUES (?, ?, 1, 4, ?, 'missing', 1, NULL, NULL), (?, ?, 2, 4, ?, 'data', 2, NULL, NULL)")
    .run(series,first,checksum(bytes),series,second,checksum(bytes));
  expect(await post()).toEqual({id,messages:1001,archived:1002,artifacts:1,missing:1});
  const store = new ResearchStore(join(dir.path,"state"));
  expect((await store.imported(id))[0].messages.at(-1)?.text).toBe("Message 1001");
  expect((await store.bytes(id,second)).data).toEqual(bytes);
  expect((await store.claudeActivity(id)).images).toEqual([{sha256:checksum(bytes),versionId:second}]);
  expect(JSON.parse(readFileSync(join(store.root(id),"claude-science.json"),"utf8")).missingVersions).toEqual([first]);
});


it("probes only for visible, unimported conversations without exposing titles or importing", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-availability-"));
  const {available, post, create, attachSession} = importer(dir.path,"sessionData");
  expect(await available()).toEqual({available:true});
  expect(create).not.toHaveBeenCalled();
  expect(attachSession).not.toHaveBeenCalled();
  using db = new DatabaseSync(join(dir.path, "operon-cli.db"));
  db.exec("UPDATE frames SET is_hidden = 1");
  expect(await available()).toEqual({available:false});
  db.exec("UPDATE frames SET is_hidden = 0");
  expect(await post()).toMatchObject({id,messages:1});
  expect(await available()).toEqual({available:false});
});

it("silently reports no available conversations without a Claude database", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "conversation-availability-missing-"));
  const {available} = importer(dir.path,"sessionData");
  vi.stubEnv("DSH_SCIENCE_CLAUDE_DIR", join(dir.path, "missing"));
  expect(await available()).toEqual({available:false});
});
