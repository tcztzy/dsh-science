import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { scrubbedParentEnv, type SubprocessHandle, type SubprocessRuntime, type SubprocessSpawnSpec } from "@deepseek-ai/dsh-subprocess";

export type TypstProcessSpec = Readonly<SubprocessSpawnSpec>;
export interface TypstProcessHandle extends Omit<SubprocessHandle, "control"> {
  readonly pid: number;
}

// The public runtime also accepts DSH's synchronous, PID-free process handles.
export type PreviewProcess = Omit<SubprocessHandle, "control" | "collected">;
export interface PreviewHost extends Pick<SubprocessRuntime, "resolveExecutable"> {
  spawn(spec: TypstProcessSpec): PreviewProcess | Promise<PreviewProcess>;
}
export interface TypstProcessRuntime extends PreviewHost {
  spawn(spec: TypstProcessSpec): Promise<TypstProcessHandle>;
}

// The preview reads local files even when DSH runs its tools over SSH.
export const localSubprocess = {
  async resolveExecutable(command: string, env: NodeJS.ProcessEnv = {}, signal?: AbortSignal) {
    // Pass the name as an argument, never as shell code.
    const [file, ...args] = process.platform === "win32"
      ? ["where.exe", "$PATH:" + command]
      : ["/bin/sh", "-c", 'command -v "$1"', "sh", command];
    const { stdout } = await promisify(execFile)(file, args, { env: { ...scrubbedParentEnv(), ...env }, signal });
    return resolve(stdout.trimEnd().split(/\r?\n/u)[0]);
  },
  async spawn(spec: TypstProcessSpec) {
    const handle = spawnLocal(spec);
    await Promise.race([once(handle.child, "spawn"), handle.done]);
    return handle;
  },
};

export function spawnLocal({ argv, cwd, env, stdio, graceMs, signal }: TypstProcessSpec) {
  const child = spawn(argv[0], argv.slice(1), {
    cwd, env: { ...scrubbedParentEnv(), ...env }, signal,
    stdio: [stdio.stdin, stdio.stdout, stdio.stderr].map(mode => typeof mode === "object" ? "ignore" : mode),
  });
  const closed = new Promise<boolean>(finish => child.once("close", () => finish(true)));
  const done = once(child, "close").then(() => ({ exitCode: child.exitCode, signal: child.signalCode }));
  return {
    child, stdin: child.stdin ?? undefined, stdout: child.stdout ?? undefined, stderr: child.stderr ?? undefined, done,
    terminate() {
      if (child.killed || child.exitCode !== null || child.signalCode !== null || !child.kill()) return;
      const timer = setTimeout(() => child.kill("SIGKILL"), graceMs).unref();
      child.once("close", () => clearTimeout(timer));
    },
    waitForExit: () => closed,
  };
}
