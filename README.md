# @tcztzy/dsh-science

A DeepSeek Harness plugin for scientific kernels, versioned artifacts, and document previews.

Science follows the DSH interface language (Chinese, English, Japanese, Spanish,
French, German, Russian or Portuguese). Switching languages leaves file names,
scientific names, commands and saved messages unchanged.

## Science Mode

In a new DSH session, open **Standard mode → Science Mode** before sending
the first message. Science 0.4.0 declares DSH `>=0.4.0-rc.1 <=0.4.0`.
The packed plugin was tested offline on DSH Web 0.4.0-rc.1 and 0.4.0-rc.2,
including Science session creation, research records, Review Sessions and
Notebook execution. Later candidates and the final 0.4.0 release are untested.
To repeat the offline session, Reviewer and missing-kernel checks, build first and run
`DSH_SCIENCE_TEST_DSH=/path/to/dsh npm test -- tests/review-command.integration.test.ts`.

Science Mode combines DSH's workspace, planning, web, skills, jobs and subagents
with guidance on experiments, evidence and reproducibility.
The current DSH sandbox and approval settings still apply.

Open the right sidebar and choose **Notebook** or **Artifacts** on the Start
page. If a tab is already open, use **+** to reach Start. In Science Mode,
a live Python or R tool call opens Notebook in the current session. Select a
result below a reply to open its exact version in Artifacts.

Use **Notebook → Imported → Import conversations** to copy local Claude Science
conversations, including hidden ones. Select chats by source project or select
all. Choose an existing DSH project or pick a folder to create one. You can
edit the suggested name before creating it. Combining multiple sources in one
project requires confirmation. Existing project settings stay unchanged.
Open an imported chat to continue in Science Mode. The selected model can receive
the chat's text, images, tool inputs and results. DSH keeps delegated conversations
separate. The selected workspace supplies the working directory. Tool previews
stay with their original results. For new local imports, DSH renders assistant
images and file links using ordinary Markdown and read-only files in the archive.
Science cards open the exact version with its sources and annotation actions.
Missing versions stay unavailable. Existing imports are unchanged.

DSH initializes each session’s title and permissions. The workspace list
refreshes when import finishes, even if you close the results without opening
a chat. After an interruption, retry in the same project, even when another
project uses the same folder. Science creates missing sessions,
reuses verified sessions and preserves later messages. If only the workspace
attachment failed, retry attaches the saved conversation without rereading the
source. Incomplete or conflicting records are reported and left untouched.

