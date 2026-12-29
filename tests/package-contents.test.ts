import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempDisposableSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { expect, it } from "vitest";
import manifest from "../package.json" with { type: "json" };

it("ships the bundled client and loads the Node entry points without dev dependencies", () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), "dsh-science-pack-"));
  const archive = execFileSync("npm", [
    "pack", "--silent", "--ignore-scripts", "--pack-destination", temp.path,
  ], { encoding: "utf8" }).trim();
  execFileSync("tar", ["-xzf", archive], { cwd: temp.path });
  const root = join(temp.path, "package");
  expect(existsSync(join(root, "client"))).toBe(false);
  const entries = Object.values(manifest.exports).flatMap(entry =>
    typeof entry === "string" ? [entry] : Object.values(entry));
  for (const file of [
    ...entries, ...Object.values(manifest.bin), manifest.dsh.bundle.patch,
    "tools/jupyter-bridge.py", "vendor/typst-syntax/typst-syntax.wasm",
    "LICENSE", "NOTICE", "LICENSE-MIT", "LICENSE-3Dmol", "lib/THIRD-PARTY-LICENSES.md",
    "vendor/typst-syntax/LICENSE-LibrePaper", "vendor/typst-syntax/LICENSE-Typst", "vendor/typst-syntax/NOTICE-Typst",
  ]) {
    expect(statSync(join(root, file)).isFile(), file).toBe(true);
  }

  const licenses = readFileSync(join(root, "lib/THIRD-PARTY-LICENSES.md"), "utf8");
  expect(licenses).toContain("## @lezer-grammars/typst ");
  expect(licenses).not.toMatch(/^## (?:pdfjs-dist|@codemirror\/|@shikijs\/|shiki )/mu);

  // Only consumer dependencies should be visible to the unpacked entry points.
  for (const name of Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies })) {
    const target = join(temp.path, "node_modules", name);
    mkdirSync(dirname(target), { recursive: true });
    symlinkSync(resolve("node_modules", name), target, "junction");
  }
  expect(execFileSync(process.execPath, [manifest.bin["dsh-science-export-claude"], "--help"],
    { cwd: root, encoding: "utf8" })).toContain("Usage: dsh-science-export-claude");
  const figure = join(temp.path, "plot.svg");
  const cli = manifest.bin["dsh-figure-source"];
  writeFileSync(figure, '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  execFileSync(process.execPath, [cli, figure, "plots/summary.R"], { cwd: root });
  expect(execFileSync(process.execPath, [cli, figure], { cwd: root, encoding: "utf8" })).toBe("plots/summary.R\n");
  execFileSync(process.execPath, ["--input-type=module", "-e", `
    import "${manifest.name}";
    import "${manifest.name}/runtime";
    import "${manifest.name}/contracts";
  `], { cwd: root });
});
