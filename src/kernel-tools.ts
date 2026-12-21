import { createHash, randomUUID } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import type { Readable, Writable } from "node:stream";
import { z } from "zod";
import { workspaceFile, type RecordCell, type ResearchStore, type Source, type Version } from "./research.js";

type Session = { id?: string; header?: { cwd?: string } };
type Policy = { mode: "read-only" | "workspace-write" | "danger-full-access"; workspaceRoot: string };
type Call = { agent?: { session: Session }; signal: AbortSignal; host?: unknown };
type Process = {
  stdin?: Writable; stdout?: Readable; stderr?: Readable;
  done: Promise<{ exitCode: number | null }>; terminate(): void;
};
export type KernelContext = {
  on(event: "session/disposed", listener: (session: Session) => void): void;
  sandboxPolicy: { resolve(input: { session: Session }): Policy };
  sandbox: { confine(argv: readonly string[], policy: Policy, signal: AbortSignal): Promise<{ argv: readonly string[] }> };
  subprocess: { spawn(spec: { argv: readonly string[]; cwd: string; signal: AbortSignal;
    stdio: { stdin: "pipe"; stdout: "pipe"; stderr: "pipe" }; graceMs: number }): Process };
  get(name: "toolExecHosts"): { selectionOf(session: Session): unknown } | undefined;
  get(name: "ssh"): unknown;
  get(name: "attachments"): {
    saveImage(input: { data: Uint8Array; mediaType: "image/png"; name: string }): Promise<ImageRef>;
  } | undefined;
};
type ImageRef = { attachmentId: string; mediaType: string; bytes: number; width: number; height: number; name?: string };
const runtime = z.object({
  version: z.string().min(1).max(128),
  packages: z.array(z.tuple([z.string().min(1), z.string().min(1)])).min(1),
});
type Cell = { text: string; pngs?: string[]; runtime?: z.infer<typeof runtime> };
type Value = { text: string; image?: ImageRef; images?: ImageRef[]; environment: string; artifacts?: Version[]; cell?: string };
type Pending = { tag: string; finish(value: Cell, error?: Error): void };
const cap = 64 * 1024;
const frameCap = 4 * 1024 * 1024;
const bridge = fileURLToPath(new URL("../tools/jupyter-bridge.py", import.meta.url));

async function file(path: string): Promise<boolean> {
  try { return (await stat(path)).isFile(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; }
}

async function fingerprint(root: string, path: string): Promise<Source> {
  const absolute = join(root, path);
  if ((await stat(absolute)).size > 8 * 1024 * 1024) throw new Error("The environment lock file is too large.");
  const bytes = await readFile(absolute);
  return { path, sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
}

async function projectKernel(root: string, language: "python" | "r") {
  const uv = await file(join(root, "uv.lock"));
  const pixi = !uv && await file(join(root, "pixi.lock"));
  if (!uv && !pixi) throw new Error("Prepare the project's locked Python environment (uv.lock or pixi.lock) with jupyter_client installed.");
  const lock = uv ? "uv.lock" : "pixi.lock";
  const manifest = uv ? "pyproject.toml" : await file(join(root, "pixi.toml")) ? "pixi.toml" : "pyproject.toml";
  const python = join(root, uv ? ".venv" : ".pixi/envs/default", "bin/python");
  if (!await file(python) || !await file(join(root, manifest))) {
    throw new Error("Install the project Python environment first; system Python will not be used.");
  }
  const sources = [await fingerprint(root, lock), await fingerprint(root, manifest)];
  const argv = [python, "-I", "-u", bridge, language];
  if (language === "r") {
    const rLock = join(root, "uvr.lock"), rManifest = join(root, "uvr.toml");
    if (!await file(rLock) || !await file(rManifest)) throw new Error("Prepare this project's uvr environment and install IRkernel before running R.");
    const rSource = await fingerprint(root, "uvr.lock");
    const contents = await readFile(rLock, "utf8");
    const section = /^\[r\]\s*\r?\n([\s\S]*?)(?=^\[|(?![\s\S]))/mu.exec(contents)?.[1];
    const version = /^version\s*=\s*"(\d+\.\d+\.\d+)"[ \t]*$/mu.exec(section ?? "")?.[1];
    const install = process.env.UVR_R_INSTALL_DIR || join(homedir(), ".uvr/r-versions");
    if (!version || !isAbsolute(install)) throw new Error("The uvr project needs an exact installed R version.");
    const prefix = join(install, version);
    const exe = join(prefix, "bin/R"), library = join(root, ".uvr/library");
    if (!await file(exe) || !await file(join(library, "IRkernel/DESCRIPTION"))) {
      throw new Error(`Prepare R ${version} and IRkernel with uvr first; system R will not be used.`);
    }
    argv.push(exe, library, prefix);
    sources.push(rSource, await fingerprint(root, "uvr.toml"));
  }
  return { argv, sources, label: sources.filter(s => s.path.endsWith(".lock")).map(s => `${s.path} SHA-256 ${s.sha256}`).join("; ") };
}

async function namedKernel(environments: string, name: string, language: "python" | "r") {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u.test(name)) throw new Error("Provide the name of a registered Conda environment.");
  const base = await realpath(environments).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error("No named Conda environments are installed.");
    throw error;
  });
  const prefix = join(base, name);
  const resolved = await realpath(prefix).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new Error("That named Conda environment is not installed.");
    throw error;
  });
  if (resolved !== prefix) throw new Error("A registered environment cannot redirect to a different prefix.");
  const inPrefix = async (path: string) => await file(path) && (await realpath(path)).startsWith(prefix + sep);
  const metadata = "conda-meta/history";
  if (!await inPrefix(join(prefix, metadata))) throw new Error("This prefix is not a managed Conda environment.");
  const python = join(prefix, "bin/python");
  if (!await inPrefix(python)) throw new Error("Install Python and jupyter_client into the named Conda environment.");
  const argv = [python, "-I", "-u", bridge, language];
  if (language === "r") {
    const r = join(prefix, "bin/R"), library = join(prefix, "lib/R/library");
    if (!await inPrefix(r) || !await inPrefix(join(library, "IRkernel/DESCRIPTION"))) {
      throw new Error("Install R and IRkernel into this same named Conda environment.");
    }
    argv.push(r, library, prefix);
  }
  const history = await fingerprint(prefix, metadata);
  return { argv, sources: [{ ...history, path: name + "/" + metadata }], capture: false,
    label: name + " · Conda history SHA-256 " + history.sha256 };
}

