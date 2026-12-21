import { execFileSync } from "node:child_process";

export function openTar(input: Uint8Array) {
  return {
    list: execFileSync("tar", ["-tzf", "-"], { input, encoding: "utf8" }),
    read: (name: string) => execFileSync("tar", ["-xOzf", "-", name], { input }),
  };
}
