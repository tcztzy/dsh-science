import { createCssVariablesTheme, createHighlighterCoreSync } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import grammar from "@shikijs/langs/typst";

const theme = createCssVariablesTheme({ name: "dsh-science-typst" });
const colorName = (color: string | undefined) => /^var\(--shiki-(token-[a-z-]+)\)$/u.exec(color ?? "")?.[1];
const colors = new Set(theme.tokenColors?.flatMap(({ settings }) => {
  const name = colorName(settings.foreground);
  return name ? [name] : [];
}));
export const typstHighlightStyles = Array.from(colors, name =>
  `::highlight(dsh-science-typst-${name}) { color: var(--shiki-${name}); }`,
).join("\n");

let highlighter: ReturnType<typeof createHighlighterCoreSync> | undefined;

export function highlightTypst(content: HTMLElement) {
  if (!globalThis.CSS?.highlights || typeof Highlight !== "function") return;
  // This selector relies on DSH's native DOM. See docs/decisions/typst-highlighting.md for removal criteria.
  const code = content.querySelector("pre:not(.shiki) > code");
  if (!code?.textContent) return;
  const lines = code.querySelectorAll(":scope > .line");
  highlighter ??= createHighlighterCoreSync({
    themes: [theme], langs: grammar, engine: createJavaScriptRegexEngine({ forgiving: true }),
  });
  const { tokens } = highlighter.codeToTokens(code.textContent, {
    lang: "typst", theme: theme.name ?? "dsh-science-typst", tokenizeMaxLineLength: 1000,
  });

  // The registry is document-wide; each pane owns only the ranges it adds.
  const ranges: [string, Highlight, Range][] = [];
  lines.forEach((line, index) => {
    const text = line.firstChild;
    if (!(text instanceof Text) || text !== line.lastChild) return;
    const row = tokens[index];
    if (!row || row.map(token => token.content).join("") !== text.data) return;
    let end = 0;
    for (const token of row) {
      const start = end;
      end += token.content.length;
      const color = colorName(token.color);
      if (!color || start === end) continue;
      const name = `dsh-science-typst-${color}`;
      let group = CSS.highlights.get(name);
      if (!group) {
        group = new Highlight();
        CSS.highlights.set(name, group);
      }
      const range = content.ownerDocument.createRange();
      range.setStart(text, start);
      range.setEnd(text, end);
      group.add(range);
      ranges.push([name, group, range]);
    }
  });

  return () => {
    for (const [name, group, range] of ranges) {
      group.delete(range);
      if (!group.size) CSS.highlights.delete(name);
    }
  };
}
