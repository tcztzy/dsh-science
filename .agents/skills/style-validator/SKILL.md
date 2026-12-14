---
name: style-validator
description: Run a fail-closed browser comparison of a DSH plugin surface with native DSH controls. Use before claiming native visual and interaction parity.
---

Compare the plugin and native reference in the same isolated DSH build. Use synthetic data, never the user's browser profile. Do not replace native primitives with local CSS.

Run one command: `uv run --script .agents/skills/style-validator/scripts/check.py CONTRACT.json OUTPUT_DIR`.

Use the contract described in [the script reference](scripts/contract.md). The script must exit zero. A missing selector, missing native source import, inaccessible theme, missing scenario, or failed observation is a failure, not a skip. Keep the JSON and screenshots. Inspect the paired screenshots for hierarchy and spacing separately; the automated result does not certify taste.

| Error | Fix |
|---|---|
| Missing JSX use / local CSS | Use the matching DSH primitive and variant. Remove local overrides. |
| Selector missing / theme not entered | Verify the isolated fixture and actual rendered theme before altering UI. |
| Computed style diff | Report shows `[native, plugin]`; check variant, size, then inherited theme context. Don't copy the reference CSS. |
| Overflow | Use the native dialog layout; let content wrap or scroll inside it. |
| Focus / Escape | Use the native dialog focus lifecycle; check order, dismiss, and focus return. |
| Comparison blocked | Fix the failed surface first, then rerun the full matrix. |
