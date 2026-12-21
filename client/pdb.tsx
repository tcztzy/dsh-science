import { PdbFilePane } from "./PdbFilePane";
import { registerSourceFile, type TypstClientContext } from "./index";
import { artifactExtension } from "../src/artifact-reference";

export function registerPdb(ctx: Pick<TypstClientContext, "inject">): void {
  const extensions = ["pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz"];
  ctx.inject?.(["documentPreviews"], scope => {
    registerSourceFile(scope, "pdb", extensions, function PdbPreviewBody({ content, resourceAddress }) {
      const ext = artifactExtension(resourceAddress?.split(/[?#]/u)[0] ?? "pdb");
      const format = ext === "mmcif" ? "cif" : ext === "mol" ? "sdf" : ext;
      if (content.kind !== "bytes") return null;
      if (content.data.length > 16 * 1024 * 1024) return <p role="status">This structure exceeds the 16 MiB preview limit.</p>;
      return <PdbFilePane data={content.data} format={format} />;
    });
  });
}
