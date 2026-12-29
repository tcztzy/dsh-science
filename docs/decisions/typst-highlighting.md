# Typst code preview in DSH

DSH owns the read-only CodeMirror `code.viewer`, layout, theme, search, copy and navigation. Attach the existing `@lezer-grammars/typst` language only to the Typst view. The published 0.4.0-rc.1 build exposes the necessary CodeMirror classes through internal chunk exports. Keep these names and shape checks in [typst-language.ts](../../client/typst-language.ts). If the build differs, leave native source navigation usable without syntax coloring.

When updating DSH, check that keywords and numbers have distinct colors. Verify line jumps from PDF quotes, wrapping, copying and scroll restoration through the original scrollport and navigation callbacks.
