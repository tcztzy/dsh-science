import { spawnLocal } from "../src/subprocess.js";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { tempDir } from "./temp-dir";
import { pngBase64 as png } from "./figure-fixtures";
import { expect, it, onTestFinished, vi } from "vitest";
import { kernelTools, type Call, type KernelContext, type Session } from "../src/kernel-tools";
import { ResearchStore, researchResponse, type Language } from "../src/research";

const prepared = process.env.DSH_KERNEL_TEST_PROJECT;
function call(session: Session, signal = new AbortController().signal) {
  return { agent: { session }, signal };
}

function kernel(ctx: KernelContext, store = new ResearchStore(tempDir()), language: Language = "python") {
  const { tools, close } = kernelTools(ctx, store);
  onTestFinished(close);
  const tool = tools.find(t => t.name === language)!;
  type Options = Partial<Omit<Parameters<typeof tool.execute>[0], "code" | "human_description">>;
  const notebook=language+"-test-"+crypto.randomUUID()+".ipynb";
  const run = async (context: Call, human_description: string, code: string, options?: Options) => {
    const value = await tool.execute({ code, human_description, notebook, ...options }, context);
    // DSH validates the raw tool result before rendering it, including optional artifact fields.
    expect(JSON.parse(JSON.stringify(value))).toStrictEqual(value);
    return value;
  };
  return { run, close };
}

