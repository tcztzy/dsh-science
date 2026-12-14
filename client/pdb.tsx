import { CodeBlock } from "@deepseek-ai/dsh-client-ui-primitives";
import { PdbFilePane } from "./PdbFilePane";
import type { DocumentPreviewContent, TypstClientContext } from "./index";

interface DocumentBodyProps {
  content: DocumentPreviewContent;
  resourceAddress?: string;
  wrap: boolean;
  scrollportRef: (node: HTMLElement | null) => void;
}

export function registerPdb(ctx: Pick<TypstClientContext, "inject">): void {
  const previewId = "@tcztzy/dsh-science/pdb-preview";
  const codeId = "@tcztzy/dsh-science/pdb-code";
  const extensions = ["pdb", "cif", "mmcif", "sdf", "mol", "mol2", "xyz"];

  ctx.inject?.(["documentPreviews"], scope => {
    scope.effect(() => scope.documentPreviews.register({
      id: previewId, title: () => "Preview", extensions, loading: "bytes-complete",
    }), "science: PDB Preview option");
    scope.effect(() => scope.documentPreviews.register({
      id: codeId, title: () => "Code", extensions, loading: "text-pages", wrap: true,
    }), "science: PDB Code option");
    scope.effect(() => scope.slots.inject("sidebar.right.tab.document", () => scope.slots.register({
      name: "sidebar.right.tab.document", key: previewId,
    }, function PdbPreviewBody({ content, resourceAddress }: DocumentBodyProps) {
      const ext = resourceAddress?.split(/[?#]/u)[0].split(".").at(-1)?.toLowerCase() ?? "pdb";
      const format = ext === "mmcif" ? "cif" : ext === "mol" ? "sdf" : ext;
      if (content.kind !== "bytes") return null;
      if (content.data.length > 16 * 1024 * 1024) return <p role="status">This structure exceeds the 16 MiB preview limit.</p>;
      return <PdbFilePane data={content.data} format={format} />;
    })), "science: PDB Preview body");
    scope.effect(() => scope.slots.inject("sidebar.right.tab.document", () => scope.slots.register({
      name: "sidebar.right.tab.document", key: codeId,
    }, function PdbCodeBody({ content, wrap, scrollportRef }: DocumentBodyProps) {
      if (content.kind !== "text") return null;
      return <div className="dsh-science-source-code" data-wrap={wrap}>
        <CodeBlock code={content.text} lang="text" streaming={!content.eof} wrap={wrap} lineNumbers
          contentRef={scrollportRef} copyLabel="Copy" copiedLabel="Copied"
          toolbarLabels={{ codeLabel: "pdb", wrapLabel: "Wrap lines", unwrapLabel: "Unwrap lines" }} />
      </div>;
    })), "science: PDB Code body");
  });
}
