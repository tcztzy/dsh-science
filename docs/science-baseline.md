# Science baseline

This plugin extends the existing DeepSeek Harness composer, tool registry, permissions, sidebar tabs, and document previews. It does not ship a second workspace, terminal, Markdown, PDF, or Office stack.

| Claude Science capability | DSH baseline |
| --- | --- |
| Python and R | Project-locked Jupyter kernels through DSH's subprocess and sandbox services. Multiple PNG outputs use native attachments. An installed project environment is required. |
| Notebook | Run Python and R from the native sidebar through DSH's tool dispatcher after opening or creating a workspace .ipynb. Manual and agent cells share its kernel; different notebooks have separate state. Write current results back to the original file, and store historical executions once in execution_log. The session ZIP and version-specific replay remain available. |
| Artifacts and versions | Kernel plots are archived automatically. Publish other outputs with `publish_artifact`. Search by name, copy an exact reference, compare versions and restore a snapshot as a new version. Restoration copies bytes and records the parent without inventing execution history. |
| Visual feedback | Scientific annotations use native draft References. Saved numbered pins and document highlights remain actionable in the preview and draft. Notes carry verified sources, full text and locations; same-version image notes share one clean attachment per message. Ordinary chat retains native Quote. Sending remains explicit. |
| Claude Science migration | Import active chats and private history directly from the local app. A separate portable export copies visible messages and saved versions for read-only use. Missing versions never resolve to the newest file. |
| Scientific views | Use native DSH spreadsheet previews for CSV/TSV; Science extends document previews for FASTA/CLUSTAL, interval tracks, Jupyter notebooks, and 3D structures. These are bounded previews, not a genome browser, alignment editor, or molecule sketcher. |
| Review | Explicit asynchronous review of an exact artifact selection, session or project in an independent native Review Session. Scoped original-source reads, basic arithmetic/statistical recomputation and trusted artifact publication use only `review_evidence`, `review_calculate` and `review_publish`. Evidence is read-only; fork or external execution that cannot enforce the restrictions does not run. Existing deterministic integrity and explicit numeric checks remain separate from model judgments. |
| Manuscripts, integrations, and compute | Reuse DSH’s native file UI, Markdown/PDF/Office viewers, workspace, skills/MCP, and shell. Public DOI, PMID and CID lookup uses DSH’s web provider; DOI title identity does not establish citation support. Managed scientific connector catalog, specialized LaTeX writing/preview, cloud publication, and remote persistent kernels/HPC orchestration are not included. |

## Continue a local Claude Science conversation

Open **Notebook → Imported → Import conversations**. On Desktop versions with native full-screen onboarding, Science checks for unimported, visible local conversations after onboarding completes or is skipped, then shows one optional notification. It does not import automatically. DSH reads `operon-cli.db` from `~/.claude-science` on the DSH host. Set `DSH_SCIENCE_CLAUDE_DIR` before starting DSH to select another local data directory. The importer opens SQLite read-only.

Search for individual conversations, select a source project or select all unimported conversations, including hidden ones. Unassigned conversations form a separate group. The source project ID and name stay in the local import record for provenance. Source instructions and settings do not transfer. To combine sources, choose one destination and confirm the merge.

Choose an existing DSH project or use DSH’s folder picker to create one. A single named source supplies the suggested project name. You can edit it or use the folder name. If the folder is already a project’s main directory, use that project or choose a different folder. Existing project settings stay intact. If creation succeeds but renaming or importing fails, reuse the new project. Manage extra directories in DSH’s project editor.

The client sends up to 50 IDs per batch. The DSH session list refreshes once after the last attempted batch, including when only some conversations were imported. Choose **Done** to return to the list or **Open** to continue a conversation in Science Mode. Each original root ID identifies one DSH session. New imports use the selected workspace’s default environment main directory. Importing again does not merge later edits from Claude Science.

- Continuing a chat can send its text, figure annotations, images, tool arguments and results to the selected model. Import makes no model request and never executes old tools. Only completed calls with matching results in the same frame enter chat history. Unmatched calls, hidden prompts and thinking never enter the active conversation; retain non-projected source evidence separately in a native informational record.
- DSH saves supported inline and local images through its attachment service. Tool-result text and images stay with their original result, not a new user message. Host preview descriptions and notices remain source evidence. A missing preview can use the verified original of its explicitly saved artifact version. Text-only models receive image placeholders. Other missing files remain unavailable; profiles without attachment storage retain verified images as source evidence.
- Each child with a known parent in the imported tree becomes a separate historical DSH subagent session. Its transcript stays out of the parent's model context. The parent retains any results returned to it. Import does not rerun delegated tasks.
- **Notebook → Imported** reads the native transcript, tool activity, delegated messages and available image downloads. For new local imports, assistant image and file targets naming verified available versions use ordinary Markdown with absolute paths to read-only hard links at `$DSH_HOME/science/artifact-versions/<version UUID>/<original filename>`. Only those versions get named links. Each link shares the read-only SHA-256 object’s bytes and permissions. DSH can include the absolute path when quoting a link in a draft. Moving DSH Home or switching machines can break these paths. DSH handles preview, lightbox, selection and original-name download. Science cards retain the exact version, source and annotation actions. Original source text and version associations are retained. Missing references remain unchanged. Science never substitutes the latest version.
- DSH saves the conversation and initializes its title and permissions. New nonempty imports reserve the first system message for DSH to replace on the first follow-up. It contains no source instructions and does not count as an imported message. Science stores artifact metadata in `$DSH_HOME/science/science.db` (default `~/.dsh`). A native import record keeps source evidence and image references omitted from chat history. Tool inputs and outputs can contain secrets. The importer excludes account credentials and global settings tables.
- Workspace files outside the archive, live variables and remote resources are not transferred. Prepare the target kernel environment before running new cells.

