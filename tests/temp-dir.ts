import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { onTestFinished } from "vitest";

export function tempDir() {
  const dir = mkdtempDisposableSync(join(tmpdir(), "dsh-science-test-"));
  onTestFinished(() => dir.remove());
  return dir.path;
}
