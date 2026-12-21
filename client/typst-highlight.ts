import { createCssVariablesTheme, createHighlighterCoreSync } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import grammar from "@shikijs/langs/typst";

const themeName = "dsh-science-typst";
const theme = createCssVariablesTheme({ name: themeName });
const colors = new Map<string, string>();
for (const { settings } of theme.tokenColors ?? []) {
  const color = settings.foreground;
  const token = color?.match(/^var\(--shiki-(token-[a-z-]+)\)$/u);
  if (color && token) colors.set(color, `${themeName}-${token[1]}`);
}
export const typstHighlightStyles = Array.from(colors, ([color, name]) =>
  `::highlight(${name}) { color: ${color}; }`,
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
    lang: "typst", theme: themeName, tokenizeMaxLineLength: 1000,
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
      const name = token.color && colors.get(token.color);
      if (!name || start === end) continue;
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
