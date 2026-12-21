import { spawn } from "node:child_process";
import { once } from "node:events";
import { access } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { aborted } from "node:util";
import type { TypstProcessHandle, TypstProcessRuntime, TypstProcessSpec } from "./subprocess.js";

class OutputBuffer {
  private content = Buffer.alloc(0);
  private totalBytes = 0;

  constructor(private readonly maxBytes: number) {}

  append(chunk: Buffer | string): void {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.totalBytes += bytes.length;
    this.content = Buffer.concat([this.content, bytes]).subarray(-this.maxBytes);
  }

  readFrom(offset: number) {
    if (!Number.isSafeInteger(offset) || offset < 0) throw new Error("Output offset is invalid.");
    const retainedFrom = this.totalBytes - this.content.length;
    return {
      text: this.content.subarray(Math.max(0, offset - retainedFrom)).toString("utf8"),
      nextOffset: this.totalBytes,
      lossy: offset < retainedFrom,
    };
  }
}

export class NodeProcessRuntime implements TypstProcessRuntime {
  async resolveExecutable(command: string, env: Readonly<Record<string, string>> = {}, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (command.includes("/") || command.includes("\\")) {
      const candidate = isAbsolute(command) ? command : resolve(command);
      await access(candidate);
      return candidate;
    }
    const path = env.PATH ?? process.env.PATH ?? "";
    const extensions = process.platform === "win32"
      ? (env.PATHEXT ?? process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";")
      : [""];
    for (const directory of path.split(delimiter)) {
      for (const extension of extensions) {
        signal?.throwIfAborted();
        const candidate = join(directory || dirname(process.execPath), command + extension);
        try {
          await access(candidate);
          return candidate;
        } catch {
          // Continue through PATH; absence is expected.
        }
      }
    }
    throw new Error(`Executable "${command}" was not found on PATH.`);
  }

  async spawn({ argv, cwd, env, stdio, graceMs, signal }: TypstProcessSpec): Promise<TypstProcessHandle> {
    const [command, ...args] = argv;
    if (command === undefined) throw new Error("Process command is missing.");
    signal?.throwIfAborted();
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: [
        stdio.stdin === "ignore" ? "ignore" : "pipe",
        stdio.stdout === "inherit" ? "inherit" : "pipe",
        stdio.stderr === "inherit" ? "inherit" : "pipe",
      ],
    });
    const collected: Partial<Record<"stdout" | "stderr", OutputBuffer>> = {};
    for (const name of ["stdout", "stderr"] as const) {
      const mode = stdio[name];
      const buffer = typeof mode === "object" ? new OutputBuffer(mode.maxBytes) : undefined;
      if (buffer) collected[name] = buffer;
      child[name]?.on("data", (chunk: Buffer) => buffer?.append(chunk));
    }
    if (typeof stdio.stdin === "object") child.stdin?.end(stdio.stdin.data);

    let killTimer: NodeJS.Timeout | undefined;
    const terminate = () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGTERM");
      killTimer ??= setTimeout(() => child.kill("SIGKILL"), graceMs).unref();
    };
    signal?.addEventListener("abort", terminate, { once: true });
    const done = once(child, "close")
      .then(() => ({ exitCode: child.exitCode, signal: child.signalCode }))
      .finally(() => {
        clearTimeout(killTimer);
        signal?.removeEventListener("abort", terminate);
      });
    return {
      pid: child.pid ?? 0,
      stdin: child.stdin ?? undefined,
      stdout: child.stdout ?? undefined,
      stderr: child.stderr ?? undefined,
      collected,
      done,
      terminate,
      async waitForExit(signal) {
        if (signal?.aborted) return false;
        const exited = done.then(() => true);
        return signal ? Promise.race([exited, aborted(signal, child).then(() => false)]) : exited;
      },
    };
  }
}