Retry an interrupted import in the same workspace. Science saves artifacts and descendants before the root. If the root is missing, retry reads the original source, verifies the parent, depth and complete initial history of each saved descendant, then creates only missing sessions. Later messages and titles remain intact. Incomplete or conflicting records are reported and left untouched.

If only workspace attachment failed, retry checks the stored destination ID and any recorded artifact ownership before attaching the completed root and restoring associations. This needs no source reread. Projects can share a directory. Older detached records without a unique owner require clarification and remain untouched. If DSH saved the initial history but stopped before initializing the session, retry uses the native session lifecycle to finish initialization.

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

## Annotate a figure or document

Scientific notes are stored in the current session’s native draft References. Add a point or text selection through the shared comment editor; confirmation closes only the editor. Saved pins, numbered document highlights and their draft entries refer to the same notes. Open either view to locate, edit or delete a note; image points can move. Cancellation restores an existing note’s old location and text. Ordinary chat text continues to use native Quote.

Keep sessions and exact revisions separate. Reopening, scrolling and zooming redraw notes at verified original locations. If the revision or source passage cannot be verified, locate it again; Science must not guess from a filename or repeated phrase. Number each target using the highest remaining draft number plus one, retaining numbers through edits and reordering.

Each outgoing message shares one clean image for points on the same verified revision, with exact source, numbers, coordinates and complete notes. Document notes include original text and page or source range. Hand supported image bytes to DSH unchanged and convert other formats once. DSH may re-encode attachments. The original stays in the archive. Removing a note or clearing a draft removes only attachments owned exclusively by that note group, never user-added images. Undo and redo preserve these associations. A missing required image must be restored or its notes removed before sending. Submit the current draft, preserve it on failure and clear only content accepted by DSH. Historical notes remain unchanged; quoting one creates a new draft. Reloaded browser attachment IDs require source verification.

These are the approved behavior and acceptance targets. The dated parity record determines which preview, reload and submission paths have actually been verified.

## Request an independent review

Run `/review` or use Request review. The native selector offers current-session artifacts, the current session and its project when available. With one artifact revision it selects that revision directly; with several it lists each exact revision and All. All refers to the candidates shown at selection time. Cancelling starts nothing. `/review <request>` preserves your wording for a custom review and asks only if the target is ambiguous. An artifact or project review does not require an earlier assistant response.

The Reviewer receives the target, scope, request, instructions and original-source access methods. It can enumerate, search and page through scoped native events, tool and PTC calls, results, exact versions and execution sources. There is no fixed recent-message packet or automatic injection of old findings. Missing evidence is reported; missing versions never resolve to the latest.

Each review uses a minimal independent native Review Session with an independent temporary directory, read-only evidence, a read-only sandbox and never-approve policy. Only `review_evidence`, `review_calculate` and `review_publish` are available. Calculations perform basic arithmetic or statistics; trusted host publication archives outputs as ordinary artifacts linked to the reviewed target. The calculation process cannot directly write the archive. Permissions and scope are checked on creation, reopening and follow-up. Fork or external execution that cannot enforce these conditions stops with an explanation rather than switching providers. Provider, model and instruction settings remain available.

The review list opens the corresponding native session for follow-up. DSH owns status and execution history; Science retains the necessary target and source associations and existing reports. Ordinary sessions, native plan mode and other plugins retain their existing behavior. These contracts do not establish that a live model review or every platform path has passed acceptance; use the dated parity record for that evidence.

## Review an exact statement

1. Publish the draft (`.md`, `.txt`, `.tex`, or `.typ`) and its evidence (`.json`, `.csv`, or `.tsv`) as artifacts.
2. Queue `review_claims` with the exact report version. Each claim names an evidence version, an exact text fragment before and after the reported number, and its measurement: a JSON Pointer, a percentage computed from two JSON Pointers, a table row count with optional exact column filters, or a numeric excerpt from the artifact’s producing cell output (`cell_output`; provide its own `before` and `after`). The latter never substitutes output from a nearby run. It compares what the producing cell reported, not whether the code applied that parameter.
3. Open **Artifacts** from the right sidebar, select the report and open **Review**. A mismatch shows both values and links to the archived evidence. Missing, ambiguous or invalid evidence remains unverified.

For example, an archived draft saying “Among 20 evaluated cases” paired with `{"evaluated":18}` yields a mismatch for `before: "Among "`, `after: " evaluated cases"`, and `measure: {"type":"json_value","pointer":"/evaluated"}`.

## Remote execution boundary

DSH provides a matching SSH filesystem, subprocess and sandbox stack in custom POSIX profiles. This plugin reads workspace files locally. In a profile with an SSH provider, kernels and file capture are disabled. Typst preview reads and compiles files on the DSH host. It never sends local source to the SSH provider. For computation on a remote system, run DSH on the designated execution host with a prepared project environment and expose its loopback Web UI only through your approved SSH connection. Cluster scheduler integration, resource limits, and long-running jobs require a separate site-specific check; this plugin does not allocate nodes or submit cluster jobs.

A completed review can download an evidence packet from the same Review panel. The packet contains the exact archived report, the selected evidence versions, their hashes and the checked findings (including the matching cell-output excerpt when available). It does not export the conversation or full execution log, nor upload the bundle. Inspect these files before sharing.
