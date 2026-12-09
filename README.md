# @tcztzy/dsh-science

Typst writing tools for a DeepSeek Harness plugin: PDF preview with live refresh,
DSH-native Code and Plain text, and source-linked quotes with optional comments.
Reloading a PDF preserves the current page and scroll offset on that page.

## Integration

- Import `registerTypst` from `@tcztzy/dsh-science/client` in the DSH client
  bundle. Pass the DSH context and a function that builds the host URL from
  `(sessionId, params)`. Bundle this TSX entry with Vite (including inline CSS
  and the PDF.js worker), externalizing React and the
  DSH `@deepseek-ai/dsh-client-ui-primitives` module so DSH supplies them.
  The host supplies the same slot, right-sidebar and user-text services used
  by its other client code; document preview registration uses the native
  `documentPreviews` service.
- On the host, `TypstPreviewRuntime` renders a workspace file and locates PDF
  quotes in Typst source. Give it your process runner and workspace
  configuration. `handleTypstRequest` implements the matching HTTP protocol;
  supply authorized workspace lookup, body reading, JSON responses, and the
  host lifetime. Call `runtime.close()` when the host is disposed.
- `@tcztzy/dsh-science/contracts` exports the request and response schemas.
- Install Tinymist on the host for PDF-to-source lookup. Typst CLI remains
  available as a fallback for rendering.

The package has no dependency on GeePilot. It is integrated by a DSH plugin;
it is not an additional plugin to enable alongside GeePilot.

## Build and pack

Run `npm ci` to install dependencies and build the Node entry, or
`npm run build` to rebuild. Run `npm pack` to create the release tarball. The tarball ships the Node runtime,
DSH client entry and styles, and the Typst parser WASM with its notices.
