# Contract

A JSON object with these keys:

- `url`: same-build isolated DSH page, bound to localhost. May contain a transient login URL. Never save the contract with login tokens to Git.
- `primitives`: map from DOM comparison names to the actual named exports used from `@deepseek-ai/dsh-client-ui-primitives`. Include at least `primary`, `secondary` and any additional control such as `select`.
- `sources`: repo-relative TS/TSX files implementing the new surface, resolved relative to the current working directory.
- `theme`: separate `light` and `dark` entries. Each has a `steps` list of exact selectors to click (possibly empty) and a `selector` proving the actual application theme is selected (e.g. `html[data-theme="dark"]`). Playwright also sets the browser color scheme.
- `native`, `plugin`: each has `open` (an ordered list of selectors to click; last is the opener restored after Escape), `dialog` (unique focused modal selector), `controls` (map with the same keys as `primitives`), and `focusOrder` (all focusable elements in their expected cycle, as a list of selectors starting at the element focused when the dialog opens).

Both pages must run the same authenticated isolated server; use fresh output directories. The script checks fixed 390×844, 768×900 and 1440×1000 viewports in both themes. Desktop integration and the semantic behavior of importing data require separate integration tests.
