# @tcztzy/dsh-science

A DeepSeek Harness plugin for scientific kernels, versioned artifacts, and document previews.

## Science Mode

In a new DSH session, open **Standard mode → Science Mode** before sending
the first message. The preset was tested with DSH Web 0.3.0-rc.3. It combines DSH's workspace, planning, web, skills,
jobs and subagents with guidance on experiments, evidence and reproducibility.
The current DSH sandbox and approval settings still apply.

Open the right sidebar and choose **Notebook** or **Artifacts** on the Start
page. If a tab is already open, use **+** to reach Start. In Science Mode,
a live Python or R tool call opens Notebook in the current session. Select a
result below a reply to open its exact version in Artifacts.

Use **Notebook → Imported → Import conversations** to select a workspace and
copy one or all local Claude Science conversations, including hidden conversations.
Open an imported chat to continue in Science Mode. The selected model can receive
the chat's text, images, tool inputs and results. DSH keeps delegated conversations
separate. The local archive includes original message blocks and file versions,
which can contain sensitive data.
See [what gets imported](docs/science-baseline.md#continue-a-local-claude-science-conversation).

Open a
`.typ` file in DSH to see its PDF; save to refresh while staying on the same page and scroll position.
Use the native viewer menu to switch to Code or Plain text. In PDF Preview,
select text and release to focus the comment box while keeping the selection highlighted.
The arrow adds a source-linked quote and an optional comment to your DSH conversation. Double-click a local PNG or SVG
inserted with a literal `image("...")` path to open it in DSH's native image
preview. Double-click navigation uses Tinymist.

Open a `.pdb` file to inspect the structure in **Preview**. Drag to rotate and
scroll to zoom. Use the same menu to switch to Code or Plain text. PDB files
are rendered locally in the DSH client with 3Dmol.js and WebGL.

## Quote Word text

In the native `.docx` preview, select text and release to open the same comment
box as Typst. In Word, the box takes keyboard focus while the selected text
stays highlighted. The arrow adds a quote to the current draft with the selected text,
optional note, document path, and one-based page numbers with selection bounds
as percentages from each page's top left. This does not edit the Word document
or map the selection back to DOCX source.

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
- **Review** separates deterministic checks from optional independent reviewer
  findings that cite this version. Opening the tab does not request a review.

The replay bundle includes the archived output and captured environment files.
Supply input data separately and inspect the code before running it.
See the [baseline and acceptance scope](docs/science-baseline.md), including
local Claude Science migration, public database lookup, and remote limits.

## Quote a figure

For existing images, `dsh-figure-source figures/summary.svg scripts/make_summary.R`
adds the path without claiming a run hash. With only the figure argument, it
prints the recorded path.

Click a point in the sidebar image preview or in an enlarged chat image.
The same comment box as the Typst quote appears next to the point. Left-click
another point on the image to move the box without losing the comment;
right-click outside the box (or press Escape) to close it. The arrow adds one
unmarked image to the current draft. PNG, JPEG, WebP, and GIF keep their original
bytes; SVG and other preview formats that DSH cannot attach as images are rendered
as a clean PNG. The quote uses the same image reference structure seen in
Claude Science: an inline `{{artifact:<version_id>}}` reference, a version
record, and numbered annotations with
top-left percentages. It also includes a script link when recorded. The
version for an archived figure is the exact artifact version ID. For ordinary previews, it uses the displayed bytes’ SHA-256 before conversion. Sending remains a separate action.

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

For Typst preview, install [Tinymist](https://myriad-dreamin.github.io/tinymist/) where the DSH host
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
