import { existsSync, mkdirSync, mkdtempDisposableSync, writeFileSync } from "node:fs";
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
  return {post, listed, saved, text, sessionIds, attachSession, append, create, handle, open:backend.open};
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
  expect(await post()).toEqual({id, messages:2, artifacts:1});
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