class Kernel {
  readonly group = "g_" + randomUUID().replaceAll("-", "");
  dead = false;
  pending?: Pending;
  #stdout = "";
  #stderr = "";
  #truncated = false;
  constructor(readonly child: Process, readonly key: string, readonly clear: () => void) {
    if (!child.stdin || !child.stdout || !child.stderr) {
      child.terminate();
      throw new Error("DSH subprocess did not provide kernel pipes.");
    }
    child.stdin.on("error", error => this.close(error));
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      const cell = this.pending;
      if (!cell) return;
      this.#stdout += chunk;
      if (this.#stdout.length > frameCap) { this.close(new Error("Jupyter output exceeded the transport limit.")); return; }
      const nl = this.#stdout.indexOf("\n");
      if (nl < 0) return;
      try {
        const value = JSON.parse(this.#stdout.slice(0, nl));
        if (value.tag !== cell.tag || typeof value.text !== "string") throw new Error("Unexpected Jupyter bridge response.");
        cell.finish({ text: this.#result(value.text), runtime: value.runtime ? runtime.safeParse(value.runtime).data : undefined,
          pngs: Array.isArray(value.pngs) ? value.pngs.filter((part: unknown) => typeof part === "string") : undefined },
          value.error ? new CellError(String(value.error).slice(-cap), value.text) : undefined);
      } catch (error) { this.close(error instanceof Error ? error : new Error(String(error))); }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      this.#stderr += chunk;
      if (this.#stderr.length > cap) { this.#stderr = this.#stderr.slice(-cap); this.#truncated = true; }
    });
    void child.done.then(
      ({ exitCode }) => this.close(new Error(this.#result("") || `Kernel exited (${exitCode ?? "signal"}).`)),
      error => this.close(error instanceof Error ? error : new Error(String(error))),
    );
  }
  #result(stdout: string): string {
    const output = [stdout.trim(), this.#stderr.trim()].filter(Boolean).join("\n");
    return (this.#truncated || output.length > cap ? "[Output truncated]\n" : "") + output.slice(-cap);
  }
  close(error = new Error("Kernel closed.")): void {
    if (this.dead) return;
    this.dead = true;
    this.child.terminate();
    this.pending?.finish({ text: "" }, error);
    this.clear();
  }
  run(code: string, cwd: string, signal: AbortSignal): Promise<Cell> {
    if (this.dead || this.pending) throw new Error("Kernel is not available for another cell.");
    signal.throwIfAborted();
    return new Promise((ok, fail) => {
      const tag = "DSH_CELL_" + randomUUID().replaceAll("-", "");
      const abort = () => this.close(new Error("Cell cancelled; kernel state was reset."));
      const timeout = setTimeout(() => this.close(new Error("Cell timed out; kernel state was reset.")), 120_000);
      this.pending = { tag, finish: (output, error) => {
        this.pending = undefined;
        this.#stdout = this.#stderr = "";
        this.#truncated = false;
        clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        if (error) fail(error); else ok({ ...output, text: output.text || "(No output)" });
      }};
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
      else this.child.stdin!.write(JSON.stringify({ tag, cwd, code }) + "\n");
    });
  }
}

class CellError extends Error {
  constructor(message: string, readonly output: string) { super(message); }
}

export function kernelTools(ctx: KernelContext, store?: ResearchStore) {
  const sessions = new WeakMap<Session, Map<string, Kernel>>();
  const live = new Set<Kernel>();
  ctx.on("session/disposed", session => {
    const group = sessions.get(session);
    sessions.delete(session);
    if (group) for (const kernel of group.values()) kernel.close();
  });
  const dirs = new WeakMap<Kernel, string>();
  const environmentNames = new WeakMap<Session, Map<string, string>>();
  const starting = new Set<string>();
  let disposed = false;
  const tools = (["python", "r"] as const).map(name => ({
    name,
    description: `Run ${name === "python" ? "Python" : "R"} code in a persistent workspace kernel. Keep variables across calls in the same DSH session. Save results to workspace files when needed.`,
    parameters: {
      type: "object",
      properties: {
        human_description: { type: "string", description: "Short label naming the computation." },
        code: { type: "string", description: "Source code to execute." },
        version_of: { type: "string", description: "Exact artifact UUID to revise in this session. Use for a revision that emits one image; omit for unrelated figures." },
        working_dir: { type: "string", description: "Optional directory under the workspace; otherwise retain the current kernel directory." },
        environment: { type: "string", description: "Optional installed Conda environment name. Retains the selection in this session and language. Use project to return to the workspace environment." },
      },
      required: ["human_description", "code"], additionalProperties: false,
    },
    output: {
      schema: { type: "object", properties: { text: { type: "string" }, image: { type: "object" }, images: { type: "array" }, environment: { type: "string" }, artifacts: { type: "array" }, cell: { type: "string" } } },
      render: (_args: unknown, value: Value) => [
        { type: "text" as const, text: value.text + "\n\nEnvironment: " + value.environment
          + (value.artifacts ?? []).map(a => `\nArtifact: ${a.title} {{artifact:${a.id}}}`).join("") },
        ...(value.images ?? (value.image ? [value.image] : [])).map(attachment => ({ type: "image" as const, attachment })),

      ],
      presentationMeta: (_args: unknown, value: Value) => ({ cell: value.cell ?? null, versions: (value.artifacts ?? []).map(v => v.id) }),
    },
    async execute(args: { code: string; human_description: string; working_dir?: string; environment?: string; version_of?: string }, call: Call) {
      const session = call.agent?.session;
      const root = session?.header?.cwd;
      if (!session || !root || !isAbsolute(root)) throw new Error("Open a DSH workspace before running a cell.");
      call.signal.throwIfAborted();
      if (call.host || ctx.get("ssh") || ctx.get("toolExecHosts")?.selectionOf(session)) throw new Error("This kernel is local; use the remote execution tool for SSH workspaces.");
      if (typeof args?.code !== "string" || !args.code.trim() || Buffer.byteLength(args.code) > cap ||
          typeof args.human_description !== "string" || !args.human_description.trim()) throw new Error("Provide a label and code (at most 64 KiB).");
      const sessionId = typeof session.id === "string" ? session.id : undefined;
      if (args.version_of !== undefined) {
        if (!store || !sessionId || typeof args.version_of !== "string") throw new Error("Supply one exact artifact version in this session.");
        const parent = await store.get(sessionId, args.version_of);
        if (!/\.(png|jpe?g|webp)$/iu.test(parent.asset.path)) throw new Error("The version to revise must be an archived image.");
      }
      const policy = ctx.sandboxPolicy.resolve({ session });
      if (!["read-only", "workspace-write", "danger-full-access"].includes(policy.mode)) throw new Error("Cannot resolve the DSH sandbox policy.");
      const group = sessions.get(session) ?? new Map<string, Kernel>();
      sessions.set(session, group);
      let cwd = "";
      if (args.working_dir !== undefined) {
        if (typeof args.working_dir !== "string" || !args.working_dir.trim()) throw new Error("Provide a workspace directory.");
        const base = await realpath(root);
        cwd = await realpath(resolve(base, args.working_dir));
        const rel = relative(base, cwd);
        if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep)) throw new Error("The working directory must be inside the workspace.");
      }
      const selected = environmentNames.get(session) ?? new Map<string, string>();
      const environment = args.environment ?? selected.get(name) ?? "project";
      if (environment !== "project" && !store) throw new Error("Named Conda environments are unavailable.");
      const env = environment === "project"
        ? { ...await projectKernel(root, name), capture: true }
        : await namedKernel(store!.environmentRoot(), environment, name);
      environmentNames.set(session, selected);
      selected.set(name, environment);
      const key = JSON.stringify([root, policy, env.argv, env.sources]);
      let kernel = group.get(name);
      if (kernel && kernel.key !== key) { kernel.close(); kernel = undefined; }
      if (disposed || !sessions.has(session)) throw new Error("Kernel service is closed.");
      if (!kernel) {
        if (live.size + starting.size >= 16) throw new Error("Too many active workspace kernels.");
        const startKey = JSON.stringify([name, key]);
        if (starting.has(startKey)) throw new Error("A matching kernel is starting. Retry after that cell finishes.");
        starting.add(startKey);
        try {
        const argv = policy.mode === "danger-full-access" ? env.argv : (await ctx.sandbox.confine(env.argv, policy, call.signal)).argv;
        call.signal.throwIfAborted();
        if (disposed || !sessions.has(session)) throw new Error("Kernel service is closed.");
        if (!argv.length) throw new Error("DSH did not supply a sandbox command.");
        // Permission is resolved before spawning, not granted by kernel code.
        const child = ctx.subprocess.spawn({ argv, cwd: root, signal: new AbortController().signal,
          stdio: { stdin: "pipe", stdout: "pipe", stderr: "pipe" }, graceMs: 1000 });
        const instance: Kernel = new Kernel(child, key, () => {
          live.delete(instance);
          if (group.get(name) === instance) group.delete(name);
        });
        kernel = instance;
        group.set(name, kernel);
        live.add(kernel);
        } finally { starting.delete(startKey); }
      }
      // The bridge keeps working_dir unchanged across calls; record the
      // effective requested workspace directory, not simply the last argument.
      if (cwd) dirs.set(kernel, cwd);
      let cell: RecordCell | undefined;
      if (store && sessionId) cell = await store.start(sessionId, {
        group: kernel.group, language: name, label: args.human_description.trim().slice(0, 160),
        code: args.code, cwd: relative(root, dirs.get(kernel) ?? root) || ".", environment: env.sources,
      });
      try {
        const { text, pngs, runtime: snapshot } = await kernel.run(args.code, cwd, call.signal);
        if (args.version_of !== undefined && pngs?.length !== 1) {
          throw new Error("A revision must emit exactly one image; no artifact version was recorded.");
        }
        const attachments = ctx.get("attachments");
        const images: ImageRef[] = [], artifacts: Version[] = [];
        if (cell) { cell.output = text; cell.state = "success"; }
        const capture = store && sessionId && cell && env.capture && pngs?.length
          ? (await Promise.all(env.sources.map(s => workspaceFile(root, s.path, 8 * 1024 * 1024).catch(() => undefined))))
            .filter((capture): capture is NonNullable<typeof capture> => !!capture && env.sources.some(
              s => capture.descriptor.path === s.path && capture.descriptor.sha256 === s.sha256,
            ))
          : [];
        for (const [i, png] of (pngs ?? []).entries()) {
          const bytes = Buffer.from(png, "base64"), filename = `${name}-output-${i + 1}.png`;
          if (attachments) images.push(await attachments.saveImage({ data: bytes, mediaType: "image/png", name: filename }));
          if (store && sessionId && cell) {
            const log = await store.cells(sessionId, 200);
            const prior = log.cells.filter(c => c.group === cell!.group && c.id !== cell!.id);
            const history = [...prior, cell];
            const options = { title: cell.label, path: filename, runtime: snapshot && { name: environment, ...snapshot },
              bytes, cell, code: cell.code, environment: env.sources, captured: capture, history, truncatedHistory: log.more };
            const version = args.version_of === undefined ? await store.writeVersion(sessionId, options)
              : await store.reviseKernelArtifact(sessionId, args.version_of, options);
            artifacts.push(version);
            cell.versions.push(version.id);
            store.scheduleReview(sessionId, version.id);
          }
        }
        if (store && sessionId && cell) await store.finish(sessionId, cell);
        return { text: text + (pngs?.length && !attachments ? "\n[Image attachment storage unavailable.]" : ""),
          ...(images.length ? { image: images[0], images } : {}), ...(artifacts.length ? { artifacts } : {}),
          ...(cell ? { cell: cell.id } : {}), environment: env.label };
      } catch (error) {
        if (store && sessionId && cell) {
          cell.state = "error";
          cell.error = (error instanceof Error ? error.message : String(error)).slice(-cap);
          if (error instanceof CellError) cell.output = error.output;
          await store.finish(sessionId, cell);
        }
        throw error;
      }
    },
  }));
  return { tools, close: () => { disposed = true; for (const kernel of live) kernel.close(); } };
}
