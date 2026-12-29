import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { homedir } from "node:os";
import type { SubprocessHandle, SubprocessSpawnSpec } from "@deepseek-ai/dsh-subprocess";
import { z } from "zod";
import { isImage } from "./artifact-reference.js";
import { checksum } from "./capsule.js";
import * as tool from "./research-tools.js";
import { optionalFile, workspaceRelative } from "./workspace.js";
import { prepareNotebook, completeNotebook } from "./notebook-file.js";
import { workspaceFile, type Language, type RecordCell, type ResearchStore, type Source, type Version } from "./research.js";

export type Session = { id?: string; header?: { cwd?: string; origin?:string; parentSession?:string } };
type Policy = { mode: typeof tool.policyModes[number]; workspaceRoot: string };
export type Call = { agent?: { session: Session }; signal: AbortSignal; host?: unknown };
type Process = Pick<SubprocessHandle, "stdin" | "stdout" | "stderr" | "terminate"> & {
  done: Promise<{ exitCode: number | null }>;
};
export type KernelContext = {
  on(event: "session/disposed", listener: (session: Session) => void): void;
  sandboxPolicy: { resolve(input: { session: Session }): Policy };
  sandbox: { confine(argv: readonly string[], policy: Policy, signal: AbortSignal): Promise<{ argv: readonly string[] }> };
  subprocess: { spawn(spec: SubprocessSpawnSpec): Process };
  get(name: "toolExecHosts"): { selectionOf(session: Session): unknown } | undefined;
  get(name: "ssh"): unknown;
  get(name: "attachments"): ImageStore | undefined;
};
export type ImageStore = {
  saveImage(input: { data: Uint8Array; mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; name?: string }): Promise<ImageRef>;
};
export type ImageRef = { attachmentId: string; mediaType: string; bytes: number; width: number; height: number; name?: string };
const nonempty = z.string().min(1);
const runtime = z.object({
  version: nonempty.max(128),
  packages: z.array(z.tuple([nonempty, nonempty])).min(1),
});
type Cell = { text: string; count?:number; pngs?: string[]; runtime?: z.infer<typeof runtime> };
type Value = { text: string; image?: ImageRef; images?: ImageRef[]; environment: string; artifacts?: Version[]; cell?: string };
type Pending = { tag: string; finish(value: Cell, error?: Error): void };
const cap = 64 * 1024;
const frameCap = 4 * 1024 * 1024;
const lockCap = 8 * 1024 * 1024;
const bridge = ["-I", "-u", join(import.meta.dirname, "../tools/jupyter-bridge.py")];

async function file(path: string) {
  return (await optionalFile(stat(path)))?.isFile();
}

async function fingerprint(root: string, path: string): Promise<Source> {
  const absolute = join(root, path);
  if ((await stat(absolute)).size > lockCap) throw new Error("The environment lock file is too large.");
  const bytes = await readFile(absolute);
  return { path, sha256: checksum(bytes), bytes: bytes.length };
}

async function projectKernel(root: string, language: Language) {
  const uv = await file(join(root, "uv.lock"));
  const lock = uv ? "uv.lock" : "pixi.lock";
  if (!uv && !await file(join(root, lock))) throw new Error("Prepare the project's locked Python environment (uv.lock or pixi.lock) with jupyter_client installed.");
  const manifest = !uv && await file(join(root, "pixi.toml")) ? "pixi.toml" : "pyproject.toml";
  const python = join(root, uv ? ".venv" : ".pixi/envs/default", "bin/python");
  if (!await file(python) || !await file(join(root, manifest))) {
    throw new Error("Install the project Python environment first; system Python will not be used.");
  }
  const sources = [await fingerprint(root, lock), await fingerprint(root, manifest)];
  const argv = [python, ...bridge, language];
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

async function namedKernel(home: string, name: string, language: Language) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/u.test(name)) throw new Error("Provide the name of a registered Conda environment.");
  const base = await optionalFile(realpath(join(home, "environments")));
  if (!base) throw new Error("No named Conda environments are installed.");
  const prefix = join(base, name);
  const resolved = await optionalFile(realpath(prefix));
  if (!resolved) throw new Error("That named Conda environment is not installed.");
  if (resolved !== prefix) throw new Error("A registered environment cannot redirect to a different prefix.");
  const inPrefix = async (path: string) => await file(path) && (await realpath(path)).startsWith(prefix + sep);
  const metadata = "conda-meta/history";
  if (!await inPrefix(join(prefix, metadata))) throw new Error("This prefix is not a managed Conda environment.");
  const python = join(prefix, "bin/python");
  if (!await inPrefix(python)) throw new Error("Install Python and jupyter_client into the named Conda environment.");
  const argv = [python, ...bridge, language];
  if (language === "r") {
    const r = join(prefix, "bin/R"), library = join(prefix, "lib/R/library");
    if (!await inPrefix(r) || !await inPrefix(join(library, "IRkernel/DESCRIPTION"))) {
      throw new Error("Install R and IRkernel into this same named Conda environment.");
    }
    argv.push(r, library, prefix);
  }
  const history = await fingerprint(prefix, metadata);
  return { argv, sources: [{ ...history, path: name + "/" + metadata }],
    label: name + " · Conda history SHA-256 " + history.sha256 };
}

