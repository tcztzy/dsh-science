# Typst code preview in DSH

The document menu defaults to **Typst** for the compiled PDF. Science delegates **Code** to DSH’s document code slot and leaves **Plain text** to DSH’s text fallback.

DSH owns the read-only CodeMirror `code.viewer`, layout, theme, search, copy and navigation. Attach the existing `@lezer-grammars/typst` language only to Code for Typst files. The published 0.4.0-rc.1 and 0.4.0-rc.2 builds expose the necessary CodeMirror classes through internal chunk exports. Keep these names and shape checks in [typst-language.ts](../../client/typst-language.ts). If the build differs, leave native source navigation usable without syntax coloring.

When updating DSH, check that keywords and numbers have distinct colors. Verify line jumps from PDF quotes, wrapping, copying and scroll restoration through the original scrollport and navigation callbacks.