function setup(store?: ResearchStore, language?: Language) {
  const policies: string[] = [];
  let mode: "workspace-write" | "read-only" = "workspace-write";
  const ctx: KernelContext = {
    on: vi.fn(),
    get: ((name: string) => name === "attachments" ? { saveImage: async ({ data }: { data: Uint8Array }) => {
      expect(Buffer.from(data).subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      return { attachmentId: "fixture", bytes: data.length, mediaType: "image/png", width: 1, height: 1 };
    } } : undefined) as KernelContext["get"],
    sandboxPolicy: { resolve: ({ session }) => ({ mode, workspaceRoot: session.header!.cwd! }) },
    sandbox: { confine: async (argv, policy) => { policies.push(policy.mode); return { argv }; } },
    subprocess: { spawn: spawnLocal },
  };
  return { ...kernel(ctx, store, language), policies, restrict: () => { mode = "read-only"; } };
}

for (const [name, init, read, fail] of [
  ["python", "x = 20", "print(x + 22)", "raise ValueError('example')"],
  ["r", "x <- 20", "cat(x + 22)", "stop('example')"],
] as const) {
  it.skipIf(!prepared)(`${name} retains language and session state, but not after policy changes`, async () => {
    const cwd = prepared!;
    const store = new ResearchStore(tempDir());
    const k = setup(store, name);
    const session: Session = { id: "fixture", header: { cwd } };
    const evaluate = (code: string, s = session, working_dir?: string) =>
      k.run(call(s), "Evaluate test cell", code, { working_dir });
    await evaluate(init);
    expect((await evaluate(read)).text).toBe("42");
    const runtime = await evaluate(name === "python"
      ? "import sys; print(sys.prefix)"
      : 'cat(R.home(), "\n", .libPaths()[1], sep="")');
    if (name === "python") expect(runtime.text).toMatch(/\.pixi\/envs\/default|\.venv/u);
    else {
      expect(runtime.text).toContain(process.env.UVR_R_INSTALL_DIR!);
      expect(runtime.text).toMatch(/\.uvr\/library/u);
    }
    expect(k.policies).toEqual(["workspace-write"]);
    await expect(evaluate(fail)).rejects.toThrow("example");
    expect((await evaluate(read)).text).toBe("42");
    await expect(evaluate(read, { id: "other", header: { cwd } })).rejects.toThrow();
    await expect(evaluate(read, session, "..")).rejects.toThrow("inside");
    await mkdir(join(cwd, "subdir"), { recursive: true });
    const wd = name === "python" ? "import os; print(os.getcwd())" : "cat(getwd())";
    expect((await evaluate(wd, session, "subdir")).text).toMatch(/\/subdir$/);
    expect((await evaluate(wd)).text).toMatch(/\/subdir$/);
    const image = await evaluate(name === "python"
      ? `from IPython.display import Image, display; import base64; print("threshold=0.327 fixed"); display(Image(data=base64.b64decode("${png}")))`
      : `IRdisplay::display_png(data = jsonlite::base64_dec("${png}"))`);
    expect(image.image?.attachmentId).toBe("fixture");
    expect(image.environment).toMatch(/pixi.lock SHA-256 [a-f0-9]{64}/u);
    if (name === "r") expect(image.environment).toMatch(/uvr.lock SHA-256 [a-f0-9]{64}/u);
    else {
      const figure = image.artifacts![0]!;
      const draft = await store.writeVersion("fixture", { path:"paper.md",title:"Paper",bytes:Buffer.from("Threshold was 0.500.") });
      await store.queueClaimReview("fixture",draft.id,[{ label:"Threshold",evidence_version:figure.id,
        before:"Threshold was ",after:".", measure:{ type:"cell_output",before:"threshold=",after:" fixed" } }]);
      await vi.waitFor(async () => {
        const [check] = await store.claimReviews("fixture", draft);
        expect(check.results?.[0]).toMatchObject({status:"mismatch",reported:.5,observed:.327,cellId:image.cell});
      });
    }

    k.restrict();
    await expect(evaluate(read)).rejects.toThrow();
    expect(k.policies.at(-1)).toBe("workspace-write");
  }, 30_000);
}

it.skipIf(!prepared)("cancels a running cell and starts the next with clean state", async () => {
  const { run } = setup();
  const abort = new AbortController();
  const active = call({ id: "fixture", header: { cwd: prepared! } }, abort.signal);
  await run(active, "Start kernel first", "x = 20");
  const task = run(active, "Testing cancellation", "import time; time.sleep(10)");
  setTimeout(() => abort.abort(), 50);
  await expect(task).rejects.toThrow("cancelled");
  const fresh = await run(call(active.agent.session), "Checking fresh kernel", "assert 'x' not in globals(); print('fresh')");
  expect(fresh.text).toBe("fresh");
}, 25_000);

it("never falls back to an interpreter from PATH in an unprepared workspace", async () => {
  const cwd = tempDir();
  const k = setup();
  const execute = () => k.run(call({ id: "fixture", header: { cwd } }), "Example", "print(1)");
  await expect(execute()).rejects.toThrow(/locked Python environment/u);
  await writeFile(join(cwd, "uv.lock"), "");
  await expect(execute()).rejects.toThrow(/system Python will not be used/u);
  expect(k.policies).toEqual([]);
});

it("does not use local kernel paths when an SSH provider owns the runtime", async () => {
  const ctx = {
    on: vi.fn(),
    get: (name: string) => name === "ssh" ? {} : undefined,
    sandboxPolicy: { resolve: () => { throw new Error("should never reach local sandbox setup"); } },
  } as unknown as KernelContext;
  const context = call({ id: "fixture", header: { cwd: tmpdir() } });
  await expect(kernel(ctx).run(context, "Example", "print(1)")).rejects.toThrow("remote execution");
});

it("rejects traversal and missing named Conda prefixes before running a process", async () => {
  const cwd = tempDir();
  const k = setup(new ResearchStore(join(cwd, "archive")));
  const context = call({ id: "boundary-fixture", header: { cwd } });
  const run = (environment: string) => k.run(context, "test", "print(1)", { environment });
  await expect(run("../other")).rejects.toThrow("name");
  await expect(run("not-installed")).rejects.toThrow("No named Conda");
  expect(k.policies).toEqual([]);
});

it.skipIf(!process.env.DSH_CONDA_TEST_ROOT)("runs Python in a real named Conda environment and keeps each session isolated", async () => {
  const root = process.env.DSH_CONDA_TEST_ROOT!;
  const cwd = tempDir();
  const k = setup(new ResearchStore(root));
  const session = { id: "conda-fixture", header: { cwd } };
  const other = { id: "conda-other", header: { cwd } };
  const go = (code: string, environment?: string, s = session) =>
    k.run(call(s), "Evaluate named environment", code, { environment });
  const initial = await go("import sys; print(sys.prefix); x=21", "parity-python");
  expect(initial.text.trim()).toBe(join(root,"environments","parity-python"));
  expect(initial.environment).toMatch(/^parity-python · Conda history SHA-256 [a-f0-9]{64}$/u);
  expect((await go("print(x*2)")).text).toBe("42");
  expect((await go("print('x' in globals())","parity-python",other)).text).toBe("False");
  expect(k.policies).toEqual(["workspace-write","workspace-write"]);
}, 30_000);

it.skipIf(!process.env.DSH_CONDA_TEST_R)("runs IRkernel and selected packages from the same named Conda prefix", async () => {
  const root = process.env.DSH_CONDA_TEST_R!;
  const cwd = tempDir();
  const store = new ResearchStore(root);
  const k = setup(store, "r");
  const session = { id: "conda-r", header: { cwd } };
  const run = (code: string, environment?: string) =>
    k.run(call(session), "Evaluate named R environment", code, { environment });
  const selected = await run('x <- 21; cat(R.home(), "\n", find.package("IRkernel"), sep="")', "parity-r");
  const prefix = join(root, "environments", "parity-r");
  expect(selected.text.trim().split("\n")).toEqual([join(prefix,"lib/R"),join(prefix,"lib/R/library/IRkernel")]);
  expect((await run("cat(x * 2)")).text).toBe("42");
  const plot = await run(`cat(as.character(getRversion()), as.character(packageVersion("IRkernel")))
cat <- function(...) base::cat("note: ", ...)
IRdisplay::display_png(data = jsonlite::base64_dec("${png}"))`);
  const [version, irkernel] = plot.text.trim().split(" ");
  const { runtime } = await store.get(session.id, plot.artifacts![0].id);
  expect(runtime).toMatchObject({ name: "parity-r", version });
  expect(runtime?.packages).toContainEqual(["IRkernel", irkernel]);
  expect(k.policies).toEqual(["workspace-write"]);
}, 30_000);

it("keeps idle kernels until session disposal and releases their slots", async () => {
  const cwd = tempDir();
  await mkdir(join(cwd, ".venv", "bin"), { recursive: true });
  for (const file of ["uv.lock", "pyproject.toml", ".venv/bin/python"]) await writeFile(join(cwd, file), "");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => { vi.useRealTimers(); });
  const terminate = vi.fn();
  const spawnKernel = vi.fn(() => {
    const stdin = new PassThrough(), stdout = new PassThrough(), stderr = new PassThrough();
    stdin.on("data", data => {
      const { tag } = JSON.parse(data.toString());
      stdout.write(JSON.stringify({ tag, text: "fixture" }) + "\n");
    });
    return { stdin, stdout, stderr, done: new Promise<{ exitCode: number | null }>(() => {}), terminate };
  });
  const events = new EventEmitter();
  const python = kernel({
    on: events.on.bind(events), get: () => undefined,
    sandboxPolicy: { resolve: () => ({ mode: "workspace-write", workspaceRoot: cwd }) },
    sandbox: { confine: async argv => ({ argv }) },
    subprocess: { spawn: spawnKernel },
  });
  const sessions = Array.from({length:17}, (_, i) => ({id:String(i), header:{cwd}}));
  const run = (i: number) => python.run(call(sessions[i]), "Run fixture", "print(1)");
  for (let i = 0; i < 16; i++) await run(i);
  await vi.advanceTimersByTimeAsync(301_000);
  await run(0);
  expect(spawnKernel).toHaveBeenCalledTimes(16);
  expect(terminate).not.toHaveBeenCalled();
  await expect(run(16)).rejects.toThrow("Too many active workspace kernels");
  events.emit("session/disposed", sessions[0]);
  expect(terminate).toHaveBeenCalledTimes(1);
  await run(16);
  await run(1);
  expect(spawnKernel).toHaveBeenCalledTimes(17);
  python.close();
  expect(terminate).toHaveBeenCalledTimes(17);
});

