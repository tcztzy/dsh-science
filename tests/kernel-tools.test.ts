import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { expect, it, vi } from "vitest";
import { kernelTools, type KernelContext } from "../src/kernel-tools";

import { ResearchStore, researchResponse } from "../src/research";

const prepared = process.env.DSH_KERNEL_TEST_PROJECT;
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aB9sAAAAASUVORK5CYII=";
function setup(store?: ResearchStore) {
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
    subprocess: { spawn: ({ argv, cwd }) => {
      const p = spawn(argv[0]!, argv.slice(1), { cwd, stdio: "pipe" });
      const done = new Promise<{ exitCode: number | null }>((resolve, reject) => {
        p.once("error", reject);
        p.once("close", exitCode => resolve({ exitCode }));
      });
      return { stdin: p.stdin, stdout: p.stdout, stderr: p.stderr, done, terminate: () => { p.kill(); } };
    }},
  };
  return { ...kernelTools(ctx, store), policies, restrict: () => { mode = "read-only"; } };
}

for (const [name, init, read, fail] of [
  ["python", "x = 20", "print(x + 22)", "raise ValueError('example')"],
  ["r", "x <- 20", "cat(x + 22)", "stop('example')"],
] as const) {
  it.skipIf(!prepared)(`${name} retains language and session state, but not after policy changes`, async () => {
    const cwd = prepared!;
    const researchDir = await mkdtemp(join(tmpdir(), "dsh-kernel-review-"));
    const store = new ResearchStore(researchDir);
    const k = setup(store);
    try {
      const tool = k.tools.find(t => t.name === name)!;
      const session: { id?: string; header: { cwd: string } } = { id: "fixture", header: { cwd } };
      const evaluate = (code: string, s = session, working_dir?: string) => tool.execute(
        { human_description: "Evaluate test cell", code, working_dir }, { agent: { session: s }, signal: new AbortController().signal },
      );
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
      await expect(evaluate(read, { header: { cwd } })).rejects.toThrow();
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
          const [check] = await store.claimReviews("fixture",draft.id);
          expect(check.results?.[0]).toMatchObject({status:"mismatch",reported:.5,observed:.327,cellId:image.cell});
        });
      }

      k.restrict();
      await expect(evaluate(read)).rejects.toThrow();
      expect(k.policies.at(-1)).toBe("read-only");
    } finally { k.close(); await rm(researchDir,{recursive:true,force:true}); }
  }, 30_000);
}

it.skipIf(!prepared)("cancels a running cell and starts the next with clean state", async () => {
  const k = setup(), abort = new AbortController();
  const call = { agent: { session: { header: { cwd: prepared! } } }, signal: abort.signal };
  try {
    const python = k.tools.find(t => t.name === "python")!;
    await python.execute({ code: "x = 20", human_description: "Start kernel first" }, call);
    const task = python.execute({ code: "import time; time.sleep(10)", human_description: "Testing cancellation" }, call);
    setTimeout(() => abort.abort(), 50);
    await expect(task).rejects.toThrow("cancelled");
    expect((await python.execute({ code: "assert 'x' not in globals(); print('fresh')", human_description: "Checking fresh kernel" },
      { ...call, signal: new AbortController().signal })).text).toBe("fresh");
  } finally { k.close(); }
}, 25_000);

it("never falls back to an interpreter from PATH in an unprepared workspace", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "dsh-kernel-missing-"));
  const k = setup();
  try {
    const python = k.tools.find(t => t.name === "python")!;
    const execute = () => python.execute({ human_description: "Example", code: "print(1)" },
      { agent: { session: { header: { cwd } } }, signal: new AbortController().signal });
    await expect(execute()).rejects.toThrow(/locked Python environment/u);
    await writeFile(join(cwd, "uv.lock"), "");
    await expect(execute()).rejects.toThrow(/system Python will not be used/u);
    expect(k.policies).toEqual([]);
  } finally { k.close(); await rm(cwd, { recursive: true, force: true }); }
});

it("does not use local kernel paths when an SSH provider owns the runtime", async () => {
  const ctx = {
    on: vi.fn(),
    get: (name: string) => name === "ssh" ? {} : undefined,
    sandboxPolicy: { resolve: () => { throw new Error("should never reach local sandbox setup"); } },
  } as unknown as KernelContext;
  const k = kernelTools(ctx);
  try {
    const python = k.tools.find(t => t.name === "python")!;
    await expect(python.execute({ human_description: "Example", code: "print(1)" },
      { agent: { session: { header: { cwd: tmpdir() } } }, signal: new AbortController().signal })).rejects.toThrow("remote execution");
  } finally { k.close(); }
});