class Kernel {
  readonly group = crypto.randomUUID();
  cwd?: string;
  dead = false;
  pending?: Pending;
  #stdout = "";
  #stderr = "";
  #truncated = false;
  constructor(readonly child: Process, readonly key: string, readonly clear: (kernel: Kernel) => void) {
    if (!child.stdin || !child.stdout || !child.stderr) {
      child.terminate();
      throw new Error("DSH subprocess did not provide kernel pipes.");
    }
    child.stdin.on("error", error => this.close(error));
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      const cell = this.pending;
      if (!cell) return;
      this.#stdout += chunk;
      if (this.#stdout.length > frameCap) return this.close(new Error("Jupyter output exceeded the transport limit."));
      const nl = this.#stdout.indexOf("\n");
      if (nl < 0) return;
      try {
        const value = JSON.parse(this.#stdout.slice(0, nl));
        if (value.tag !== cell.tag || typeof value.text !== "string") throw new Error("Unexpected Jupyter bridge response.");
        const count=Number.isSafeInteger(value.count) && value.count>=0 ? value.count as number : undefined;
        cell.finish({ text: this.#result(value.text), count, runtime: value.runtime ? runtime.safeParse(value.runtime).data : undefined,
          pngs: Array.isArray(value.pngs) ? value.pngs.filter((part: unknown) => typeof part === "string") : undefined },
          value.error ? new CellError(String(value.error).slice(-cap), value.text,count) : undefined);
      } catch (error) { this.close(error); }
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      this.#stderr += chunk;
      if (this.#stderr.length > cap) { this.#stderr = this.#stderr.slice(-cap); this.#truncated = true; }
    });
    void child.done.then(
      ({ exitCode }) => this.close(new Error(this.#result("") || `Kernel exited (${exitCode ?? "signal"}).`)),
      error => this.close(error),
    );
  }
  #result(stdout: string): string {
    const output = [stdout.trim(), this.#stderr.trim()].filter(Boolean).join("\n");
    return (this.#truncated || output.length > cap ? "[Output truncated]\n" : "") + output.slice(-cap);
  }
  close(error: unknown = "Kernel closed."): void {
    if (this.dead) return;
    this.dead = true;
    this.child.terminate();
    this.pending?.finish({ text: "" }, error instanceof Error ? error : new Error(String(error)));
    this.clear(this);
  }
  run({ id: tag, code }: RecordCell, cwd: string, signal: AbortSignal): Promise<Cell> {
    if (this.dead || this.pending) throw new Error("Kernel is not available for another cell.");
    signal.throwIfAborted();
    return new Promise((ok, fail) => {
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
  constructor(message: string, readonly output: string,readonly count?:number) { super(message); }
}

export function kernelTools(ctx: KernelContext, store: ResearchStore) {
  const sessions = new WeakMap<Session, Map<string, Kernel>>();
  const selections = new WeakMap<Session, Map<string,string>>();
  const running = new WeakMap<Session,Set<string>>();
  const live = new Set<Kernel>();
  ctx.on("session/disposed", session => {
    const group = sessions.get(session);
    sessions.delete(session);
    if (group) for (const kernel of group.values()) kernel.close();
  });
  const starting = new Set<string>();
  let disposed = false;
  const tools = (["python", "r"] as const).map(name => ({
    name,
    description: `Run ${name === "python" ? "Python" : "R"} code in a real workspace Notebook. Keep variables across calls to the same notebook in the same DSH session. Save results to workspace files when needed.`,
    parameters: tool.parameters({
      human_description: tool.stringField("Short label naming the computation."),
      notebook: tool.stringField("Workspace-relative .ipynb path. Create the notebook if it does not exist."),
      cell_index: {type:"integer",minimum:0,description:"Existing code cell index (zero-based); omit to append."},
      expected_source: tool.stringField("Exact original source when editing an existing cell; omit to run unchanged code."),
      code: tool.stringField("Source code to execute."),
      version_of: tool.stringField("Exact artifact UUID to revise in this session. Use for a revision that emits one image; omit for unrelated figures."),
      working_dir: tool.stringField("Optional directory under the workspace; otherwise retain the current kernel directory."),
      environment: tool.stringField("Optional installed Conda environment name. Retains the selection in this session and language. Use project to return to the workspace environment."),
    }, ["human_description", "notebook", "code"]),
    output: {
      schema: { type: "object", properties: { text: tool.stringType, image: { type: "object" }, images: { type: "array" }, environment: tool.stringType, artifacts: { type: "array" }, cell: tool.stringType } },
      render: (_args: unknown, value: Value) => [
        { type: "text" as const, text: value.text + "\n\nEnvironment: " + value.environment
          + (value.artifacts ?? []).map(a => `\nArtifact: ${a.title} {{artifact:${a.id}}}`).join("") },
        ...(value.images ?? []).map(attachment => ({ type: "image" as const, attachment })),
      ],
      presentationMeta: (_args: unknown, value: Value) => ({ cell: value.cell ?? null, versions: (value.artifacts ?? []).map(v => v.id) }),
    },
    async execute(args: { code: string; human_description: string; notebook:string; cell_index?:number; expected_source?:string; working_dir?: string; environment?: string; version_of?: string }, call: Call) {
      const session = call.agent?.session;
      const root = session?.header?.cwd;
      if (!session?.id || !root || !isAbsolute(root)) throw new Error("Open a DSH workspace before running a cell.");
      call.signal.throwIfAborted();
      if (tool.isRemote(ctx, call, session)) throw new Error("This kernel is local; use the remote execution tool for SSH workspaces.");
      if (typeof args?.code !== "string" || !args.code.trim() || Buffer.byteLength(args.code) > cap ||
          typeof args.human_description !== "string" || !args.human_description.trim()) throw new Error("Provide a label and code (at most 64 KiB).");
      const sessionId = session.id;
      if (args.version_of !== undefined) {
        if (typeof args.version_of !== "string") throw new Error("Supply one exact artifact version in this session.");
        const parent = await store.get(sessionId, args.version_of);
        if (!isImage(parent.asset.path)) throw new Error("The version to revise must be an archived image.");
      }
      const policy = ctx.sandboxPolicy.resolve({ session });
      if (!tool.policyModes.includes(policy.mode)) throw new Error("Cannot resolve the DSH sandbox policy.");
      if (policy.mode === "read-only" || await realpath(policy.workspaceRoot)!==await realpath(root)) {
        for (const existing of sessions.get(session)?.values() ?? []) existing.close();
        throw new Error("The notebook requires a writable workspace.");
      }
      if (typeof args.notebook !== "string" || !args.notebook.trim()) throw new Error("Choose a workspace-relative .ipynb notebook before executing.");
      const notebookKey=JSON.stringify([resolve(root,args.notebook),name]);
      const active=running.get(session) ?? new Set<string>();
      running.set(session,active);
      if (active.has(notebookKey)) throw new Error("Wait for the current notebook execution to finish.");
      active.add(notebookKey);
      try {
        const group = sessions.get(session) ?? new Map<string, Kernel>();
        sessions.set(session, group);
        const ensureOpen = () => {
          if (disposed || !sessions.has(session)) throw new Error("Kernel service is closed.");
        };
        let cwd = "";
        if (args.working_dir !== undefined) {
          if (typeof args.working_dir !== "string" || !args.working_dir.trim()) throw new Error("Provide a workspace directory.");
          const base = await realpath(root);
          cwd = await realpath(resolve(base, args.working_dir));
          if (workspaceRelative(base, cwd) === undefined) throw new Error("The working directory must be inside the workspace.");
        }
        const selected = selections.get(session) ?? new Map<string,string>();
        const environment = args.environment ?? selected.get(notebookKey) ?? "project";
        const env = environment === "project"
          ? await projectKernel(root, name)
          : await namedKernel(store.home, environment, name);
        selected.set(notebookKey,environment);
        selections.set(session, selected);
        const key = JSON.stringify([root,notebookKey, policy, env.argv, env.sources]);
        let kernel = group.get(notebookKey);
        if (kernel?.pending || starting.has(key)) throw new Error("Wait for the current notebook execution to finish.");
        if (kernel && kernel.key !== key) { kernel.close(); kernel = undefined; }
        ensureOpen();
        const notebook=await prepareNotebook(root,args.notebook,name,args.code,args.cell_index,args.expected_source);
        call.signal.throwIfAborted();
        ensureOpen();
        // A parallel request might have claimed a kernel while the notebook was saved.
        kernel=group.get(notebookKey);
        if (kernel?.pending) throw new Error("Wait for the current notebook execution to finish.");
        if (kernel && kernel.key!==key) {kernel.close();kernel=undefined;}
        if (!kernel) {
          if (live.size + starting.size >= 16) throw new Error("Too many active workspace kernels.");
          if (starting.has(key)) throw new Error("A matching kernel is starting. Retry after that cell finishes.");
          starting.add(key);
          try {
            const argv = policy.mode === "danger-full-access" ? env.argv : (await ctx.sandbox.confine(env.argv, policy, call.signal)).argv;
            call.signal.throwIfAborted();
            ensureOpen();
            if (!argv.length) throw new Error("DSH did not supply a sandbox command.");
            // Permission is resolved before spawning, not granted by kernel code.
            const child = ctx.subprocess.spawn({ argv, cwd: root, signal: new AbortController().signal,
              stdio: { stdin: "pipe", stdout: "pipe", stderr: "pipe" }, graceMs: 1000 });
            kernel = new Kernel(child, key, instance => {
              live.delete(instance);
              if (group.get(notebookKey) === instance) group.delete(notebookKey);
            });
            group.set(notebookKey, kernel);
            live.add(kernel);
          } finally { starting.delete(key); }
        }
        // The bridge keeps working_dir unchanged across calls; record the
        // effective requested workspace directory, not simply the last argument.
        if (cwd) kernel.cwd = cwd;
        const cell = await store.start(sessionId, {
          group: kernel.group, language: name, label: args.human_description.trim().slice(0, 160),
          code: notebook.code, notebook:notebook.path, cellId:notebook.cellId, cwd: relative(root, kernel.cwd ?? root) || ".", environment: env.sources,
        });
        let pngs:string[]=[];
        const images:ImageRef[]=[], artifacts:Version[]=[];
        let failed:unknown;
        try {
          const result=await kernel.run(cell,cwd,call.signal);
          const {text,runtime:snapshot,count}=result;
          pngs=result.pngs ?? [];
          cell.count=count;
          cell.runtime=snapshot && {name:environment,...snapshot};
          if (args.version_of !== undefined && pngs.length !== 1) {
            throw new Error("A revision must emit exactly one image; no artifact version was recorded.");
          }
          const attachments = ctx.get("attachments");

          cell.output = text;
          cell.state = "success";
          const capture = environment === "project" && pngs.length
            ? (await Promise.all(env.sources.map(async ({ path, sha256 }) => {
                const file = await workspaceFile(root, path, lockCap).catch(() => undefined);
                return file?.descriptor.sha256 === sha256 ? file : undefined;
              }))).filter(file => file !== undefined)
            : [];
          let log;
          for (const [i, png] of pngs.entries()) {
            const bytes = Buffer.from(png, "base64"), filename = `${name}-output-${i + 1}.png`;
            if (attachments) images.push(await attachments.saveImage({ data: bytes, mediaType: "image/png", name: filename }));
            log ??= await store.cells(sessionId, 200, cell.group);
            const history = log.cells.filter(c => c.group === cell.group && c.id !== cell.id);
            history.push(cell);
            const options = { title: cell.label, path: filename,
              bytes, cell, captured: capture, history, truncatedHistory: log.more };
            const version = args.version_of === undefined ? await store.writeVersion(sessionId, options)
              : await store.reviseKernelArtifact(sessionId, args.version_of, options);
            artifacts.push(await store.summary(sessionId, version.id));
            cell.versions.push(version.id);
          }
        } catch (error) {
          failed=error;
          cell.state="error";
          cell.error=(error instanceof Error ? error.message : String(error)).slice(-cap);
          if (error instanceof CellError) {cell.output=error.output;cell.count=error.count;}
        }
        await store.finish(sessionId,cell);
        for (const version of artifacts) store.scheduleReview(sessionId,version.id);
        try {
          await completeNotebook(root,notebook,{text:cell.output,error:cell.error,count:cell.count,pngs});
        } catch (error) {
          throw new Error("Notebook write-back failed; execution is recorded in the log. "+(error instanceof Error?error.message:String(error)));
        }
        if (failed) throw failed;
        return {text:(cell.output ?? "(No output)")+(pngs.length && !ctx.get("attachments") ? "\n[Image attachment storage unavailable.]":""),
          ...(images.length ? {image:images[0],images}:{}),...(artifacts.length?{artifacts}:{}),
          cell:cell.id,environment:env.label};
      } finally { active.delete(notebookKey); }
    },
  }));
  return { tools, close: () => { disposed = true; for (const kernel of live) kernel.close(); } };
}