it.skipIf(!process.env.DSH_ARTIFACT_TEST_PROJECT)("revises the exact archived figure with a real rerun; equal filenames do not merge", async () => {
  const cwd = process.env.DSH_ARTIFACT_TEST_PROJECT!;
  const researchDir = tempDir();
  const store = new ResearchStore(researchDir);
  const { run } = setup(store);
  const session = { id: "fixture", header: { cwd } };
  const context = call(session);
  const execute = (code: string, version_of?: string) => run(context, "Fit", code, { version_of });
  const firstCode = `
import numpy as np
import matplotlib.pyplot as plt
x, y = np.loadtxt("points.csv", delimiter=",", skiprows=1, unpack=True)
def plot(n):
    m, b = np.polyfit(x[:n], y[:n], 1)
    print(f"slope={m:.3f}, intercept={b:.3f}, n={n}")
    fig, ax = plt.subplots()
    ax.scatter(x[:n], y[:n])
    if n < len(x):
        ax.scatter(x[n:], y[n:], facecolors="none", edgecolors="red")
    ax.plot(x, m*x+b)
    plt.show()
    plt.close(fig)
plot(6)
`;
  const before = await execute(firstCode);
  const first = before.artifacts![0]!;
  const firstBytes = (await store.bytes(session.id, first.id)).data;
  const after = await execute("plot(5)", first.id);
  const revised = after.artifacts![0]!;
  expect(before.text).toContain("slope=4.000, intercept=-1.667, n=6");
  expect(after.text).toContain("slope=2.000, intercept=1.000, n=5");
  expect(revised.series).toEqual({ id: first.id, number: 2, parent: first.id });
  expect(revised.id).not.toBe(first.id);
  expect(revised.cell).not.toBe(first.cell);
  expect((await store.get(session.id, revised.id)).code).toBe("plot(5)");
  expect((await store.bytes(session.id, first.id)).data).toEqual(firstBytes);
  expect(revised.asset.sha256).not.toBe(first.asset.sha256);

  const runtime = (await execute("import platform, matplotlib\nprint(platform.python_version(), matplotlib.__version__)")).text.split(" ");
  const unrelated = (await execute(`
import pathlib, sys, tempfile
sorted = [1, 2, 4]
extra = tempfile.TemporaryDirectory()
dist = pathlib.Path(extra.name) / "later_only-7.5.dist-info"
dist.mkdir()
(dist / "METADATA").write_text("Name: later-only\\nVersion: 7.5\\n")
sys.path.insert(0, extra.name)
plot(6)
`)).artifacts![0]!;
  expect(unrelated.asset.path).toBe(first.asset.path);
  expect(unrelated.series).toBeUndefined();
  await execute("print('UNRELATED LATER CELL')");
  const reopened = new ResearchStore(researchDir);
  const savedRevision = await reopened.get(session.id, revised.id);
  expect(savedRevision.runtime).toMatchObject({ name: "project", version: runtime[0] });
  expect(savedRevision.runtime?.packages).toContainEqual(["matplotlib", runtime[1]]);
  expect(savedRevision.runtime?.packages).not.toContainEqual(["later-only", "7.5"]);
  expect((await reopened.get(session.id, unrelated.id)).runtime?.packages).toContainEqual(["later-only", "7.5"]);
  expect((await reopened.index(session.id)).versions[0]).not.toHaveProperty("runtime");
  expect(savedRevision.code).toBe("plot(5)");
  expect(savedRevision.history.at(-1)).toMatchObject({
    id: revised.cell, code: "plot(5)", output: "slope=2.000, intercept=1.000, n=5",
  });
  expect(savedRevision.history.some(cell => cell.code.includes("UNRELATED LATER CELL"))).toBe(false);
  expect(savedRevision.environment.some(file => /^(uv|pixi)\.lock$/u.test(file.path))).toBe(true);
  expect(savedRevision.capturedEnvironment).toEqual(savedRevision.environment);
  const script = await researchResponse(reopened, new URL("http://localhost/?view=script&version=" + revised.id), session.id);
  expect(script.headers.get("content-disposition")).toMatch(/\.py"/u);
  expect(await script.text()).toBe(firstCode + "\n\nplot(5)");
  await expect(execute("print('no figure')", first.id)).rejects.toThrow("exactly one image");
  expect(await store.versions(session.id)).toHaveLength(3);
}, 30_000);

it.skipIf(!process.env.DSH_NOTEBOOK_TEST_PROJECT)("uses a real notebook file, reruns an existing cell and isolates another notebook",async()=>{
  const cwd=process.env.DSH_NOTEBOOK_TEST_PROJECT!;
  const store=new ResearchStore(tempDir());
  const { run }=setup(store);
  const session={id:"real-notebook",header:{cwd}};
  const notebook="selected.ipynb";
  await writeFile(join(cwd,notebook),JSON.stringify({nbformat:4,nbformat_minor:5,metadata:{language_info:{name:"python"}},
    cells:[{cell_type:"markdown",metadata:{},id:"heading",source:"# Existing"},
      {cell_type:"code",metadata:{},id:"existing",source:"x=21; print(x*2)",outputs:[],execution_count:null}]}));
  const first=await run(call(session),"Existing cell","x=21; print(x*2)",{notebook,cell_index:1});
  expect(first.text).toBe("42");
  const second=await run(call(session),"Rerun cell","x=7; print(x*6)",{notebook,cell_index:1,expected_source:"x=21; print(x*2)"});
  expect(second.text).toBe("42");
  const doc=JSON.parse(await (await import("node:fs/promises")).readFile(join(cwd,notebook),"utf8"));
  expect(doc.cells).toHaveLength(2);
  expect(doc.cells[0].source).toBe("# Existing");
  expect(doc.cells[1]).toMatchObject({id:"existing",source:"x=7; print(x*6)",execution_count:2,outputs:[{output_type:"stream",text:"42"}]});
  const rows=(await store.cells(session.id)).cells;
  expect(rows.map(row=>[row.notebook,row.cellId,row.code])).toEqual([[notebook,"existing","x=21; print(x*2)"],[notebook,"existing","x=7; print(x*6)"]]);
  expect(first.cell).not.toBe(second.cell);
  const other=await run(call(session),"Isolation","print('x' in globals())",{notebook:"other.ipynb"});
  expect(other.text).toBe("False");
  expect((await store.cells(session.id)).cells.at(-1)?.group).not.toBe(rows[0].group);
  expect((await run(call(session),"Same notebook","print(x)",{notebook})).text).toBe("7");
},30000);
