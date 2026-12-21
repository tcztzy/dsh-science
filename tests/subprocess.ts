import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import type { TypstProcessSpec } from "../src/subprocess";

// Run the actual executables in integration tests without a DSH host.
export const subprocess = {
  async resolveExecutable(command: string, env = {}, signal?: AbortSignal) {
    const lookup = process.platform === "win32" ? "where.exe" : "which";
    const { stdout } = await promisify(execFile)(lookup, [command], { env: { ...process.env, ...env }, signal });
    return stdout.trimEnd().split(/\r?\n/u)[0];
  },
  spawn({ argv, cwd, env, stdio, graceMs, signal }: TypstProcessSpec) {
    const child = spawn(argv[0], argv.slice(1), {
      cwd, env: { ...process.env, ...env }, signal,
      stdio: [stdio.stdin, stdio.stdout, stdio.stderr].map(mode => typeof mode === "object" ? "ignore" : mode),
    });
    const done = once(child, "close").then(() => ({ exitCode: child.exitCode, signal: child.signalCode }));
    return {
      stdin: child.stdin ?? undefined, stdout: child.stdout ?? undefined, stderr: child.stderr ?? undefined, done,
      terminate() {
        if (!child.kill()) return;
        const timer = setTimeout(() => child.kill("SIGKILL"), graceMs).unref();
        child.once("close", () => clearTimeout(timer));
      },
      waitForExit: () => done.then(() => true),
    };
  },
};
