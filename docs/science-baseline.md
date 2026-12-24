# Science baseline

This plugin extends the existing DeepSeek Harness composer, tool registry, permissions, sidebar tabs, and document previews. It does not ship a second workspace, terminal, Markdown, PDF, or Office stack.

| Claude Science capability | DSH baseline |
| --- | --- |
| Python and R | Project-locked Jupyter kernels through DSH's subprocess and sandbox services. Multiple PNG outputs use native attachments. An installed project environment is required. |
| Notebook | Run Python and R from the native sidebar through DSH's tool dispatcher after opening or creating a workspace .ipynb. Manual and agent cells share its kernel; different notebooks have separate state. Write current results back to the original file, and store historical executions once in execution_log. The session ZIP and version-specific replay remain available. |
| Artifacts and versions | Kernel plots are archived automatically. Publish other outputs with `publish_artifact`. Search by name, copy an exact reference, compare versions and restore a snapshot as a new version. Restoration copies bytes and records the parent without inventing execution history. |
| Visual feedback | Annotate original image pixels in preview; normalized coordinates plus text and a verified artifact ID are inserted into the native draft. No automatic model send. |
| Claude Science migration | Import active chats and private history directly from the local app. A separate portable export copies visible messages and saved versions for read-only use. Missing versions never resolve to the newest file. |
| Scientific views | Native document-preview extensions for local CSV/TSV, FASTA/CLUSTAL, interval tracks, Jupyter notebooks, and 3D structures. These are bounded previews, not a genome browser, alignment editor, or molecule sketcher. |
| Review | Asynchronous integrity checks and explicit numeric claim checks against exact archived JSON, CSV/TSV and the captured output of the cell that produced an exact artifact version. Checks independently read the reported value from the archived draft; findings link to the evidence version. Automatic prose interpretation, citation support, and clean replay are not judged. |
| Manuscripts, integrations, and compute | Reuse DSH’s native file UI, Markdown/PDF/Office viewers, workspace, skills/MCP, and shell. Public DOI, PMID and CID lookup uses DSH’s web provider; DOI title identity does not establish citation support. Managed scientific connector catalog, specialized LaTeX writing/preview, cloud publication, and remote persistent kernels/HPC orchestration are not included. |

## Continue a local Claude Science conversation

Open **Notebook → Imported → Import conversations**. On Desktop versions with native full-screen onboarding, Science checks for unimported, visible local conversations after onboarding completes or is skipped, then shows one optional notification. It does not import automatically. DSH reads `operon-cli.db` from `~/.claude-science` on the DSH host. Set `DSH_SCIENCE_CLAUDE_DIR` before starting DSH to select another local data directory. The importer opens SQLite read-only.

Choose an existing DSH workspace. Search for individual conversations or select all unimported conversations, including hidden ones. The client sends up to 50 IDs per batch. Open the result to continue in Science Mode. Each original root ID identifies one DSH session. Importing again does not merge later edits from Claude Science.

- Continuing a chat can send its text, figure annotations, images, tool arguments and results to the selected model. Import makes no model request and never executes old tools. Only completed calls with matching results in the same frame enter chat history. Unmatched calls, hidden prompts and thinking never enter the active conversation; retain non-projected source evidence separately in a native informational record.
- DSH saves supported inline and local images in user messages and tool results through its attachment service. Text-only models receive image placeholders. Missing files are reported. Profiles without attachment storage keep verified original images as source evidence.
- Each child with a known parent in the imported tree becomes a separate historical DSH subagent session. Its transcript stays out of the parent's model context. The parent retains any results returned to it. Import does not restart delegated agents.
- **Notebook → Imported** reads the native transcript, tool activity, delegated messages and available image downloads. **Artifacts** opens exact versions. Files are verified by length and SHA-256. The import reports missing files and retains their references.
- Native sessions own conversation history; the import records only otherwise unrepresented source evidence and verified image references, not another complete transcript. Science stores artifact metadata in `$DSH_HOME/science/science.db` (default `~/.dsh`). Tool inputs and outputs can contain secrets. The importer excludes account credentials and global settings tables.
- Workspace files outside the archive, live variables and remote resources are not transferred. Prepare the target kernel environment before running new cells.

Retry an interrupted import from the unchanged Claude Science source in the same workspace. Verified artifacts and descendants are saved before the root; the root is published and attached only after all work completes. Retry compares stored events with the reconstructed native seed and appends only a matching missing suffix; conflicts are refused. A completed root can be attached on retry without rereading the source. No duplicate journal or transcript table is stored.

## Export a portable read-only transcript

With a prepared DSH project, create a new folder within it using:

```sh
dsh-science-export-claude --data-dir /path/to/claude-science-data \
  --session <exact-root-session-uuid> --output ./claude-import
```

This adapter reads the observed standalone `operon-cli.db` format and the corresponding artifact files, never modifies the database, and copies only the selected session into a new folder. It does not retrieve data from the cloud or export model thinking, prompts, transient tool output, or the workspace. If older version objects are absent, it cannot reconstruct them.

In a DSH session for that workspace, run `import_claude_science` with `path: "claude-import/claude-science.json"`. Open **Notebook → Imported** for the read-only conversation or **Artifacts** for the versioned files. The importer rejects changed bytes and will not match a version by filename. Executed local DSH code and imported Claude reconstructions are separately labeled.

The exporter keeps visible messages in full. It stops with an error if a source message exceeds 1,048,576 characters of JSON or the manifest exceeds 12 MiB.

Replay bundles contain the archived output, captured lock/manifest files, and recorded notebook or source where available. Declared inputs are hashed but not copied by default. The bundle is evidence for a replay, not proof that a clean replay worked.

## Review an exact statement

1. Publish the draft (`.md`, `.txt`, `.tex`, or `.typ`) and its evidence (`.json`, `.csv`, or `.tsv`) as artifacts.
2. Queue `review_claims` with the exact report version. Each claim names an evidence version, an exact text fragment before and after the reported number, and its measurement: a JSON Pointer, a percentage computed from two JSON Pointers, a table row count with optional exact column filters, or a numeric excerpt from the artifact’s producing cell output (`cell_output`; provide its own `before` and `after`). The latter never substitutes output from a nearby run. It compares what the producing cell reported, not whether the code applied that parameter.
3. Open **Artifacts** from the right sidebar, select the report and open **Review**. A mismatch shows both values and links to the archived evidence. Missing, ambiguous or invalid evidence remains unverified.

For example, an archived draft saying “Among 20 evaluated cases” paired with `{"evaluated":18}` yields a mismatch for `before: "Among "`, `after: " evaluated cases"`, and `measure: {"type":"json_value","pointer":"/evaluated"}`.

## Remote execution boundary

DSH provides a matching SSH filesystem, subprocess and sandbox stack in custom POSIX profiles. This plugin reads workspace files locally. In a profile with an SSH provider, kernels and file capture are disabled. Typst preview reads and compiles files on the DSH host. It never sends local source to the SSH provider. For computation on a remote system, run DSH on the designated execution host with a prepared project environment and expose its loopback Web UI only through your approved SSH connection. Cluster scheduler integration, resource limits, and long-running jobs require a separate site-specific check; this plugin does not allocate nodes or submit cluster jobs.

A completed review can download an evidence packet from the same Review panel. The packet contains the exact archived report, the selected evidence versions, their hashes and the checked findings (including the matching cell-output excerpt when available). It does not export the conversation or full execution log, nor upload the bundle. Inspect these files before sharing.
