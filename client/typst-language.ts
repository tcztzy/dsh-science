import { parser } from "@lezer-grammars/typst";
import type { ClientContext } from "./slots";

// Internal exports of the published rc.1 and rc.2 code.viewer chunks. Never replace the
// editor or install an extension from a separate copy of CodeMirror.
interface ViewerChunk {
  x?: { findFromDOM(node: HTMLElement): {
    scrollDOM: HTMLElement;
    state: { readOnly: boolean };
    dispatch(transaction: { effects: unknown }): void;
  } | null };
  n?: { define(config: { name: string; parser: typeof parser }): unknown };
  j?: { appendConfig: { of(extension: unknown): unknown } };
}
interface Modules {
  loadCache: Map<string, { exports?: ViewerChunk }>;
}

const highlighted = new WeakSet();
const languages = new WeakMap<object, unknown>();

export function highlightTypst(ctx: ClientContext, port: HTMLElement) {
  try {
    const chunk = ctx.get?.<Modules>("modules")?.loadCache?.get(
      "@deepseek-ai/dsh-client-ui-code-viewer/client.code-viewer.js",
    )?.exports;
    if (typeof chunk?.x?.findFromDOM !== "function" || typeof chunk.n?.define !== "function" ||
        typeof chunk.j?.appendConfig?.of !== "function") return;
    const view = chunk.x.findFromDOM(port);
    if (!view || view.scrollDOM !== port || view.state?.readOnly !== true ||
        typeof view.dispatch !== "function" || highlighted.has(view)) return;
    const language = languages.get(chunk.n) ?? chunk.n.define({ name: "typst", parser });
    languages.set(chunk.n, language);
    view.dispatch({ effects: chunk.j.appendConfig.of(language) });
    highlighted.add(view);
  } catch {
    // A different build may have incompatible exports. Keep the native plain source viewer.
  }
}