The Markdown links use absolute paths on the DSH host. These paths can appear
in quoted text and may stop working if you move DSH Home or switch machines.
Check the draft for sensitive paths or data before sending.
See [what gets imported](docs/science-baseline.md#continue-a-local-claude-science-conversation).

Open a `.typ` or `.typst` file in DSH. The tab defaults to **Typst**, which displays
the compiled PDF and refreshes it on save. Use the same menu for **Code** or
**Plain text**. DSH provides both source views. Code uses its read-only CodeMirror
viewer with Typst highlighting on supported builds.

In **Typst**, select text and release to focus the comment box while keeping the
selection highlighted.
The arrow adds a source-linked scientific Reference and optional comment to the
current DSH draft. Saved highlights and numbers remain visible; click a marker
or its draft entry to edit or delete it. Ordinary chat excerpts keep native Quote.
Click the sent quote to reveal its first source line in Code. Double-click a local PNG or SVG
inserted with a literal `image("...")` path to open it in DSH's native image
preview. Double-click navigation uses Tinymist.

Open a `.pdb` file to inspect the structure in **Preview**. Drag to rotate and
scroll to zoom. Use the same menu to switch to Code or Plain text. PDB files
are rendered locally in the DSH client with 3Dmol.js and WebGL.

## Quote Word text

In the native `.docx` preview, select text and release to open the same comment
box as Typst. In Word, the box takes keyboard focus while the selected text
stays highlighted. The arrow adds a scientific Reference to the current native draft with the selected text,
optional note, document path, and one-based page numbers with selection bounds
as percentages from each page's top left. This does not edit the Word document
or map the selection back to DOCX source.

Native Word quotes require the official Office preview and its selection service.
On Desktop 0.4.0-rc.1 these were provided by the optional
`@deepseek-ai/dsh-office-frame-forwarding-bundle` in the test profile.
If Science loads after Office has opened a document, close the existing Office tabs
before using the integration. Close Office tabs before disabling Science to avoid
a viewer reload. In DSH’s PDF fallback, selectable Word and PowerPoint text can
be quoted by page. Native PowerPoint objects and spreadsheet cells have no Science
quote action.

## Scientific kernels and artifacts

The `python` and `r` tools run workspace kernels via Jupyter's client, without
running JupyterLab or Jupyter Server. Prepare the project before opening DSH:

- **Python:** an installed uv `.venv` with `uv.lock`, or an installed Pixi
  default environment with `pixi.lock`. Install `jupyter_client` and
  `ipykernel` in the project environment. If both locks exist, uv wins.
- **R:** the same project Python environment supplies `jupyter_client`.
  Use uvr to install the exact R release pinned in `uvr.lock` and populate
  `.uvr/library` with IRkernel. DSH uses the installed R directly, from uvr's
  default R-version store or the host's absolute `UVR_R_INSTALL_DIR`.

**Named Conda environments:** create a micromamba prefix under
`$DSH_HOME/science/environments/<name>` (`DSH_HOME` defaults to
`~/.dsh`). Include Python and `jupyter_client` for both languages, plus
`ipykernel` for Python or `r-base` and `r-irkernel` for R. Pass
`environment: "<name>"` once to the corresponding tool; use
`environment: "project"` to switch back. Switching environments starts a
fresh kernel. The result identifies the selected prefix by name and records
its Conda history hash, not a full dependency lock.

Kernel start never installs missing software, rewrites a lock, or falls back to
system Python/R. Tool output reports the lock digests; these do not by
themselves attest that every installed package or data file is unchanged.
State is separate by chat, notebook and language. Kernels run under the DSH sandbox and
close when the session ends, a cell times out or is cancelled, or the
environment or sandbox policy changes. Text and bounded PNG outputs use native DSH result blocks.
Open **Notebook**, select an existing workspace `.ipynb` or enter a new path, and run an existing code cell or append a new one. The `python` and `r` tools also require a notebook path; they create that notebook before execution when absent. Both use the same selected notebook kernel. The original file keeps the current code and outputs; `execution_log` retains immutable completed executions for artifact provenance. Leave the environment field empty to keep using the selected notebook kernel,
or enter an installed Conda name or `project`. Cancelling a running cell
clears that kernel's variables.
Displayed plots are versioned automatically. Publish other workspace outputs
with `publish_artifact`. Click a plot thumbnail in chat and choose
**Artifact actions → Provenance**. The five tabs fill the preview pane.
Switching versions keeps the selected tab. Close provenance to return to the plot.
Use **Artifact actions → Export metadata** to download the selected version's metadata.

- **Code** shows the producing cell. The downloadable script includes earlier
  successful cells in that kernel. Follow the Execution Log link to see each run.
- **Execution Log** shows recorded cells through the selected version. Download
  the notebook here to replay them with outputs cleared.
- **Messages** shows the turn that saved the figure, when available. Expand
  recorded edits and plotting steps to inspect changes, the producing
  environment, the saved file and the cell output.
- **Environment** lists the language version and installed packages captured
  by the producing kernel. Lock files are separate. Older versions can lack either.
  The replay bundle is available below the package table.
- **Review** shows findings linked to this exact version. Opening the tab starts
  no review. Run `/review` to select a current-session Artifact, the current
  Session or its Project; `/review <request>` passes your request to a custom
  review. Multiple artifact revisions are listed separately, with an All option.
  Request review and provider, model and instruction settings remain available.
  Reviews run asynchronously in an independent native Review Session that you
  can reopen and follow up. It reads scoped original evidence and performs basic
  arithmetic or statistical checks through `review_evidence`, `review_calculate`
  and `review_publish`. Evidence stays read-only; DSH applies a read-only sandbox,
  never-approve policy and independent temporary directory. Trusted host
  publication saves outputs as ordinary artifacts of that Review Session.
  A selected fork or external route that cannot enforce these restrictions
  reports the reason and does not run. Ordinary sessions and plan mode retain
  their native behavior. Missing versions never resolve to the latest.

The replay bundle includes the archived output and captured environment files.
Supply input data separately and inspect the code before running it.
See the [baseline and acceptance scope](docs/science-baseline.md), including
local Claude Science migration, public database lookup, and remote limits.

## Quote a figure

For existing images, `dsh-figure-source figures/summary.svg scripts/make_summary.R`
adds the path without claiming a run hash. With only the figure argument, it
prints the recorded path.

Click a point in the sidebar image preview or an enlarged chat image to add
an optional note. One editor opens at a time; adding closes the editor and keeps
all saved pins for that verified revision visible. Click a pin or its native
draft Reference to edit, move or delete the same note. Cancelling an edit restores
its previous point and text. Zooming, scrolling or reopening redraws saved pins.
Within each draft target, new numbers follow the highest remaining number;
deleting ② leaves ①③ and the next is ④. Moving or reordering never renumbers.

Points on the same verified revision share one clean image per outgoing message.
Science gives DSH the original PNG, JPEG, WebP or GIF bytes. It converts other
supported previews to one clean PNG. DSH can normalize the outgoing attachment
to WebP without changing the archived original. Numbers appear only in the
preview. The message carries
the exact source, numbers, coordinates and full notes. No extra numbered image is
sent. Removing a group’s last note removes only its exclusively owned attachment;
user-added images stay intact. Undo and redo retain note and attachment relations.
If an image is missing after restarting DSH, open its draft entry and save it
again from the verified original to restore the attachment. You can also delete
its notes before sending.
Sending remains separate: failure preserves the draft, and success clears only
accepted content. History stays read-only; reusing a historical note creates a
new draft. A stale attachment ID or matching filename cannot identify an original.

If a Claude Science annotation block is already present in a DSH message,
the same renderer recognizes its image version and pins. It keeps the
annotated overlay separate from the original version. The runtime
`artifactAttachments` helper locates candidate text/image pairs within a captured message.
Only a candidate matching the saved version’s SHA-256 is a verified original;
a filename or the position in the message does not prove the pixels match.
Imported pins still point to their exact versions. Live kernel state cannot be imported.
Use a model connection that accepts image attachments.

Click a sent `{{artifact:sha256:…}}` reference to reopen the exact image from
the current DSH session's loaded attachments. The attachment bytes must
match that digest. If DSH only retained a converted preview, or the original
was not carried over with a Claude Science UUID, the link reports it as
unavailable instead of opening a same-named file. No BioV data store is
needed.

The link is available when the document references the original figure or
embeds its unchanged bytes. For formats that rewrite images, preserving the
link across saves requires a document-side reference. Word and TeX document
adapters are separate from this image viewer.

## Install

For Typst preview, install [Tinymist](https://myriad-dreamin.github.io/tinymist/) with in-memory PDF export (tested with 0.15.14) where the DSH host
can find it. Typst CLI is a rendering fallback; source-linked quotes use Tinymist.

```sh
dsh plugin --profile desktop add @tcztzy/dsh-science
```

Use `--profile web` for the Web profile. Restart the host after installation.

## Use as a DSH dependency

Declare `@tcztzy/dsh-science` in your bundle’s npm dependencies and include
both entries from [cordis.patch.yml](cordis.patch.yml). The `science` entry
loads the plugin and `preset-science` registers the native agent preset.

The Node entry exposes the DSH host plugin. The client module is bundled for
the DSH module loader; `@tcztzy/dsh-science/runtime` and
`@tcztzy/dsh-science/contracts` are programmatic entry points.

## Development

Run `npm ci` and `pre-commit install --install-hooks` once per checkout.
Run `pre-commit run --all-files` for the same static checks as CI. The hook runs
`npm run check` across the project even when only one file is staged.
Run `npm test` separately and `npm pack` to inspect the package.

DSH supplies `@deepseek-ai/dsh-llm`, `@deepseek-ai/dsh-subprocess`,
`@deepseek-ai/dsh-tool-registry-native` and `@deepseek-ai/schemastery` as peers.
The checkout pins these packages for development. A standalone npm install
can also install peers locally.

For an optional Codex review, ask “Use the reviewer agent to review only the staged diff.”
See [AGENTS.md](AGENTS.md) for the review criteria.

For local DSH
testing, install the built checkout with
`dsh plugin --profile web add "link:$PWD"`.

## Releasing

Set the same stable version in `package.json` and `package-lock.json`, then commit it and push the matching `vMAJOR.MINOR.PATCH` tag. The [publish workflow](.github/workflows/publish.yml) checks the tag, installs and builds the package, runs tests, and publishes to npm using Trusted Publishing. Run it manually from the Actions tab to check the package without publishing.

## License

Original DSH Science code and documentation are available under the
[MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Section 2 excludes Anthropic
and related parties as defined there. Third-party components retain their
own licenses. See [NOTICE](NOTICE) for attribution.
