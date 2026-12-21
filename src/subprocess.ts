import type { Readable, Writable } from "node:stream";

export interface TypstProcessOutcome {
  readonly exitCode: number | null;
  readonly signal: NodeJS.Signals | null;
}

export interface TypstProcessOutputRead {
  readonly text: string;
  readonly nextOffset: number;
  readonly lossy: boolean;
  readonly spillPath?: string;
}

export interface TypstProcessOutputReader {
  readFrom(fromByte: number): TypstProcessOutputRead;
}

export interface TypstProcessHandle {
  readonly pid: number;
  readonly stdin: Writable | undefined;
  readonly stdout: Readable | undefined;
  readonly stderr: Readable | undefined;
  readonly collected: {
    readonly stdout?: TypstProcessOutputReader;
    readonly stderr?: TypstProcessOutputReader;
  };
  readonly done: Promise<TypstProcessOutcome>;
  terminate(): void;
  waitForExit(signal?: AbortSignal): Promise<boolean>;
}

export interface TypstProcessSpec {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly stdio: {
    readonly stdin: "ignore" | "pipe" | { readonly data: string };
    readonly stdout: "pipe" | "inherit" | { readonly maxBytes: number };
    readonly stderr: "pipe" | "inherit" | { readonly maxBytes: number };
  };
  readonly graceMs: number;
  readonly signal?: AbortSignal | undefined;
  readonly env?: NodeJS.ProcessEnv | undefined;
}

export interface TypstProcessRuntime {
  resolveExecutable(
    command: string,
    env?: Readonly<Record<string, string>>,
    signal?: AbortSignal,
  ): Promise<string>;
  spawn(spec: TypstProcessSpec): Promise<TypstProcessHandle>;
}

// DSH returns a live handle synchronously and keeps the OS process ID private.
export type PreviewProcess = Omit<TypstProcessHandle, "pid" | "collected">;
export interface PreviewHost extends Pick<TypstProcessRuntime, "resolveExecutable"> {
  spawn(spec: TypstProcessSpec): PreviewProcess | Promise<PreviewProcess>;
}
