# Typst syntax highlighting in DSH

## Decision

Keep DSH's native `CodeBlock` in the file sidebar. Shiki tokenizes Typst and the CSS Custom Highlight API colors ranges in the existing text nodes. DSH still owns line numbers, wrapping, selection, and copy.

## Alternatives tried

- **Add Typst to DSH.** Register the file extension and load the Shiki grammar in DSH. This gives native highlighting; carrying the change locally means rebuilding DSH and maintaining a patch.
- **Render the source in Science.** Use Shiki to render a separate Typst code view. This gives the plugin control over highlighting and makes it responsible for matching the native sidebar's appearance and behavior.
- **Color the native text.** Keep the built-in view and add colors to its existing text. This keeps the sidebar behavior in DSH. The plugin depends on the native code block's DOM structure and theme variables, so changes to either can require updating the overlay.

## When to remove the overlay

Use native Typst highlighting once the minimum supported DSH version provides it in the file sidebar. If that version instead lets plugins register grammars for the native file view, register Typst there and remove the overlay.

To verify the change, open a `.typ` file and switch to **Code** in the sidebar. Check syntax colors, line numbers, wrapping, and copy. **Plain text** stays uncolored.