it("rejects traversal and missing named Conda prefixes before running a process", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "dsh-conda-boundary-"));
  const k = setup(new ResearchStore(join(cwd, "archive")));
  try {
    const tool = k.tools.find(t => t.name === "python")!;
    const session = { id: "boundary-fixture", header: { cwd } };
    const call = { agent: { session }, signal: new AbortController().signal };
    await expect(tool.execute({ code: "print(1)", human_description: "test", environment: "../other" },call)).rejects.toThrow("name");
    await expect(tool.execute({ code: "print(1)", human_description: "test", environment: "not-installed" },call)).rejects.toThrow("No named Conda");
    expect(k.policies).toEqual([]);
  } finally { k.close(); await rm(cwd,{ recursive: true, force: true }); }
});

it.skipIf(!process.env.DSH_CONDA_TEST_ROOT)("runs Python in a real named Conda environment and keeps each session isolated", async () => {
  const root = process.env.DSH_CONDA_TEST_ROOT!;
  const cwd = await mkdtemp(join(tmpdir(), "dsh-conda-execution-"));
  const k = setup(new ResearchStore(root));
  try {
    const tool = k.tools.find(t => t.name === "python")!;
    const session = { id: "conda-fixture", header: { cwd } };
    const other = { id: "conda-other", header: { cwd } };
    const go = (code: string, environment?: string, s = session) => tool.execute(
      { code, human_description: "Evaluate named environment", environment }, { agent: { session: s }, signal: new AbortController().signal });
    const initial = await go("import sys; print(sys.prefix); x=21", "parity-python");
    expect(initial.text.trim()).toBe(join(root,"environments","parity-python"));
    expect(initial.environment).toMatch(/^parity-python · Conda history SHA-256 [a-f0-9]{64}$/u);
    expect((await go("print(x*2)")).text).toBe("42");
    expect((await go("print('x' in globals())","parity-python",other)).text).toBe("False");
    expect(k.policies).toEqual(["workspace-write","workspace-write"]);
  } finally { k.close(); await rm(cwd,{ recursive: true, force: true }); }
}, 30_000);

it.skipIf(!process.env.DSH_CONDA_TEST_R)("runs IRkernel and selected packages from the same named Conda prefix", async () => {
  const root = process.env.DSH_CONDA_TEST_R!;
  const cwd = await mkdtemp(join(tmpdir(), "dsh-conda-r-"));
  const store = new ResearchStore(root);
  const k = setup(store);
  try {
    const tool = k.tools.find(t => t.name === "r")!;
    const session = { id: "conda-r", header: { cwd } };
    const run = (code: string, environment?: string) => tool.execute(
      { code, human_description: "Evaluate named R environment", environment }, { agent: { session }, signal: new AbortController().signal });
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
  } finally { k.close(); await rm(cwd,{ recursive: true, force: true }); }
}, 30_000);

it("keeps idle kernels until session disposal and releases their slots", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "dsh-kernel-idle-"));
  let kernels: ReturnType<typeof kernelTools> | undefined;
  try {
    await mkdir(join(cwd, ".venv", "bin"), { recursive: true });
    for (const file of ["uv.lock", "pyproject.toml", ".venv/bin/python"]) await writeFile(join(cwd, file), "");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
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
    kernels = kernelTools({
      on: events.on.bind(events), get: () => undefined,
      sandboxPolicy: { resolve: () => ({ mode: "workspace-write", workspaceRoot: cwd }) },
      sandbox: { confine: async argv => ({ argv }) },
      subprocess: { spawn: spawnKernel },
    });
    const python = kernels.tools.find(tool => tool.name === "python")!;
    const sessions = Array.from({length:17}, (_, i) => ({id:String(i), header:{cwd}}));
    const run = (i: number) => python.execute({ human_description: "Run fixture", code: "print(1)" },
      { agent: { session: sessions[i] }, signal: new AbortController().signal });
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
    kernels.close();
    expect(terminate).toHaveBeenCalledTimes(17);
  } finally {
    kernels?.close();
    vi.useRealTimers();
    await rm(cwd, { recursive: true, force: true });
  }
});

it.skipIf(!process.env.DSH_ARTIFACT_TEST_PROJECT)("revises the exact archived figure with a real rerun; equal filenames do not merge", async () => {
  const cwd = process.env.DSH_ARTIFACT_TEST_PROJECT!;
  const researchDir = await mkdtemp(join(tmpdir(), "dsh-figure-lineage-"));
  const store = new ResearchStore(researchDir);
  const k = setup(store);
  const session = { id: "fixture", header: { cwd } };
  const call = { agent: { session }, signal: new AbortController().signal };
  const python = k.tools.find(t => t.name === "python")!;
  const execute = (code: string, version_of?: string) => python.execute({ code, version_of, human_description: "Fit" }, call);
  try {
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
  } finally {
    k.close();
    await rm(researchDir, { recursive: true, force: true });
  }
}, 30_000);
