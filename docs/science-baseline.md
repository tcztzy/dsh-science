# Science baseline

This plugin extends the existing DeepSeek Harness composer, tool registry, permissions, sidebar tabs, and document previews. It does not ship a second workspace, terminal, Markdown, PDF, or Office stack.

| Claude Science capability | DSH baseline |
| --- | --- |
| Python and R | Project-locked Jupyter kernels through DSH's subprocess and sandbox services. Multiple PNG outputs use native attachments. An installed project environment is required. |
| Notebook | The Science tab shows original cell code and output as it runs. Export one kernel generation as an `ipynb`; outputs are cleared and hidden state is not inferred. Direct user cell execution from this panel is not implemented. |
| Artifacts and versions | Kernel plots are archived automatically; publish other outputs with `publish_artifact`. Versions freeze bytes and use exact IDs. The native side tab shows code, history, environment and review; snapshot, metadata, and replay bundle can be downloaded. |
| Visual feedback | Annotate original image pixels in preview; normalized coordinates plus text and a verified artifact ID are inserted into the native draft. No automatic model send. |
| Claude Science migration | A bounded read-only local export plus a DSH import tool preserve available saved versions and visible conversation context. The original UUID and hash are retained. Reopens the exact version from imported links and pins; never resolves a missing old version to the latest. Imported context is read-only, not inserted into the model conversation. |
| Scientific views | Native document-preview extensions for local CSV/TSV, FASTA/CLUSTAL, interval tracks, Jupyter notebooks, and 3D structures. These are bounded previews, not a genome browser, alignment editor, or molecule sketcher. |
| Review | Asynchronous integrity checks and explicit numeric claim checks against exact archived JSON, CSV/TSV and the captured output of the cell that produced an exact artifact version. Checks independently read the reported value from the archived draft; findings link to the evidence version. Automatic prose interpretation, citation support, and clean replay are not judged. |
| Manuscripts, integrations, and compute | Reuse DSH’s native file UI, Markdown/PDF/Office viewers, workspace, skills/MCP, and shell. Public DOI, PMID and CID lookup uses DSH’s web provider; DOI title identity does not establish citation support. Managed scientific connector catalog, specialized LaTeX writing/preview, cloud publication, and remote persistent kernels/HPC orchestration are not included. |

## Migrate a standalone Claude Science session locally

With a prepared DSH project, create a new folder within it using:

```sh
dsh-science-export-claude --data-dir /path/to/claude-science-data \
  --session <exact-root-session-uuid> --output ./claude-import
```

This adapter reads the observed standalone `operon-cli.db` format and the corresponding artifact files, never modifies the database, and copies only the selected session into a new folder. It does not retrieve data from the cloud or export model thinking, prompts, transient tool output, or the workspace. If older version objects are absent, it cannot reconstruct them.

In a DSH session for that workspace, run `import_claude_science` with `path: "claude-import/claude-science.json"`. Open **Notebook → Imported** for the read-only conversation or **Artifacts** for the versioned files. The importer rejects changed bytes and will not match a version by filename. Executed local DSH code and imported Claude reconstructions are separately labeled.

The exporter keeps visible messages in full. It stops with an error if a source message exceeds 1,048,576 characters of JSON or the manifest exceeds 12 MiB.

Retry an interrupted import in the same workspace. Until DSH finishes saving the conversation, the importer keeps the intended events in `pending-import.json` in the session archive. If the source leaves the Claude conversation list after DSH creates the session, select **Resume interrupted import** in the import dialog. On retry the importer checks the saved events against that file and appends only the missing events. If they differ, it stops without modifying the conversation. Once the write succeeds, it removes the file. If only workspace attachment failed, retrying attaches the saved session directly.

Replay bundles contain the archived output, captured lock/manifest files, and recorded notebook or source where available. Declared inputs are hashed but not copied by default. The bundle is evidence for a replay, not proof that a clean replay worked.

## Review an exact statement

1. Publish the draft (`.md`, `.txt`, `.tex`, or `.typ`) and its evidence (`.json`, `.csv`, or `.tsv`) as artifacts.
2. Queue `review_claims` with the exact report version. Each claim names an evidence version, an exact text fragment before and after the reported number, and its measurement: a JSON Pointer, a percentage computed from two JSON Pointers, a table row count with optional exact column filters, or a numeric excerpt from the artifact’s producing cell output (`cell_output`; provide its own `before` and `after`). The latter never substitutes output from a nearby run. It compares what the producing cell reported, not whether the code applied that parameter.
3. Find the result in **Notebook → Artifacts → Review**. A mismatch shows both values and opens the archived evidence; absent, ambiguous or invalid evidence is not verified. Nothing is silently corrected.

For example, an archived draft saying “Among 20 evaluated cases” paired with `{"evaluated":18}` yields a mismatch for `before: "Among "`, `after: " evaluated cases"`, and `measure: {"type":"json_value","pointer":"/evaluated"}`.

## Remote execution boundary

DSH provides a matching SSH filesystem, subprocess and sandbox stack in custom POSIX profiles. This plugin's kernels and file capture still use local coordinates, so they refuse to run in a mixed local-DSH/remote-provider profile rather than accidentally reading a local file with the same path. For computation on a remote system, run DSH on the designated execution host with a prepared project environment and expose its loopback Web UI only through your approved SSH connection. Cluster scheduler integration, resource limits, and long-running jobs require a separate site-specific check; this plugin does not allocate nodes or submit cluster jobs.

A completed review can download an evidence packet from the same Review panel. The packet contains the exact archived report, the selected evidence versions, their hashes and the checked findings (including the matching cell-output excerpt when available). It does not export the conversation or full execution log, nor upload the bundle. Inspect these files before sharing.
