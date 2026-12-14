import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('dsh-science packs its public entry points and Typst parser independently', () => {
  const root = new URL('../', import.meta.url);
  const [pack] = JSON.parse(execFileSync('npm', [
    'pack', '--dry-run', '--json', '--ignore-scripts',
  ], { cwd: fileURLToPath(root), encoding: 'utf8' }));
  const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const files = new Set(pack.files.map(entry => entry.path));
  assert.equal(pack.name, '@tcztzy/dsh-science');
  assert.ok(!Object.keys(manifest.dependencies).some(name => name.startsWith('@geepilot/')));
  for (const entry of Object.values(manifest.exports)) {
    for (const target of typeof entry === 'string' ? [entry] : Object.values(entry)) {
      assert.ok(files.has(target.slice(2)), `Missing dsh-science export: ${target}`);
    }
  }
  assert.ok(![...files].some(path => /^lib\/plot(?:[-.]|$)/.test(path)));
  for (const path of ['vendor/typst-syntax/typst-syntax.wasm', 'vendor/typst-syntax/NOTICE-Typst', 'LICENSE-MIT', 'LICENSE-3Dmol', 'tools/figure-source.mjs', 'lib/figure-source.js', 'lib/kernel-tools.js', 'tools/jupyter-bridge.py', 'tools/export-claude-science.mjs', 'docs/science-baseline.md', 'lib/claim-review.js', 'lib/science-lookup.js']) {
    assert.ok(files.has(path), `Missing dsh-science asset: ${path}`);
  }
});
