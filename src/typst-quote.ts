import { readFile } from "node:fs/promises";

interface Node {
  readonly kind: string;
  readonly from: number;
  readonly to: number;
  readonly children: readonly Node[];
}

interface SyntaxModule {
  memory: { buffer: ArrayBuffer };
  alloc(size: number): number;
  dealloc(pointer: number, size: number): void;
  kinds(): number;
  kinds_len(): number;
  source_new(pointer: number, size: number): number;
  source_free(handle: number): void;
  source_tree(handle: number): number;
  tree_len(): number;
}

// The preview runtime is Node-only and deliberately does not load DOM types.
declare const WebAssembly: {
  instantiate(bytes: Uint8Array): Promise<{ instance: { exports: SyntaxModule } }>;
};

const parserUrl = new URL("../vendor/typst-syntax/typst-syntax.wasm", import.meta.url);
let parser: Promise<{ wasm: SyntaxModule; kinds: string[] }> | undefined;

async function parse(source: string): Promise<Node> {
  parser ??= readFile(parserUrl).then(async (bytes) => {
    const { instance } = await WebAssembly.instantiate(Uint8Array.from(bytes));
    const wasm = instance.exports;
    const pointer = wasm.kinds();
    const kinds = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, pointer, wasm.kinds_len())).split("\n");
    return { wasm, kinds };
  });
  const { wasm, kinds } = await parser;
  const bytes = new TextEncoder().encode(source);
  const pointer = wasm.alloc(bytes.length);
  let handle: number;
  try {
    new Uint8Array(wasm.memory.buffer, pointer, bytes.length).set(bytes);
    handle = wasm.source_new(pointer, bytes.length);
  } finally {
    wasm.dealloc(pointer, bytes.length);
  }
  if (!handle) throw new Error("Typst could not parse the source.");
  try {
    // The pinned parser returns postorder records: kind, UTF-16 start/end,
    // and subtree size measured in u32 slots.
    const treePointer = wasm.source_tree(handle);
    const tree = new Uint32Array(wasm.memory.buffer, treePointer, wasm.tree_len());
    const stack: { node: Node; size: number }[] = [];
    for (let i = 0; i < tree.length; i += 4) {
      const size = tree[i + 3]!;
      const children: Node[] = [];
      for (let remaining = size - 4; remaining > 0;) {
        const child = stack.pop()!;
        children.push(child.node);
        remaining -= child.size;
      }
      stack.push({
        node: { kind: kinds[tree[i]!]!, from: tree[i + 1]!, to: tree[i + 2]!, children: children.reverse() },
        size,
      });
    }
    if (stack.length !== 1) throw new Error("Typst returned an invalid syntax tree.");
    return stack[0]!.node;
  } finally {
    wasm.source_free(handle);
  }
}

interface Token {
  readonly text: string;
  readonly from: number;
  readonly to: number;
  readonly space: boolean;
  readonly paragraph?: boolean;
}

function* plain(text: string, offset = 0): Generator<Token> {
  // Omit only the two layout characters this matcher treats as discretionary.
  // Joiners, directional controls and other source characters stay significant.
  const pattern = /[\p{White_Space}\u00ad\u200b]+|[^\p{White_Space}\u00ad\u200b]/gu;
  for (const match of text.matchAll(pattern)) {
    if (/^[\u00ad\u200b]+$/u.test(match[0])) continue;
    const from = offset + match.index;
    yield { text: match[0], from, to: from + match[0].length, space: /\p{White_Space}/u.test(match[0]) };
  }
}

/** Walk parsed markup, not raw delimiters. Null is an opaque output boundary. */
function* project(root: Node, source: string, anchor: number): Generator<Token | null> {
  const pending: (Node | null)[] = [root];
  while (pending.length) {
    const node = pending.pop();
    if (!node) { yield null; continue; }
    if (node.to <= anchor) continue;
    const { kind, from, to, children } = node;
    if (kind === "Markup" || kind === "Strong" || kind === "Emph") {
      for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]!);
    } else if (kind === "Text" || kind === "Space" || kind === "Link") {
      yield* plain(source.slice(from, to), from);
    } else if (kind === "Escape" || kind === "Shorthand" || kind === "Linebreak" || kind === "Parbreak") {
      const raw = source.slice(from, to);
      const text = kind === "Escape"
        ? (raw.startsWith("\\u{") ? String.fromCodePoint(Number.parseInt(raw.slice(3, -1), 16)) : raw.slice(1))
        : kind === "Shorthand" ? ({ "~": "\u00a0", "--": "–", "---": "—", "...": "…", "-?": "\u00ad" } as Record<string, string>)[raw]
        : "\n";
      if (text === undefined) yield null;
      else if (text !== "\u00ad" && text !== "\u200b") {
        yield { text, from, to, space: /\p{White_Space}/u.test(text), ...(kind === "Parbreak" ? { paragraph: true } : {}) };
      }
    } else if (!["Star", "Underscore", "LineComment", "BlockComment", "Label", "Shebang"].includes(kind)) {
      // A point inside the content argument of a call or a heading can still
      // name its literal markup. Do not project across an evaluated boundary.
      if (anchor >= from) {
        const containing = children.find(child => child.from <= anchor && anchor < child.to);
        if (containing) { pending.push(null, containing); continue; }
      }
      yield null;
    }
  }
}

/** Match the entire selection at an anchored Typst source offset, not elsewhere. */
export async function parsedQuoteEnd(source: string, start: number, selected: string): Promise<number | undefined> {
  const tokens = project(await parse(source), source, start);
  let current = tokens.next().value;
  while (current && current.to <= start) current = tokens.next().value;
  if (!current || current.from !== start) return;
  let end = start;
  for (const token of plain(selected.trim())) {
    if (token.space) {
      const wraps = /[\r\n\u2028]/u.test(token.text);
      if (current?.space) {
        do {
          if (current.paragraph && !wraps) return;
          end = current.to;
          current = tokens.next().value;
        } while (current?.space);
      } else if (!wraps || current === null) return;
    } else {
      if (!current || current.text !== token.text) return;
      end = current.to;
      current = tokens.next().value;
    }
  }
  return end > start ? end : undefined;
}


/** Resolve only a literal path in the exact image call reported by Tinymist. */
export async function parsedImagePath(source: string, offset: number): Promise<string | undefined> {
  let node: Node | undefined = await parse(source);
  while (node) {
    const [callee, args] = node.children;
    if (node.kind === "FuncCall" && callee?.kind === "Ident" &&
        callee.from === offset && source.slice(callee.from, callee.to) === "image") {
      const path = args?.children.find(child => !["LeftParen", "Space", "LineComment", "BlockComment"].includes(child.kind));
      if (path?.kind !== "Str") return;
      try {
        const value: unknown = JSON.parse(source.slice(path.from, path.to));
        if (typeof value === "string" && /\.(png|svg)$/iu.test(value)) return value;
      } catch {
        // Don't guess the value of a Typst-specific string escape.
      }
      return;
    }
    node = node.children.find(child => child.from <= offset && offset < child.to);
  }
}
