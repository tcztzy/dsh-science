# DSH Science design decisions

[中文版](decisions.zh.md) · 2026-12-19 UTC · 373 decisions · 27 chapters

This register covers the product, its host contracts, rejected alternatives, operations, packaging, release and evidence for acceptance. Each ID describes a currently effective decision or explicit limit. Replace superseded decisions in place; use Git for historical changes.

The audited snapshot is the original working tree on `main` at `d4ca5bdcc8ee581a23c71fc832909193616823b4`, including 24 modified and 12 untracked inputs. It covers 84 tracked paths plus those 12 additions. The two new registers are excluded from that count. Local `origin/main` points to the same commit. `origin/reviewer-version` ends at `9a86b94`, an ancestor with no unique commits. All 13 commits reachable through local refs and reflogs were included. Both public branch tips and the 13 commit IDs were checked without refreshing local refs.

The commit history contains 85 paths, including one retired test. Four local tree snapshots were checked separately. `6b00cf300cfb` matches the baseline tree. The other three capture alternatives discussed in [U53](#record-u53)–[U56](#record-u56). Only a proposed converter and its test add paths beyond the working files and committed history, giving 99 distinct paths overall. These snapshots carry no assumed order or release status. The file register covers the 96 current inputs.

Read a statement about current behavior against the cited working file, then its callers and tests. For intent, prefer a direct decision or instruction. For actual operation, use the dated observation for that build only. If they disagree, keep all three. A source change can supersede a checklist entry without proving the changed UI works on a device.

Scope stops at decisions evidenced in the repository, reachable history and relevant task records. Generated output, installed dependency internals, private application stores, credentials, external service internals and unrecorded discussions were excluded. A lockfile or a third-party notice is evidence for how a component was adopted. Its upstream authors’ internal choices are outside this project.

## How to read the records

The first badge is the implementation or evidence status. The second describes the basis for the reason. A source or test citation records a contract without implying that a fresh test or live run occurred.

| Status | Meaning | Count |
| --- | --- | ---: |
| `NOW` | Present in the audited tree, including local changes. | 202 |
| `HOST` | Native or delegated to DSH. Verify on the stated host. | 9 |
| `OLD` | Superseded, removed or rejected. Follow the successor links for the replacement or the remaining gap. | 39 |
| `RULE` | Requirement, policy or acceptance criterion. | 61 |
| `REF` | External reference or predecessor evidence only. | 2 |
| `RUN` | A prior recorded exercise, limited to the stated inputs and build. | 11 |
| `GAP` | Missing, incomplete or in conflict with the requested behavior. | 17 |
| `OPEN` | Needs live verification or a remaining comparison. | 29 |
| `BLOCK` | A specific prerequisite for acceptance was unavailable. | 3 |

`D` uses a documented reason or direct instruction. `I` gives an inference from the cited behavior, with no claim about the author’s original intent. `?` means the reason was not recorded. Evidence links point to the working tree. Commit links, dated task records and the file register follow the decisions.

<a id="coverage"></a>

## Coverage matrix

| Chapter | Decision IDs | Count |
| --- | --- | ---: |
| [1. Scope, ownership and evidence](#sec-scp) | `SCP-01` – `SCP-07` | 7 |
| [2. Host contracts and plugin lifecycle](#sec-hst) | `HST-01` – `HST-13` | 13 |
| [3. Science Mode and tool instructions](#sec-mod) | `MOD-01` – `MOD-09` | 9 |
| [4. Distribution, build and licensing](#sec-pkg) | `PKG-01` – `PKG-10` | 10 |
| [5. Scientific file previews](#sec-fil) | `FIL-01` – `FIL-09` | 9 |
| [6. Typst compilation, processes and HTTP](#sec-typ) | `TYP-01` – `TYP-19` | 19 |
| [7. Typst reading, source mapping and highlighting](#sec-map) | `MAP-01` – `MAP-22` | 22 |
| [8. Word and shared comments](#sec-doc) | `DOC-01` – `DOC-14` | 14 |
| [9. Source links embedded in figures](#sec-fig) | `FIG-01` – `FIG-05` | 5 |
| [10. Point comments and attachments](#sec-pin) | `PIN-01` – `PIN-09` | 9 |
| [11. Reference identity and message rendering](#sec-ref) | `REF-01` – `REF-11` | 11 |
| [12. Desktop onboarding and resumable migration](#sec-mig) | `MIG-01` – `MIG-18` | 18 |
| [13. Private archives and portable imports](#sec-arc) | `ARC-01` – `ARC-13` | 13 |
| [14. Execution environments and package evidence](#sec-env) | `ENV-01` – `ENV-11` | 11 |
| [15. Kernel ownership, limits and capture](#sec-ker) | `KER-01` – `KER-12` | 12 |
| [16. Notebook dispatch, trust and navigation](#sec-nbk) | `NBK-01` – `NBK-11` | 11 |
| [17. Artifact storage, lineage and retention](#sec-art) | `ART-01` – `ART-23` | 23 |
| [18. Project library and preview interaction](#sec-lib) | `LIB-01` – `LIB-17` | 17 |
| [19. Original downloads, exports and replay](#sec-exp) | `EXP-01` – `EXP-15` | 15 |
| [20. Five views of one version](#sec-prv) | `PRV-01` – `PRV-18` | 18 |
| [21. Independent product Reviewer](#sec-rev) | `REV-01` – `REV-24` | 24 |
| [22. Integrity and explicit numerical checks](#sec-chk) | `CHK-01` – `CHK-11` | 11 |
| [23. Public lookup, connectors and remote execution](#sec-net) | `NET-01` – `NET-08` | 8 |
| [24. Engineering discipline and change review](#sec-gov) | `GOV-01` – `GOV-07` | 7 |
| [25. Test design, fixtures and style checks](#sec-tst) | `TST-01` – `TST-16` | 16 |
| [26. Continuous integration and release gates](#sec-rel) | `REL-01` – `REL-09` | 9 |
| [27. Operation-by-operation acceptance and recordings](#sec-dem) | `DEM-01` – `DEM-32` | 32 |

[Git history](#history) · [Dated task evidence](#task-records) · [File register](#files)

<a id="sec-scp"></a>

## 1. Scope, ownership and evidence

[Contents](#coverage) · [中文版](decisions.zh.md#sec-scp)

<a id="scp-01"></a>

### SCP-01 · A plugin inside DSH

`NOW` `D` Package scientific work as an independently installable DeepSeek Harness plugin. The original extraction covered Typst. The same package now carries document tools, session kernels and versioned research records.

**Recorded basis**  A consuming distribution can declare a dependency and users can keep their existing DSH workflow.

**Evidence**  [`README.md:1-15`](README.md#L1-L15) · [`docs/science-baseline.md:3-14`](docs/science-baseline.md#L3-L14) · [`2373b3c`](#git-2373b3c) · [`27beddc`](#git-27beddc) · [`U01`](#record-u01) · [`U04`](#record-u04)

<a id="scp-02"></a>

### SCP-02 · Keep the working surfaces native

`HOST` `D` DSH owns sessions, workspaces, conversation, composer, tool permissions, terminal, core viewers and sidebar. Science plugs in document bodies, references, Notebook, Artifacts and research services. Preserve host behavior wherever it already meets the requirement.

**Recorded basis**  The brief calls for the smallest change that completes the same operation.

**Evidence**  [`docs/science-baseline.md:3-14`](docs/science-baseline.md#L3-L14) · [`cordis.patch.yml:30-62`](cordis.patch.yml#L30-L62) · [`client/plugin.ts:12-24`](client/plugin.ts#L12-L24) · [`U04`](#record-u04)

<a id="scp-03"></a>

### SCP-03 · Choose a behavioral reference

`RULE` `D` Compare with the standalone macOS ARM64 Claude Science application through `cscience`. Record its actual build. Keep the in-Claude product out of that comparison. Judge presentation against native DSH controls.

**Recorded basis**  The reference determines what the user can accomplish. The host determines how the controls should look and feel.

**Evidence**  [`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`U04`](#record-u04)

<a id="scp-04"></a>

### SCP-04 · Separate delivery from parity

`RULE` `D` Count a workflow only after the corresponding steps and outcomes have been observed on both sides. Track migration, distribution and DSH-only adaptations separately. Keep API, test, screenshot and live-session evidence distinguishable.

**Recorded basis**  A menu can be present while the operation behind it fails. An archived result alone cannot establish reproducibility.

**Evidence**  [`docs/parity.md:5-15`](docs/parity.md#L5-L15) · [`docs/science-baseline.md:7-14`](docs/science-baseline.md#L7-L14)

<a id="scp-05"></a>

### SCP-05 · Use bounded evidence

`RULE` `I` Prefer direct callers and data formats for implementation claims. Carry user requirements, old observations and unverified goals as independent records. Keep private transcripts, secrets, local workspace contents and test captures outside this register.

**Inferred reason**  A reviewer needs to locate the evidence without redistributing protected inputs or mistaking past acceptance for a current run.

**Evidence**  [`AGENTS.md:3-10`](AGENTS.md#L3-L10) · [`docs/parity.md:9-13`](docs/parity.md#L9-L13) · [`docs/science-baseline.md:22-25`](docs/science-baseline.md#L22-L25)

<a id="scp-06"></a>

### SCP-06 · Retire the original consumer identity

`OLD` `D` The Typst transfer retained upstream attribution. GeePilot was a proposed consumer and once appeared in selectors, identifiers and preview internals. The later rename put those integration names under DSH Science.

**Recorded basis**  Independent distribution was requested. The attribution follows the transferred code even after the product rename.

**Successors**  [`HST-10`](#hst-10) · [`MAP-12`](#map-12) · [`PKG-08`](#pkg-08)

**Evidence**  [`2373b3c`](#git-2373b3c) · [`6cd871e`](#git-6cd871e) · [`745303b`](#git-745303b) · [`NOTICE:1-4`](NOTICE#L1-L4) · [`U01`](#record-u01)

<a id="scp-07"></a>

### SCP-07 · Leave research judgment with the reader

`RULE` `D` Present the selected evidence, the reader’s version-specific question, a reproducible discrepancy or an independent objection. Leave consequential choices such as excluding an observation or accepting a conclusion to the responsible researcher. This is a product boundary. The software does not enforce a human sign-off step.

**Recorded basis**  A number can match an archived log even if the analysis applied another value. Independent feedback can expose that uncertainty without establishing the conclusion.

**Evidence**  [`U48`](#record-u48) · [`cordis.patch.yml:15-29`](cordis.patch.yml#L15-L29) · [`src/claim-review.ts:102-120`](src/claim-review.ts#L102-L120) · [`docs/science-baseline.md:7-14`](docs/science-baseline.md#L7-L14) · [`PRV-02`](#prv-02) · [`CHK-05`](#chk-05) · [`REV-01`](#rev-01)

<a id="sec-hst"></a>

## 2. Host contracts and plugin lifecycle

[Contents](#coverage) · [中文版](decisions.zh.md#sec-hst)

<a id="hst-01"></a>

### HST-01 · Install per host profile

`NOW` `I` Install the scoped package in the Desktop or Web profile and restart that host. A local linked checkout must be built. Bundles include both Cordis entries, `science` for the plugin and `preset-science` for mode registration.

**Inferred reason**  A loaded service and a selectable agent preset are separate registrations.

**Evidence**  [`README.md:141-160`](README.md#L141-L160) · [`README.md:172-174`](README.md#L172-L174) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`package.json:77-89`](package.json#L77-L89) · [`6cd871e`](#git-6cd871e)

<a id="hst-02"></a>

### HST-02 · Bind features when services exist

`NOW` `I` Require connection, sessions, system prompt and tools. Bind kernels and research tools together to sandbox, policy, subprocess and attachments. Manual Notebook also needs agents. Inject web, workspace registry and persistent import support separately.

**Inferred reason**  This keeps a missing optional service from turning into an unsandboxed or unauthenticated fallback.

**Evidence**  [`src/plugin.ts:18-20`](src/plugin.ts#L18-L20) · [`src/plugin.ts:30-46`](src/plugin.ts#L30-L46) · [`src/plugin.ts:69-85`](src/plugin.ts#L69-L85) · [`src/plugin.ts:94-104`](src/plugin.ts#L94-L104) · [`src/plugin.ts:203-217`](src/plugin.ts#L203-L217)

<a id="hst-03"></a>

### HST-03 · Use host extension points

`RULE` `D` The web client requests slots, sidebar, conversation rendering and conversation state. It wires research opening into image quotes and registers import, PDB, scientific documents, Word and Typst. Viewer contributions wait for the document preview service. Use DSH’s locale service and existing labels for Chinese, English, Japanese, Spanish, French, German, Russian and Portuguese. Preserve user data, scientific names, commands and protocol values.

**Recorded basis**  The user requested that Science follow the host language and retain native navigation and draft actions.

**Evidence**  [`client/index.tsx`](client/index.tsx) · [`client/slots.ts`](client/slots.ts) · [`client/locale.ts`](client/locale.ts) · [`tests/locale.test.ts`](tests/locale.test.ts)

<a id="hst-04"></a>

### HST-04 · Retire origin-root Typst URLs

`OLD` `I` The initial client used an absolute `/api/…` path. That approach was retired for deployments under a URL prefix.

**Inferred reason**  An origin-root path drops a DSH deployment prefix.

**Successors**  [`HST-11`](#hst-11)

**Evidence**  [`6cd871e`](#git-6cd871e) · [`0c7675e`](#git-0c7675e) · [`client/plugin.ts:22-23`](client/plugin.ts#L22-L23)

<a id="hst-05"></a>

### HST-05 · Resolve the requested session on the host

`NOW` `I` The research, project and Reviewer routes validate bounded session keys against live or persisted sessions. Research may open recorded events read-only. Typst separately requires a session with an absolute workspace. Missing and invalid inputs have route-specific errors.

**Inferred reason**  The browser cannot establish ownership by supplying a filesystem path. Existence checks alone do not constitute a separate authorization system.

**Evidence**  [`src/plugin.ts:94-105`](src/plugin.ts#L94-L105) · [`src/plugin.ts:123-158`](src/plugin.ts#L123-L158) · [`src/plugin.ts:169-180`](src/plugin.ts#L169-L180) · [`src/plugin.ts:235-242`](src/plugin.ts#L235-L242)

<a id="hst-06"></a>

### HST-06 · Bound request bodies at each route

`NOW` `I` Read buffered request streams with a byte counter, cancel on overflow and release the reader. Research mutations and Reviewer settings use 4 KiB, native import uses 8 KiB and Typst defines its own quote limit. Research mutations require the exact JSON content type.

**Inferred reason**  Large input and invalid operations are rejected before they can be treated as valid record changes.

**Evidence**  [`src/plugin.ts:48-67`](src/plugin.ts#L48-L67) · [`src/plugin.ts:132-155`](src/plugin.ts#L132-L155) · [`src/plugin.ts:184-200`](src/plugin.ts#L184-L200) · [`src/plugin.ts:206-215`](src/plugin.ts#L206-L215) · [`src/http.ts`](src/http.ts)

<a id="hst-07"></a>

### HST-07 · Tie resources to the plugin lifetime

`NOW` `I` Register disposers for tools, prompt sections, routes, styles and listeners. Close kernels and the Reviewer runner, abort Typst work and close the preview runtime on teardown.

**Inferred reason**  Reloading a plugin should release the resources it registered. A prompt lifecycle test checks one part of that boundary.

**Evidence**  [`src/plugin.ts:69-92`](src/plugin.ts#L69-L92) · [`src/plugin.ts:160-168`](src/plugin.ts#L160-L168) · [`src/plugin.ts:218-226`](src/plugin.ts#L218-L226) · [`client/index.tsx:72-88`](client/index.tsx#L72-L88) · [`tests/figure-annotation.test.ts:215-257`](tests/figure-annotation.test.ts#L215-L257)

<a id="hst-08"></a>

### HST-08 · Keep the public surface explicit

`NOW` `I` The Node root exports the plugin. `/runtime` exports Typst runtime, errors, process types, HTTP adapter and artifact reference helpers. `/contracts` exports schemas and types. The client and manifest have distinct paths.

**Inferred reason**  Consumers can integrate documented entry points independently of private implementation modules.

**Evidence**  [`package.json:11-26`](package.json#L11-L26) · [`src/index.ts:1-5`](src/index.ts#L1-L5) · [`src/contracts.ts:25-59`](src/contracts.ts#L25-L59)

<a id="hst-09"></a>

### HST-09 · Retire the nested loader

`OLD` `D` An npm dependency first provided integration code to GeePilot. A later proposal had the consumer start Science via its own Cordis entry. Package installation, plugin startup and service injection remain distinct concerns.

**Recorded basis**  A nested copy could run while users saw only the consumer in Installed Plugins. Adding a top-level entry as well could start the same preview service twice.

**Successors**  [`HST-10`](#hst-10)

**Evidence**  [`2373b3c`](#git-2373b3c) · [`6cd871e`](#git-6cd871e) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`U21`](#record-u21)

<a id="hst-10"></a>

### HST-10 · Two installed plugins, one Science instance

`RULE` `D` Where both are used, list `dsh-geepilot` and `@tcztzy/dsh-science` separately. The consumer should depend on the installed Science plugin and leave its startup to DSH. Both listings were observed. The consumer configuration and a universal singleton guarantee are outside this tree.

**Recorded basis**  Separate listings let users run and upgrade Science independently. One owner prevents duplicate preview runtimes. The rename preserved saved quote syntax.

**Evidence**  [`6cd871e`](#git-6cd871e) · [`745303b`](#git-745303b) · [`README.md:141-160`](README.md#L141-L160) · [`cordis.patch.yml:1-10`](cordis.patch.yml#L1-L10) · [`package.json:77-89`](package.json#L77-L89) · [`U21`](#record-u21)

<a id="hst-11"></a>

### HST-11 · Resolve preview requests against the host document

`NOW` `I` Use `document.baseURI` to resolve the relative Typst endpoint. Encode the session and request parameters with `URLSearchParams`. Construct the resource address from individually encoded path components when opening a file.

**Inferred reason**  The host can serve its client below the site root. A space or non-ASCII character in a file name should not become part of the URL syntax.

**Evidence**  [`client/plugin.ts:22-23`](client/plugin.ts#L22-L23) · [`0c7675e`](#git-0c7675e) · [`client/index.tsx:103-124`](client/index.tsx#L103-L124)

<a id="hst-12"></a>

### HST-12 · Test the current DSH release

`RULE` `D` At each update, test Science's actual features on the latest released DSH. Do not maintain a separate compatibility matrix or legacy-host tests.

**Recorded basis**  The current DSH release is the development and acceptance target.

**Evidence**  [`package.json`](package.json) · [`PKG-01`](#pkg-01)

<a id="hst-13"></a>

### HST-13 · Keep test profiles and everyday sessions distinct

`RULE` `D` Identify the application build and profile for every acceptance run. Use isolated synthetic state and leave the everyday installation, history and global settings alone. Treat an empty history in a different window as a visibility issue to investigate. There is no established cause for the earlier report.

**Recorded basis**  A separate profile can have a different session catalog, plugin set and welcome state. Changing storage to make a test appear complete could lose the evidence needed to diagnose the discrepancy.

**Evidence**  [`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`README.md:141-160`](README.md#L141-L160) · [`U50`](#record-u50) · [`U42`](#record-u42) · [`HST-01`](#hst-01) · [`MIG-05`](#mig-05)

<a id="sec-mod"></a>

## 3. Science Mode and tool instructions

[Contents](#coverage) · [中文版](decisions.zh.md#sec-mod)

<a id="mod-01"></a>

### MOD-01 · Select the preset before the first turn

`NOW` `I` Choose Science Mode from Standard mode in a new session. The preset is `science`, order 2. Its persona interpolates the host model and leaves existing approval and sandbox settings in force. The README records a Web 0.3.0-rc.3 test.

**Inferred reason**  The preset specializes an existing DSH session while preserving user controls.

**Evidence**  [`README.md:5-15`](README.md#L5-L15) · [`cordis.patch.yml:4-15`](cordis.patch.yml#L4-L15) · [`docs/parity.md:28-30`](docs/parity.md#L28-L30)

<a id="mod-02"></a>

### MOD-02 · State the evidentiary standard

`NOW` `D` Ask for the question, data, controls and assumptions. Separate observations, interpretations and proposed work. Report units, sample sizes, uncertainty and limitations when relevant. Inspect variables before reuse, verify sources, and keep private data local absent authorization.

**Recorded basis**  An imported conversation conveys history without restoring live variables. A public identifier alone says little about support for a claim.

**Evidence**  [`cordis.patch.yml:15-29`](cordis.patch.yml#L15-L29) · [`docs/science-baseline.md:21-25`](docs/science-baseline.md#L21-L25)

<a id="mod-03"></a>

### MOD-03 · Compose the native tool set

`HOST` `I` Use host instructions up to 65,536 bytes, time context, filesystem and search, shell, jobs, schedule, filesystem skills, web fetch, document, presentation, questions and parallel in-progress todos. Disable sampling over-cap glob results.

**Inferred reason**  The host supplies these tools and their policies. A capped, sampled glob could suggest completeness it lacks.

**Evidence**  [`cordis.patch.yml:30-51`](cordis.patch.yml#L30-L51)

<a id="mod-04"></a>

### MOD-04 · Delegate through the host

`RULE` `D` Use native DSH spawn, fork, model discovery, selection and control. Create agents for the task rather than requiring predefined specialist identities.

**Recorded basis**  Assessment is a task, not an agent class.

**Evidence**  [`cordis.patch.yml:52-62`](cordis.patch.yml#L52-L62) · [`src/reviewer.ts:13-19`](src/reviewer.ts#L13-L19) · [`src/reviewer.ts:147-162`](src/reviewer.ts#L147-L162) · [`docs/parity.md:64`](docs/parity.md#L64)

<a id="mod-05"></a>

### MOD-05 · Isolate plan mode

`HOST` `D` In plan mode inspect without writes or experiments. Propose controls, checks and outputs, submit via `exit_plan_mode` and wait for approval or a mode change. The plan-revision workflow still needs paired acceptance.

**Recorded basis**  The user must be able to approve the analysis before it runs.

**Evidence**  [`cordis.patch.yml:63-74`](cordis.patch.yml#L63-L74) · [`docs/parity.md:30`](docs/parity.md#L30)

<a id="mod-06"></a>

### MOD-06 · Isolate conversation compaction

`HOST` `?` Group basic compaction, the compact command and tool-result pruning in a separate Cordis scope. Prune at 8,192 characters with 4,096 leading and 1,024 trailing characters retained.

**Reason**  The reason for those exact thresholds is unrecorded.

**Evidence**  [`cordis.patch.yml:75-87`](cordis.patch.yml#L75-L87)

<a id="mod-07"></a>

### MOD-07 · Drop the standalone plotting proposal

`OLD` `D` Use `python` and `r` to execute plots, auto-archive displayed PNGs, and publish other completed files explicitly. The test rejects guidance to use a dedicated `plot` tool. The earlier proposal is not evidence of a shipped API.

**Recorded basis**  The requested workflow follows the reference language tools and keeps the computation with the figure.

**Successors**  [`KER-12`](#ker-12) · [`ART-03`](#art-03)

**Evidence**  [`cordis.patch.yml:16-24`](cordis.patch.yml#L16-L24) · [`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`tests/figure-annotation.test.ts:248-254`](tests/figure-annotation.test.ts#L248-L254) · [`U03`](#record-u03) · [`U06`](#record-u06)

<a id="mod-08"></a>

### MOD-08 · Inject figure instructions literally

`NOW` `D` Register `science:figure-provenance` at order 9010 with interpolation disabled when the plugin loads, independently of the preset prefix. Preserve literal `{{artifact:ID}}` while the sibling model variable still renders. Remove the section on disposal.

**Recorded basis**  The native renderer rejects the artifact token as a malformed template variable when interpolation is enabled.

**Evidence**  [`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`src/plugin.ts:87-92`](src/plugin.ts#L87-L92) · [`tests/figure-annotation.test.ts:215-256`](tests/figure-annotation.test.ts#L215-L256) · [`410390a`](#git-410390a) · [`U06`](#record-u06)

<a id="mod-09"></a>

### MOD-09 · Keep tool syntax internal

`NOW` `D` Point tools at exact versions from tool output. Use titles and version numbers in replies. For an annotated revision edit the plotting code, pass `version_of` and emit one image without republishing. Use `inspect_artifact` and `review_claims` to check numbers.

**Recorded basis**  The lineage must stay exact without making users read technical keys. Prompt instructions alone cannot guarantee that every model follows them.

**Evidence**  [`cordis.patch.yml:20-28`](cordis.patch.yml#L20-L28) · [`src/plugin.ts:25-27`](src/plugin.ts#L25-L27) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research-tools.ts:80-105`](src/research-tools.ts#L80-L105)

<a id="sec-pkg"></a>

## 4. Distribution, build and licensing

[Contents](#coverage) · [中文版](decisions.zh.md#sec-pkg)

<a id="pkg-01"></a>

### PKG-01 · Match the DSH release series

`RULE` `D` Science follows the DSH major and minor versions and releases patches independently. For each release, update the DSH dependencies to the latest public DSH release and test on that host. Science 0.4.0 declares `>=0.4.0-rc.1 <=0.4.0` and pins DSH development dependencies to 0.4.0-rc.2. Declare runtime packages as peers when both rc.1 and rc.2 supply them and actual loading confirms reuse. Pin development versions and keep other required standalone dependencies. Do not maintain compatibility with earlier DSH series. React and React DOM remain on the declared 19.x peer range.

**Recorded basis**  The user requested support for the DSH 0.4.0 RC series. DSH includes prereleases in range checks, so the upper bound excludes 0.4.1-alpha.1. Only 0.4.0-rc.1 and 0.4.0-rc.2 were tested for this release. Both hosts resolved `dsh-llm`, `dsh-subprocess`, `dsh-tool-registry-native` and `schemastery` to their own runtime modules in linked and packed installs.

**Evidence**  [`package.json`](package.json) · [`package-lock.json`](package-lock.json) · [`README.md`](README.md#development) · [`2373b3c`](#git-2373b3c) · [`27beddc`](#git-27beddc) · [`U03`](#record-u03)

<a id="pkg-02"></a>

### PKG-02 · End the source-client distribution

`OLD` `I` The extracted library initially exported TSX and CSS directly. The standalone plugin kept transitional `/integration` and `/typst.css` exports. Both and the raw client directory were removed in favor of `/client` loading the bundle.

**Inferred reason**  A consuming host can load the same built module without maintaining a second TSX and style integration.

**Successors**  [`PKG-04`](#pkg-04) · [`PKG-07`](#pkg-07) · [`TST-06`](#tst-06)

**Evidence**  [`2373b3c`](#git-2373b3c) · [`32117b9`](#git-32117b9) · [`6cd871e`](#git-6cd871e) · [`33958b1`](#git-33958b1) · [`package.json:11-39`](package.json#L11-L39) · [`tests/package-contents.test.ts:8-25`](tests/package-contents.test.ts#L8-L25) · [`U05`](#record-u05)

<a id="pkg-03"></a>

### PKG-03 · Separate output from whole-tree checking

`NOW` `I` Compile strict NodeNext ES2024 modules and declarations from `src` to `lib`. A no-emit ESNext/Bundler pass covers client JSX, source, tests, JavaScript tools and Vite config. Ignore dependencies, output, tarballs and Finder metadata.

**Inferred reason**  The host needs executable modules and declarations. Client and test files require different module resolution without adding them to the runtime.

**Evidence**  [`package.json:5`](package.json#L5) · [`package.json:40-45`](package.json#L40-L45) · [`tsconfig.json:2-13`](tsconfig.json#L2-L13) · [`tsconfig.check.json:2-20`](tsconfig.check.json#L2-L20) · [`.gitignore`](.gitignore)

<a id="pkg-04"></a>

### PKG-04 · Build one host-loaded client

`NOW` `I` `prepare` builds Node first, then Vite in production mode without clearing `lib`. Wrap one CommonJS client in `window.__ModuleLoader__.load`. Externalize React, its JSX runtime, React DOM and DSH primitives. Declare the host client injections.

**Inferred reason**  This preserves the just-built Node files and shares host instances across the loader boundary.

**Evidence**  [`package.json:40-44`](package.json#L40-L44) · [`package.json:53-59`](package.json#L53-L59) · [`package.json:77-89`](package.json#L77-L89) · [`vite.config.ts:1-18`](vite.config.ts#L1-L18) · [`6cd871e`](#git-6cd871e)

<a id="pkg-05"></a>

### PKG-05 · Preserve behavior through the toolchain change

`NOW` `D` Keep Rolldown code splitting disabled. DSH owns PDF.js lifecycle and CodeMirror themes.

**Recorded basis**  The upgrade commit explicitly preserves a single client and compatibility with the changed PDF and theme APIs.

**Evidence**  [`e554840`](#git-e554840) · [`vite.config.ts`](vite.config.ts) · [`package.json`](package.json)

<a id="pkg-06"></a>

### PKG-06 · Draw a dependency boundary

`NOW` `I` Lock dependencies with npm. Use the Typst Lezer grammar with the host editor. Ship no PDF.js, CodeMirror or Shiki runtime. Keep host test packages and 3Dmol in development dependencies. Consumers supply React peers.

**Inferred reason**  The unpacked Node paths must load when only runtime and peer dependencies are visible. A bundled viewer can contain code from build dependencies.

**Evidence**  [`package.json:46-72`](package.json#L46-L72) · [`package-lock.json:4-45`](package-lock.json#L4-L45) · [`tests/package-contents.test.ts:27-39`](tests/package-contents.test.ts#L27-L39)

<a id="pkg-07"></a>

### PKG-07 · Ship operational support files

`NOW` `I` Allowlist built JavaScript and declarations, the Cordis patch, parser, notices, baseline, Python bridge and the `dsh-figure-source` and `dsh-science-export-claude` executables. The bridge is invoked by the runtime. These decision documents are repository records outside the explicit package file list.

**Inferred reason**  Users need to execute the same helpers after npm installation without a source checkout.

**Evidence**  [`package.json:27-39`](package.json#L27-L39) · [`package.json:93-96`](package.json#L93-L96) · [`tests/package-contents.test.ts:15-39`](tests/package-contents.test.ts#L15-L39) · [`tools/export-claude-science.mjs`](tools/export-claude-science.mjs) · [`tools/figure-source.mjs`](tools/figure-source.mjs) · [`tools/jupyter-bridge.py`](tools/jupyter-bridge.py)

<a id="pkg-08"></a>

### PKG-08 · Preserve upstream attribution separately

`NOW` `D` On 2026-12-21, [MITNC-1.0](LICENSE) replaced `UNLICENSED` for original DSH Science work. The package manifest points to `LICENSE` and npm access remains public. Retain the transferred swarmx code's MIT license at the upstream revision identified by NOTICE. Ship 3Dmol's BSD terms and its GLmol, Three.js and jQuery notices.

**Recorded basis**  The recorded transfer and bundled dependencies each carry their own attribution. Visibility and the package license are separate fields.

**Evidence**  [`package.json:5-6`](package.json#L5-L6) · [`package.json:90-92`](package.json#L90-L92) · [`NOTICE`](NOTICE) · [`LICENSE-MIT`](LICENSE-MIT) · [`LICENSE-3Dmol`](LICENSE-3Dmol) · [`tests/package-contents.test.ts:18-24`](tests/package-contents.test.ts#L18-L24) · [`U01`](#record-u01)

<a id="pkg-09"></a>

### PKG-09 · Pin the syntax parser and its notices

`NOW` `I` Vendor the unmodified LibrePaper v0.7.0 WebAssembly parser built with `typst-syntax` 0.15.1. The checked file SHA-256 is `e38318d48a8d44c0a0edd8b73234baab10bc32f3d80f087cec00d2a9f416eeb2`. Preserve LibrePaper MIT, Typst Apache 2.0 and third-party notices.

**Inferred reason**  The upstream release and hash identify the syntax-only component independently of the installed renderer.

**Evidence**  [`vendor/typst-syntax/README.md:1-9`](vendor/typst-syntax/README.md#L1-L9) · [`vendor/typst-syntax/typst-syntax.wasm`](vendor/typst-syntax/typst-syntax.wasm) · [`vendor/typst-syntax/LICENSE-LibrePaper`](vendor/typst-syntax/LICENSE-LibrePaper) · [`vendor/typst-syntax/LICENSE-Typst`](vendor/typst-syntax/LICENSE-Typst) · [`vendor/typst-syntax/NOTICE-Typst`](vendor/typst-syntax/NOTICE-Typst) · [`tests/package-contents.test.ts:18-24`](tests/package-contents.test.ts#L18-L24)

<a id="pkg-10"></a>

### PKG-10 · Retain a single scoped package name

`OLD` `?` The alternate `dsh-ai4s` product name was considered before the first release. Keep `@tcztzy/dsh-science` as the public package and host integration name. No second package or alias is specified in this manifest.

**Reason**  The final naming rationale was not recorded.

**Successors**  [`REL-01`](#rel-01)

**Evidence**  [`package.json:1-4`](package.json#L1-L4) · [`package.json:73-80`](package.json#L73-L80) · [`U01`](#record-u01) · [`U37`](#record-u37)

<a id="sec-fil"></a>

## 5. Scientific file previews

[Contents](#coverage) · [中文版](decisions.zh.md#sec-fil)

<a id="fil-01"></a>

### FIL-01 · Offer a local structure preview

`NOW` `D` Use the host Preview and Code menu. Feed complete bytes to local 3Dmol/WebGL for drag rotation and wheel zoom, with a 16 MiB preview cap. Code streams as paged text with line numbers, copy and wrapping.

**Recorded basis**  The user asked for a PDB viewer discoverable like the Typst preview. Inspection stays local.

**Evidence**  [`README.md:32-34`](README.md#L32-L34) · [`client/pdb.tsx:12-44`](client/pdb.tsx#L12-L44) · [`client/PdbFilePane.tsx:8-32`](client/PdbFilePane.tsx#L8-L32) · [`U02`](#record-u02)

<a id="fil-02"></a>

### FIL-02 · Choose rendering from the file

`NOW` `I` Register PDB, CIF, mmCIF, SDF, MOL, MOL2 and XYZ. Normalize mmCIF to CIF and MOL to SDF. Use a transparent, fog-free fitted view. More than one non-hetero CA selects spectrum cartoons and hetero sticks. Otherwise use sticks and small spheres.

**Inferred reason**  The viewer needs a usable first frame for both large structures and small files. The style heuristic is a rendering choice.

**Evidence**  [`client/pdb.tsx:13-31`](client/pdb.tsx#L13-L31) · [`client/PdbFilePane.tsx:13-27`](client/PdbFilePane.tsx#L13-L27) · [`tests/pdb-viewer.test.tsx:34-50`](tests/pdb-viewer.test.tsx#L34-L50)

<a id="fil-03"></a>

### FIL-03 · Distinguish empty input from renderer failure

`NOW` `I` Show a labeled interactive image, report unreadable atoms separately from a rendering or WebGL failure, and destroy the viewer on empty data, failure or unmount. Viewer tests replace 3Dmol with a test double.

**Inferred reason**  A blank canvas is ambiguous and may retain graphics resources. The tests establish calls and cleanup only.

**Evidence**  [`client/PdbFilePane.tsx:14-40`](client/PdbFilePane.tsx#L14-L40) · [`tests/pdb-viewer.test.tsx:3-19`](tests/pdb-viewer.test.tsx#L3-L19) · [`tests/pdb-viewer.test.tsx:34-59`](tests/pdb-viewer.test.tsx#L34-L59)

<a id="fil-04"></a>

### FIL-04 · Bound other scientific views

`NOW` `D` Register Alignment, Track and Notebook as complete-byte previews. CSV/TSV preview belongs to the native DSH spreadsheet viewer. Decode text locally, remount per address and redirect files over 2 MiB to the original viewer. The limit applies after host byte delivery.

**Recorded basis**  The baseline specifies bounded inspection. The cap limits rendering work without changing source files.

**Evidence**  [`client/scientific-files.tsx:6-10`](client/scientific-files.tsx#L6-L10) · [`client/scientific-files.tsx:152-173`](client/scientific-files.tsx#L152-L173) · [`docs/science-baseline.md:12`](docs/science-baseline.md#L12)

<a id="fil-05"></a>

### FIL-05 · Parse delimited evidence for strict numerical checks

`NOW` `I` Strip a BOM, recognize CSV or TSV delimiters, doubled quotes, quoted newlines and CRLF. Strict review rejects broken quoting or overflow; DSH owns CSV/TSV preview.

**Inferred reason**  A row count inferred from a truncated or malformed table would be misleading.

**Evidence**  [`src/delimited.ts:1-32`](src/delimited.ts#L1-L32) · [`tests/claim-review.test.ts:40-51`](tests/claim-review.test.ts#L40-L51)

<a id="fil-06"></a>

### FIL-06 · Keep alignment inspection read-only

`NOW` `I` FA/FAA/FASTA require distinct headers. ALN/CLUSTAL join matching row names across blocks. Limit the display data to 200 entries of 40,000 characters each, page 80 columns at a time and color selected characters in monospace. Report empty or ambiguous input.

**Inferred reason**  Bounded horizontal navigation preserves alignment and avoids merging duplicate FASTA records.

**Evidence**  [`client/scientific-files.tsx:23-66`](client/scientific-files.tsx#L23-L66) · [`client/scientific-files.tsx:155-158`](client/scientific-files.tsx#L155-L158) · [`client/research.css:24-28`](client/research.css#L24-L28)

<a id="fil-07"></a>

### FIL-07 · Normalize interval display coordinates

`NOW` `I` Read BED, bedGraph, GFF/GFF3, GTF and VCF into zero-based half-open display intervals, skipping headers and invalid rows. Show one-based inclusive coordinates. Limit input to 10,000 intervals and draw up to 60 overlapping the selected range. Reset on sequence change and allow keyboard or pointer selection.

**Inferred reason**  A single range convention prevents off-by-one display errors and keeps the illustration navigable.

**Evidence**  [`client/scientific-files.tsx:68-99`](client/scientific-files.tsx#L68-L99) · [`client/scientific-files.tsx:103-124`](client/scientific-files.tsx#L103-L124) · [`client/research.css:29-30`](client/research.css#L29-L30)

<a id="fil-08"></a>

### FIL-08 · Separate file preview from live Notebook

`NOW` `D` The `.ipynb` viewer parses JSON, shows up to 100 cells, uses the kernel language for native code display and reads text from the first 20 outputs per cell. Errors distinguish malformed JSON and absent cells. No HTML or JavaScript output executes here.

**Recorded basis**  Opening a file should be a read-only operation. Execution belongs in the explicit session Notebook.

**Evidence**  [`client/scientific-files.tsx:127-150`](client/scientific-files.tsx#L127-L150) · [`client/Notebook.tsx`](client/Notebook.tsx) · [`docs/science-baseline.md:8`](docs/science-baseline.md#L8)

<a id="fil-09"></a>

### FIL-09 · Limit the meaning of format support

`GAP` `D` A three-dimensional preview does not supply a sketch editor, full alignment editor or genome browser. V02 records an upstream Ketcher reuse direction and rejects carrying over reference binaries. The paired save and reopen exercise is outstanding.

**Recorded basis**  Compatibility must be established through the actual operation for each format.

**Evidence**  [`docs/parity.md:42-43`](docs/parity.md#L42-L43) · [`docs/science-baseline.md:12`](docs/science-baseline.md#L12) · [`client/pdb.tsx:15-31`](client/pdb.tsx#L15-L31)

<a id="sec-typ"></a>

## 6. Typst compilation, processes and HTTP

[Contents](#coverage) · [中文版](decisions.zh.md#sec-typ)

<a id="typ-01"></a>

### TYP-01 · Validate the paper and the rendered point

`NOW` `I` Accept only workspace-relative `.typ` or `.typst` paths up to 4,096 characters without drive roots, backslashes, nulls or empty, dot or parent segments. Reject nonregular files and final symlinks, check real paths and recheck the 1 MiB source budget after reading. Bind points to a SHA-256 PDF revision, one-based page ≤100,000, finite unit coordinates and bounded positive geometry.

**Inferred reason**  A rendered selection is meaningful only inside the authorized document and page.

**Evidence**  [`src/contracts.ts:3-49`](src/contracts.ts#L3-L49) · [`src/contracts.ts:74-90`](src/contracts.ts#L74-L90) · [`src/plugin.ts:218-222`](src/plugin.ts#L218-L222) · [`src/typst-preview.ts:146-162`](src/typst-preview.ts#L146-L162) · [`src/typst-preview.ts:413-441`](src/typst-preview.ts#L413-L441)

<a id="typ-02"></a>

### TYP-02 · Constrain the transport

`NOW` `D` Use GET for preview and changes, POST for image and text location with 16 and 64 KiB body budgets. Require 1–8,000 characters after trimming the quote. Convert absolute paths relative to the session workspace. Map revision conflicts to 409, malformed requests to 400 and unexpected failures to 500.

**Recorded basis**  The HTTP interface was defined for preview and lookup. Runtime source updates have a different contract.

**Evidence**  [`src/http.ts:6-56`](src/http.ts#L6-L56) · [`src/plugin.ts:228-265`](src/plugin.ts#L228-L265) · [`src/errors.ts`](src/errors.ts) · [`U02`](#record-u02)

<a id="typ-03"></a>

### TYP-03 · Save defensively through the runtime only

`NOW` `I` `updateSource` compares expected source SHA-256, checks byte size and file type, creates an exclusive same-directory temporary file using existing permission bits, writes and syncs it, then rechecks path and revision. Rename, sync the directory and reread. Clean up an unpromoted temporary file. There is no HTTP save handler.

**Inferred reason**  The double check narrows the window for stale overwrites. It does not provide a global writer lock.

**Evidence**  [`src/contracts.ts:53-64`](src/contracts.ts#L53-L64) · [`src/index.ts:1-4`](src/index.ts#L1-L4) · [`src/typst-preview.ts:241-300`](src/typst-preview.ts#L241-L300) · [`src/http.ts`](src/http.ts) · [`U02`](#record-u02)

<a id="typ-04"></a>

### TYP-04 · Own the Typst subprocess adapter

`NOW` `I` Inject an executable resolver and process handles with streams, completion, wait and termination. The Node adapter resolves explicit names or PATH, considers Windows PATHEXT and spawns an argument array with merged process environment. It sends SIGTERM, then SIGKILL after the grace period, normally two seconds.

**Inferred reason**  Preview needs long-lived stdio and deterministic teardown. This adapter is separate from the DSH sandboxed kernel dispatcher.

**Evidence**  [`src/subprocess.ts`](src/subprocess.ts) · [`src/process-runner.ts:54-99`](src/process-runner.ts#L54-L99) · [`src/process-runner.ts:102-182`](src/process-runner.ts#L102-L182) · [`src/plugin.ts:218-222`](src/plugin.ts#L218-L222)

<a id="typ-05"></a>

### TYP-05 · Bound diagnostic retention

`NOW` `I` Track total output bytes and a bounded tail. Report the next offset and whether bytes were lost. Filter watcher progress, cap diagnostics at 100 lines of 4,096 characters under a 64 KiB collector budget, and bound startup details. Tinymist keeps severity-one messages by URI and shows a relative path or basename.

**Inferred reason**  Repeated compilation must not create an unbounded transcript or display progress as an error.

**Evidence**  [`src/process-runner.ts:23-43`](src/process-runner.ts#L23-L43) · [`src/subprocess.ts:8-17`](src/subprocess.ts#L8-L17) · [`src/typst-preview.ts:41-45`](src/typst-preview.ts#L41-L45) · [`src/typst-preview.ts:164-174`](src/typst-preview.ts#L164-L174) · [`src/typst-preview.ts:645-653`](src/typst-preview.ts#L645-L653) · [`src/tinymist-preview.ts:34-55`](src/tinymist-preview.ts#L34-L55)

<a id="typ-06"></a>

### TYP-06 · Share and reclaim document controllers

`NOW` `I` Key watchers by workspace key and relative path, reusing only matching root and canonical paper. On allocation prune oldest listener-free controllers when idle for five minutes or at the 16-controller limit. Reject another if still full. Disposal closes listeners and processes, waits and removes temporary output.

**Inferred reason**  Related requests share compilation. Active listeners are protected. This pruning policy belongs to Typst alone.

**Evidence**  [`src/typst-preview.ts:137-140`](src/typst-preview.ts#L137-L140) · [`src/typst-preview.ts:450-469`](src/typst-preview.ts#L450-L469) · [`src/typst-preview.ts:763-789`](src/typst-preview.ts#L763-L789) · [`src/plugin.ts:238-245`](src/plugin.ts#L238-L245)

<a id="typ-07"></a>

### TYP-07 · Isolate preview outputs and constrain downloads

`NOW` `I` Use owner-only temporary directories and workspace roots. Give the CLI private package and cache paths. Set upper- and lowercase proxy variables to loopback port 9 with empty bypass lists for watcher and LSP launches.

**Inferred reason**  This discourages incidental package fetching and keeps output out of the project. Proxy variables cannot enforce a network sandbox, and the host environment is inherited.

**Evidence**  [`src/typst-preview.ts:29-39`](src/typst-preview.ts#L29-L39) · [`src/typst-preview.ts:466-474`](src/typst-preview.ts#L466-L474) · [`src/typst-preview.ts:515-544`](src/typst-preview.ts#L515-L544) · [`src/typst-preview.ts:568-574`](src/typst-preview.ts#L568-L574) · [`src/process-runner.ts:149-155`](src/process-runner.ts#L149-L155)

<a id="typ-08"></a>

### TYP-08 · Prefer Tinymist and define the fallback

`NOW` `D` Resolve a configured Tinymist or search by name and macOS architecture-specific Homebrew location. If unresolved, launch `typst watch` with JSON dependencies and short diagnostics. A located Tinymist that fails to start reports unavailability. The CLI fallback alone does not give the GUI point mapping.

**Recorded basis**  The documented fallback is rendering. Exact rendered jumps require Tinymist.

**Evidence**  [`README.md:143-144`](README.md#L143-L144) · [`src/typst-preview.ts:491-565`](src/typst-preview.ts#L491-L565) · [`src/typst-preview.ts:568-598`](src/typst-preview.ts#L568-L598)

<a id="typ-09"></a>

### TYP-09 · Coordinate the language server and PDF export

`NOW` `I` Keep the versioned LSP document and loopback preview socket for jumps. Disable automatic export. Serialize explicit exports with timestamp zero and `write:false`. Use only returned memory bytes. Keep the output path private to isolate older servers that ignore the flag.

**Inferred reason**  Controlling export timing lets the runtime check that a PDF still corresponds to the current source and outline.

**Evidence**  [`src/tinymist-preview.ts`](src/tinymist-preview.ts) · [`src/typst-preview.ts`](src/typst-preview.ts) · [`tests/source-mapping.test.ts`](tests/source-mapping.test.ts)

<a id="typ-10"></a>

### TYP-10 · Retire ambiguous jump channels

`NOW` `D` Serialize point lookups. If a reply takes over two seconds, stop using that channel for jumps, retain PDF service and share a restart before the next lookup. Wait for export and old process exit, reopen and refresh.

**Recorded basis**  Jump replies lack request IDs. A late response could otherwise be assigned to the next click.

**Evidence**  [`src/tinymist-preview.ts:114-149`](src/tinymist-preview.ts#L114-L149) · [`src/typst-preview.ts:368-402`](src/typst-preview.ts#L368-L402) · [`src/typst-preview.ts:600-616`](src/typst-preview.ts#L600-L616) · [`tests/source-mapping.test.ts:133-173`](tests/source-mapping.test.ts#L133-L173)

<a id="typ-11"></a>

### TYP-11 · Watch replace-on-save and reconnect

`NOW` `I` Watch the entry's parent so replacing the inode is visible. With the CLI also watch output and stderr. Stop when the last listener leaves. Serve no-cache change events, send one on connection, respect stream demand and close on request or plugin abort.

**Inferred reason**  An editor may replace the file and a disconnected client may have missed an event.

**Evidence**  [`src/typst-preview.ts:191-235`](src/typst-preview.ts#L191-L235) · [`src/http.ts:57-80`](src/http.ts#L57-L80) · [`src/plugin.ts:223-236`](src/plugin.ts#L223-L236)

<a id="typ-12"></a>

### TYP-12 · Admit only a stable PDF

`NOW` `I` Accept only the current Tinymist generation without errors. Check size (up to 32 MiB) and PDF signature before accepting an export. For CLI files also check the file stats before and after reading. Keep separate PDF and source hashes, byte size and time. Recheck source revisions after jumps.

**Inferred reason**  A reader can race a writer. A source digest alone cannot identify the displayed PDF.

**Evidence**  [`src/tinymist-preview.ts`](src/tinymist-preview.ts) · [`src/typst-preview.ts`](src/typst-preview.ts) · [`tests/source-mapping.test.ts`](tests/source-mapping.test.ts)

<a id="typ-13"></a>

### TYP-13 · Treat CLI dependencies as optional evidence

`NOW` `D` Accept a dependency list up to 256 KiB at least as recent as the PDF. Normalize and deduplicate Typst paths. Give newly written CLI output 200 ms for that list, then allow the PDF without it. Only geometry-free requests can search those sources with whitespace-tolerant literal matching, at most 30 hits, rejecting newer sources.

**Recorded basis**  A missing list should leave the PDF readable. Mixing a previous dependency list into a new compilation could misidentify a quote.

**Evidence**  [`src/typst-preview.ts:676-704`](src/typst-preview.ts#L676-L704) · [`src/typst-preview.ts:320-339`](src/typst-preview.ts#L320-L339)

<a id="typ-14"></a>

### TYP-14 · Report freshness independently of cached bytes

`NOW` `I` The first-result loop polls every 25 ms with a configured 15-second budget. Report compiling, ready, stale, error or unavailable alongside the last accepted PDF metadata. Suppress its base64 payload when the client already names that revision.

**Inferred reason**  A failed refresh can retain a readable earlier PDF. Sending unchanged bytes on every event wastes bandwidth.

**Evidence**  [`src/typst-preview.ts:712-761`](src/typst-preview.ts#L712-L761) · [`src/contracts.ts:74-90`](src/contracts.ts#L74-L90) · [`src/http.ts:82-87`](src/http.ts#L82-L87) · [`src/plugin.ts:219-222`](src/plugin.ts#L219-L222)

<a id="typ-15"></a>

### TYP-15 · Revalidate the source after a jump

`NOW` `I` Reject a mismatched PDF revision or diagnostics before locating. Map page fractions to rendered units, authorize the returned source and recheck the generation, source time, hash and PDF after lookup. Resolve only local PNG/SVG assets inside the canonical root. Reject URL schemes, control characters, nonfiles and out-of-root results.

**Inferred reason**  An included chapter may contain an identically named figure. A concurrent compile or a jump to an external file would change what the user selected.

**Evidence**  [`src/typst-preview.ts:302-319`](src/typst-preview.ts#L302-L319) · [`src/typst-preview.ts:341-366`](src/typst-preview.ts#L341-L366) · [`src/typst-preview.ts:382-402`](src/typst-preview.ts#L382-L402) · [`tests/source-mapping.test.ts:119-130`](tests/source-mapping.test.ts#L119-L130) · [`tests/source-mapping.test.ts:160-167`](tests/source-mapping.test.ts#L160-L167)

<a id="typ-16"></a>

### TYP-16 · Distinguish exported contracts from active routes

`NOW` `I` Expose strict shapes for preview, point resolution, source updates, source targets and returned revision metadata. A rendered point carries the PDF digest and positive page dimensions up to one million units per side when supplied. Geometry is required for an image and optional for a text lookup. The target schema includes a source offset. Only the wired HTTP operations are reachable through the browser.

**Inferred reason**  Consumers of the runtime may need richer data than a preview client. Exporting a type cannot establish a server endpoint.

**Evidence**  [`src/contracts.ts:25-49`](src/contracts.ts#L25-L49) · [`src/contracts.ts:53-99`](src/contracts.ts#L53-L99) · [`src/http.ts:6-17`](src/http.ts#L6-L17) · [`src/index.ts:1-5`](src/index.ts#L1-L5)

<a id="typ-17"></a>

### TYP-17 · Keep runtime errors distinct from HTTP status

`NOW` `I` The runtime can receive a typed error constructor. Its codes distinguish invalid requests, revision conflicts, an unavailable workspace and a closed service. A caller can inspect the typed failure. The HTTP adapter gives revision conflict a distinct status and groups the other typed failures under 400. Closing the runtime clears its controller map and disposes registered work.

**Inferred reason**  A stale document needs reselection while a closed service cannot own new preview work. Error categories can remain more detailed inside the runtime than on the wire.

**Evidence**  [`src/errors.ts:1-8`](src/errors.ts#L1-L8) · [`src/typst-preview.ts:176-193`](src/typst-preview.ts#L176-L193) · [`src/typst-preview.ts:405-447`](src/typst-preview.ts#L405-L447) · [`src/typst-preview.ts:568-597`](src/typst-preview.ts#L568-L597) · [`src/typst-preview.ts:791-794`](src/typst-preview.ts#L791-L794) · [`src/plugin.ts:252-269`](src/plugin.ts#L252-L269)

<a id="typ-18"></a>

### TYP-18 · Keep streaming and collected output separate

`NOW` `I` Allow ignored, piped or supplied standard input and inherited, piped or bounded output. The process handle exposes streams, optional offset readers, an exit code or signal, termination and an abortable wait. Use pipes for Tinymist JSON-RPC and bound its stderr. Validate the returned file URI, position and data-plane port before use.

**Inferred reason**  Protocol data must remain readable as a stream without being confused with human diagnostics. The adapter also supports callers that only need a bounded diagnostic tail.

**Evidence**  [`src/subprocess.ts:3-53`](src/subprocess.ts#L3-L53) · [`src/process-runner.ts:12-21`](src/process-runner.ts#L12-L21) · [`src/process-runner.ts:46-101`](src/process-runner.ts#L46-L101) · [`src/tinymist-preview.ts:7-35`](src/tinymist-preview.ts#L7-L35) · [`src/typst-preview.ts:568-597`](src/typst-preview.ts#L568-L597)

<a id="typ-19"></a>

### TYP-19 · Display the last readable result with its diagnostics

`NOW` `I` Give unavailability priority. Before a first PDF, diagnostics imply error and silence implies compilation. For an existing PDF, compare source revision and Tinymist generation. A noncurrent result with diagnostics is stale. A pending refresh can still display earlier bytes. The UI reports transport failures separately from compiler messages.

**Inferred reason**  A reader can continue inspecting the last PDF while fixing a compile error. Keeping the bytes available cannot authorize a quote against changed source.

**Evidence**  [`src/typst-preview.ts:712-747`](src/typst-preview.ts#L712-L747) · [`src/http.ts:82-87`](src/http.ts#L82-L87) · [`client/TypstFilePane.tsx:438-458`](client/TypstFilePane.tsx#L438-L458) · [`client/TypstFilePane.tsx:490-504`](client/TypstFilePane.tsx#L490-L504) · [`TYP-14`](#typ-14)

<a id="sec-map"></a>

## 7. Typst reading, source mapping and highlighting

[Contents](#coverage) · [中文版](decisions.zh.md#sec-map)

<a id="map-01"></a>

### MAP-01 · Use the native document menu

`NOW` `D` Use a single native document tab for `.typ` and `.typst`. Offer Typst, Code and Plain text in that order, defaulting to Typst. Reuse native code viewing, pagination, line numbers, wrapping, line navigation and the plain-text fallback. Use the file address for navigation and the relative source path for citations.

**Recorded basis**  The user wanted normal DSH reading, navigation and copy without a local host patch.

**Evidence**  [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) · [`README.md`](README.md) · [`U05`](#record-u05) · [`U34`](#record-u34) · [`tests/locale.test.ts`](tests/locale.test.ts)

<a id="map-02"></a>

### MAP-02 · Reject two highlighting alternatives

`OLD` `D` The earlier decision record considered adding the grammar directly to DSH and building a second source renderer in Science. Neither is the maintained path.

**Recorded basis**  Patching DSH requires a rebuild and maintenance. A separate renderer duplicates the sidebar's visual and behavioral contract.

**Successors**  [`MAP-03`](#map-03)

**Evidence**  [`docs/decisions/typst-highlighting.md:7-11`](docs/decisions/typst-highlighting.md#L7-L11) · [`U05`](#record-u05)

<a id="map-03"></a>

### MAP-03 · Delegate source viewing to DSH

`RULE` `D` Keep the native CodeMirror `code.viewer` for source rendering, wrapping, copying and navigation. Attach `@lezer-grammars/typst` to this read-only view through a guarded rc.1 adapter. Keep plain source if the host exports differ.

**Recorded basis**  The approved integration restores coloring while keeping the native viewer, theme and navigation.

**Evidence**  [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`client/typst-language.ts`](client/typst-language.ts) · [`docs/decisions/typst-highlighting.md`](docs/decisions/typst-highlighting.md)

<a id="map-04"></a>

### MAP-04 · Verify native source navigation

`RULE` `D` Verify line navigation, scroll restoration, wrapping and copying with the current host. Do not add a bespoke highlighter to compensate for unsupported grammar.

<a id="map-05"></a>

### MAP-05 · Refresh only while visible

`NOW` `I` Subscribe to change events for a valid visible session file. Coalesce overlapping refreshes, bypass HTTP cache, include the prior PDF revision and keep bytes when the response omits them. Report load state to DSH, retry transport failures after a second and cancel work on cleanup.

**Inferred reason**  A save can trigger several events. Hidden panes should avoid ongoing fetches and reconnect cleanly.

**Evidence**  [`client/TypstFilePane.tsx:12-15`](client/TypstFilePane.tsx#L12-L15) · [`client/TypstFilePane.tsx:416-466`](client/TypstFilePane.tsx#L416-L466) · [`client/TypstFilePane.tsx:490-504`](client/TypstFilePane.tsx#L490-L504) · [`src/http.ts:57-87`](src/http.ts#L57-L87)

<a id="map-06"></a>

### MAP-06 · Delegate PDF presentation to DSH

`NOW` `I` Use the registered PDF body with its store, locale and injection. Pass stable PDF bytes in place of the renderer request. Keep the Typst tab identity, lifetime and file address.

**Inferred reason**  One renderer keeps zoom, pages and the text layer aligned.

**Evidence**  [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) · [`README.md`](README.md) · [`e554840`](#git-e554840)

<a id="map-07"></a>

### MAP-07 · Preserve reading position on refresh

`NOW` `D` Let DSH retain page, zoom and scroll position per tab. Hold displayed bytes during annotation and reject submission after a PDF change.

**Recorded basis**  Saving the paper should not make the reader lose their place or move an active annotation.

**Evidence**  [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) · [`README.md`](README.md)

<a id="map-08"></a>

### MAP-08 · Locate the first selected grapheme

`NOW` `I` Read the settled selection on pointer release or Shift selection, preserve PDF.js line breaks, probe inside the first nonblank grapheme near the starting caret and normalize its coordinates against the text layer. Draw the captured boxes while focus moves into the note.

**Inferred reason**  A bounding-box midpoint can land on a different glyph or line. Focusing the input can hide a native selection.

**Evidence**  [`client/TypstFilePane.tsx:19-81`](client/TypstFilePane.tsx#L19-L81) · [`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395)

<a id="map-09"></a>

### MAP-09 · Bridge Unicode offsets through the syntax tree

`NOW` `I` Convert Tinymist code-point columns to UTF-16 offsets. Lazily load the pinned Node-side WASM parser, pass UTF-8 source, rebuild its postorder tree with UTF-16 ranges and release both allocation and source handle. Return one-based source coordinates and bounded context.

**Inferred reason**  A supplementary character changes JavaScript offsets. The source link must identify the exact substring even after such characters.

**Evidence**  [`src/tinymist-preview.ts:152-160`](src/tinymist-preview.ts#L152-L160) · [`src/typst-quote.ts:22-72`](src/typst-quote.ts#L22-L72) · [`src/typst-preview.ts:92-102`](src/typst-preview.ts#L92-L102) · [`tests/source-mapping.test.ts:112-117`](tests/source-mapping.test.ts#L112-L117) · [`vendor/typst-syntax/README.md`](vendor/typst-syntax/README.md)

<a id="map-10"></a>

### MAP-10 · Match the whole selection at one anchor

`NOW` `D` Project literal markup, emphasis, supported escapes, layout breaks and shorthand at the supplied offset. Account for wrapping, soft hyphens and zero-width spaces. Preserve joiners and direction controls. Stop at evaluated boundaries, unmatched text and inappropriate paragraph crossings.

**Recorded basis**  Searching elsewhere or evaluating generated text could silently choose another occurrence. CJK, emoji, markup, duplicates and negative fixtures specify the distinction.

**Evidence**  [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-58`](tests/source-mapping.test.ts#L23-L58) · [`tests/source-mapping.test.ts:60-107`](tests/source-mapping.test.ts#L60-L107) · [`U32`](#record-u32)

<a id="map-11"></a>

### MAP-11 · Fail closed on an ambiguous quote

`NOW` `I` At submission, bind the saved PDF revision and geometry to a single pending lookup. Reject changed revisions, zero or multiple locations and an unavailable composer. Keep actionable feedback and dismiss on success, Escape outside composition or an outside context click.

**Inferred reason**  Only a verified range should be passed into the conversation. The user can fix a failed selection before sending.

**Evidence**  [`client/TypstFilePane.tsx:215-263`](client/TypstFilePane.tsx#L215-L263) · [`client/TypstFilePane.tsx:468-477`](client/TypstFilePane.tsx#L468-L477) · [`client/TypstFilePane.tsx:496-502`](client/TypstFilePane.tsx#L496-L502) · [`src/typst-preview.ts:302-319`](src/typst-preview.ts#L302-L319)

<a id="map-12"></a>

### MAP-12 · Round-trip a precise Markdown quote

`NOW` `D` Encode relative path segments, line fragments and a full line/column range in the link title with an optional escaped note. Match only a valid blockquote with consistent, positive ordered coordinates and a safe Typst path at priority −11. Interactive sent quotes use native QuotePreview and reopen the starting line.

**Recorded basis**  A plain quotation or an ordinary file link must stay with DSH. Old saved Markdown retains its meaning after the namespace change.

**Evidence**  [`client/typst-quote-link.ts`](client/typst-quote-link.ts) · [`client/index.tsx`](client/index.tsx) · [`tests/source-mapping.test.ts`](tests/source-mapping.test.ts) · [`745303b`](#git-745303b)

<a id="map-13"></a>

### MAP-13 · Double-click a literal local figure

`NOW` `I` Ignore text, stale pages and active comments. Cancel an earlier image query. Accept only the exact `image` call and a literal JSON-decodable PNG/SVG path. Resolve it from its declaring file or project root, then open a native session resource. A caption, variable, remote URL or miss produces no guessed target.

**Inferred reason**  Included files can use the same basename. A syntactic hit identifies which image was actually selected.

**Evidence**  [`client/TypstFilePane.tsx:347-374`](client/TypstFilePane.tsx#L347-L374) · [`client/TypstFilePane.tsx:479-488`](client/TypstFilePane.tsx#L479-L488) · [`src/typst-quote.ts:155-174`](src/typst-quote.ts#L155-L174) · [`src/typst-preview.ts:341-364`](src/typst-preview.ts#L341-L364) · [`tests/source-mapping.test.ts:119-167`](tests/source-mapping.test.ts#L119-L167) · [`client/index.tsx:121-124`](client/index.tsx#L121-L124)

<a id="map-14"></a>

### MAP-14 · Read the native PDF selection

`NOW` `D` Read the selected text and one-based page from the native PDF text layer. Convert the first glyph position to page points for Tinymist. Keep precise source bounds and the optional note. A line link selects Code and replays the jump when the native scrollport is ready.

**Recorded basis**  The approved rc.1 adapter uses the existing PDF selection surface. Its DOM is version-dependent.

**Evidence**  [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) · [`client/pdf-selection.tsx`](client/pdf-selection.tsx) · [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`U22`](#record-u22)

<a id="map-15"></a>

### MAP-15 · Reject a range-only fragment

`OLD` `D` A link like `#L4,15-L4,26` is valid Markdown. DSH’s native target parser recognized only the line form for this case. Keep `#L4` clickable and encode exact bounds separately in the title.

**Recorded basis**  The range-only link could open the right document without locating the line. Retaining a native target also keeps a fallback for clients that ignore the range.

**Successors**  [`MAP-12`](#map-12)

**Evidence**  [`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`client/index.tsx:84-102`](client/index.tsx#L84-L102) · [`tests/source-mapping.test.ts:12-21`](tests/source-mapping.test.ts#L12-L21) · [`U22`](#record-u22)

<a id="map-16"></a>

### MAP-16 · Keep multilingual failure evidence

`OPEN` `D` Evaluate exact selection in a rendered document separately from projection fixtures. The earlier consumer reported 11 failures among 27 selections, including bidirectional and combining text. No all-language pass follows from today’s unit cases.

**Recorded basis**  A correct offset calculation cannot by itself prove that PDF glyph order and the browser selection match.

**Evidence**  [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-107`](tests/source-mapping.test.ts#L23-L107) · [`U23`](#record-u23)

<a id="map-17"></a>

### MAP-17 · Compare the words readers actually see

`RULE` `D` Match visible plain text across formatting, layout whitespace and invisible controls. Retain offsets in the unmodified source. The implementation ignores specific layout artifacts. It preserves meaningful word boundaries, joiners and direction controls. A blanket normalization of all invisible characters remains outside the verified behavior.

**Recorded basis**  A literal escaped asterisk may be visible while emphasis delimiters are invisible. Removing every space or control can merge distinct strings or change reading order.

**Evidence**  [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`tests/source-mapping.test.ts:23-107`](tests/source-mapping.test.ts#L23-L107) · [`U32`](#record-u32) · [`MAP-10`](#map-10)

<a id="map-18"></a>

### MAP-18 · Avoid an endpoint fallback for markup

`OLD` `D` An early strategy used a second pixel lookup when formatting interrupted literal matching. The current path anchors once, then projects the selection through parsed source. If a repeated substring cannot be resolved, report the failure.

**Recorded basis**  The cursor beside a glyph can land in whitespace or on the next glyph. Bold text and ordinary text should use one matching rule.

**Successors**  [`MAP-08`](#map-08) · [`MAP-10`](#map-10)

**Evidence**  [`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`U32`](#record-u32)

<a id="map-19"></a>

### MAP-19 · Withdraw local right-to-left corrections

`OLD` `D` The predecessor removed a one-off reorder and coordinate adjustment. Leave the upstream PDF.js rendering failure visible and keep the original assertions. That decision concerned one incident. The direct dependency remained and the toolchain upgraded later.

**Recorded basis**  A workaround for one font or ligature can corrupt other text. Weakening the expected range would hide incorrect citations.

**Successors**  [`MAP-14`](#map-14) · [`MAP-16`](#map-16)

**Evidence**  [`client/TypstFilePane.tsx:136-213`](client/TypstFilePane.tsx#L136-L213) · [`package.json:46-59`](package.json#L46-L59) · [`e554840`](#git-e554840) · [`U33`](#record-u33)

<a id="map-20"></a>

### MAP-20 · Separate a line jump from a word highlight

`OLD` `D` The predecessor scrolled both link kinds to the first line with a transient line mark. Only a precise quote retained its word highlight. A normal `#L` jump cleared it. Selecting the second of several identical words worked in that browser trial. The later native Code view displaced that custom renderer.

**Recorded basis**  Highlighting a stale word after a new jump would identify the wrong passage. Native controls simplified presentation and copying at the cost of custom column rendering.

**Successors**  [`MAP-01`](#map-01) · [`MAP-21`](#map-21)

**Evidence**  [`client/index.tsx:84-125`](client/index.tsx#L84-L125) · [`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`U34`](#record-u34) · [`MAP-12`](#map-12)

<a id="map-21"></a>

### MAP-21 · Keep exact metadata distinct from visible selection

`GAP` `D` The current message parser recovers bounds. Clicking delegates to the start line. The coloring layer marks syntax tokens. Current code and range tests do not establish persistent quote-specific word highlights or their clearing after a normal jump in the native pane.

**Recorded basis**  The earlier word-level interaction has a separate acceptance criterion. Retaining the range in Markdown satisfies only the transport part.

**Evidence**  [`client/index.tsx:84-125`](client/index.tsx#L84-L125) · [`client/typst-quote-link.ts:15-58`](client/typst-quote-link.ts#L15-L58) · [`tests/source-mapping.test.ts:12-21`](tests/source-mapping.test.ts#L12-L21) · [`U34`](#record-u34) · [`MAP-20`](#map-20)

<a id="map-22"></a>

### MAP-22 · Retire the embedded alternate web preview

`OLD` `D` The predecessor evaluated the Tinymist browser preview as an alternative to the selectable PDF. Retain Tinymist for compilation and point resolution. Use the PDF view, a single interior anchor and parsed source for the quote.

**Recorded basis**  In the experiment the vector glyphs and browser text layer could disagree inside a word. A viewer that only supports line jumps did not provide the exact citation required by the editing workflow.

**Successors**  [`MAP-08`](#map-08) · [`MAP-14`](#map-14)

**Evidence**  [`U45`](#record-u45) · [`client/TypstFilePane.tsx:41-81`](client/TypstFilePane.tsx#L41-L81) · [`client/TypstFilePane.tsx:266-345`](client/TypstFilePane.tsx#L266-L345) · [`src/tinymist-preview.ts:25-33`](src/tinymist-preview.ts#L25-L33)

<a id="sec-doc"></a>

## 8. Word and shared comments

[Contents](#coverage) · [中文版](decisions.zh.md#sec-doc)

<a id="doc-01"></a>

### DOC-01 · Store scientific notes in native draft References

`RULE` `D` Use DSH native draft Reference for scientific annotations, with stable note identity, exact source and location. The current session’s draft is authoritative; previews and draft entries are two views of the same note. Share one optional comment editor across document and image previews. Adding a note updates the draft without sending a message. Ordinary chat excerpts continue to use native Quote.

**Recorded basis**  The approved annotation revision retains saved markers and highlights, shares each note between draft and preview, and reuses DSH native References while ordinary chat retains Quote.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-02"></a>

### DOC-02 · Extend the existing Office surface

`NOW` `D` Delegate to the official native Office body. Bind each successful Word open to its source address, tab, revision and document ID until release. Use an independent event stream and query the live selection only for that binding. Never reopen a document, guess an ID or intercept the clipboard. Keep the PDF text-layer fallback for Word and PowerPoint.

**Recorded basis**  The native viewer already supplies pagination and selection. The quote applies to the displayed document.

**Evidence**  [`client/native-word.tsx`](client/native-word.tsx) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/pdf-selection.tsx`](client/pdf-selection.tsx) · [`tests/document-preview.test.ts`](tests/document-preview.test.ts) · [`U09`](#record-u09)

<a id="doc-03"></a>

### DOC-03 · Locate Word text by page and bounds

`NOW` `I` Clip Writer selection rectangles in twips or PDF glyph rectangles to each page. Report one-based page numbers and top-left percentage bounds to one decimal place. Insert the original path, text and optional note. Reject stale selections.

**Inferred reason**  Repeated words need a page location and wrapper rectangles can cover the full sheet.

**Evidence**  [`client/native-word.tsx`](client/native-word.tsx) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/pdf-selection.tsx`](client/pdf-selection.tsx) · [`tests/document-preview.test.ts`](tests/document-preview.test.ts)

<a id="doc-04"></a>

### DOC-04 · Retain numbered document highlights

`RULE` `D` Adding a document note closes only its editor. Retain numbered selection highlights and redraw them after scrolling, zooming or reopening the same verified document. Source text, page or source range and the full note travel with the reference. If the original location cannot be verified, ask for relocation rather than guessing another occurrence.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-05"></a>

### DOC-05 · Operate on one note from either view

`RULE` `D` A marker opens its note for viewing, editing or deletion; a native draft Reference entry locates and edits that same note. Deleting from either view updates the draft, highlights, markers and outgoing content together. Preserve unrelated draft content and native undo/redo.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-06"></a>

### DOC-06 · Keep the Word retest boundary explicit

`OPEN` `D` The earlier Web exercise covered the second occurrence of repeated text, cross-page quoting and a Typst regression check. The subsequent focus and highlight adjustment has implementation evidence and a reported build. The interrupted interaction retest remains open.

**Recorded basis**  A test on the previous interaction cannot validate a later focus fix.

**Evidence**  [`client/word-quote.tsx:180-206`](client/word-quote.tsx#L180-L206) · [`README.md:36-43`](README.md#L36-L43) · [`U09`](#record-u09)

<a id="doc-07"></a>

### DOC-07 · Keep ordinary Quote separate from scientific References

`RULE` `D` Leave selected ordinary chat text on the native Quote path. Scientific preview notes use native draft References and require explicit addition. Neither operation sends automatically or edits the source document.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-08"></a>

### DOC-08 · Separate editor cancellation from saved notes

`RULE` `D` Keep one editor open while allowing multiple saved draft notes. Moving a new selection preserves typed text. Cancelling a new note discards only that edit; cancelling an edit of an existing note restores its previous source location and text. Switching session or revision must not reuse another target’s notes.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-09"></a>

### DOC-09 · Record the earlier copy-first behavior

`OLD` `D` The earlier Typst interaction showed an optional note without moving focus. The report describes immediate ⌘C and a separate confirmation before insertion. A later proposal asked for immediate typing on both Word and Typst. The checked-in pane now requests focus explicitly.

**Recorded basis**  Copying and commenting start with the same gesture. Moving focus immediately favors typing, while the earlier policy kept the original selection ready to copy.

**Successors**  [`DOC-04`](#doc-04) · [`DOC-11`](#doc-11)

**Evidence**  [`client/QuoteComment.tsx:4-16`](client/QuoteComment.tsx#L4-L16) · [`client/TypstFilePane.tsx:107-110`](client/TypstFilePane.tsx#L107-L110) · [`client/TypstFilePane.tsx:393-394`](client/TypstFilePane.tsx#L393-L394) · [`client/word-quote.tsx:180-185`](client/word-quote.tsx#L180-L185) · [`U35`](#record-u35) · [`U36`](#record-u36) · [`27beddc`](#git-27beddc)

<a id="doc-10"></a>

### DOC-10 · Do not infer a Word image from its position

`GAP` `D` Typst has a verified source resolver for certain image calls. Word selection identifies text by page and geometry. No corresponding Word-to-original-image resolver is established. Leave Word image activation open until that identity is reliable.

**Recorded basis**  Sharing the gesture cannot justify opening a different image when a preview flattens embedded content.

**Evidence**  [`client/word-quote.tsx:102-132`](client/word-quote.tsx#L102-L132) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`client/TypstFilePane.tsx:347-374`](client/TypstFilePane.tsx#L347-L374) · [`U36`](#record-u36) · [`MAP-13`](#map-13)

<a id="doc-11"></a>

### DOC-11 · Check effective focus before claiming ⌘C works

`GAP` `D` The Typst child passes `autoFocus={false}`, but the parent layout effect focuses the input without scrolling on every active selection. Word also requests focus. A drawn highlight may remain even after focus has moved. The current no-focus-steal and immediate ⌘C behavior requires a fresh interactive check. Native Code copy is a separate operation.

**Recorded basis**  The historical copy observation and the child prop cannot override the parent’s actual call. Keyboard focus, visible highlighting and clipboard contents need separate assertions.

**Evidence**  [`client/TypstFilePane.tsx:107-110`](client/TypstFilePane.tsx#L107-L110) · [`client/TypstFilePane.tsx:381-395`](client/TypstFilePane.tsx#L381-L395) · [`client/QuoteComment.tsx:4-17`](client/QuoteComment.tsx#L4-L17) · [`client/word-quote.tsx:180-185`](client/word-quote.tsx#L180-L185) · [`README.md:24-30`](README.md#L24-L30) · [`U35`](#record-u35) · [`U36`](#record-u36) · [`27beddc`](#git-27beddc)

<a id="doc-12"></a>

### DOC-12 · Confirm additions without an extra Quote step

`RULE` `D` A stable document selection opens the shared note editor directly. Confirming adds a native draft Reference and closes only the editor, retaining saved highlights and markers. Reading and copying a selection must not insert a note automatically.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="doc-13"></a>

### DOC-13 · Keep manuscript editing out of the review pane

`RULE` `D` Use native sidebar previews, annotations and draft quotes for manuscript review. Decline a dependency on `better-sidebar` or SuperDoc for direct edits and accepting or rejecting changes. Request an edit through the conversation and inspect the resulting file. This applies to Science document previews. Notebook execution, artifact renaming and programmatic Typst writes have separate controls.

**Recorded basis**  A second editor would duplicate native navigation and add another compatibility surface. Other host plugins can still offer their own editors.

**Evidence**  [`U46`](#record-u46) · [`client/index.tsx:103-125`](client/index.tsx#L103-L125) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`package.json:46-72`](package.json#L46-L72) · [`TYP-03`](#typ-03) · [`NBK-03`](#nbk-03)

<a id="doc-14"></a>

### DOC-14 · Distinguish Word review metadata from a rendered selection

`GAP` `I` An external `jubarte-docx` trial could inspect existing comments and revisions without changing the sample. The audited plugin quotes rendered selections. It provides no corresponding comment-thread or tracked-change reader. The trial supplies feasibility evidence only.

**Inferred reason**  Existing discussion and editorial history are distinct from a new page-relative note. Rendering a page cannot by itself recover the discussion or establish authorship.

**Evidence**  [`U47`](#record-u47) · [`client/word-quote.tsx:7-81`](client/word-quote.tsx#L7-L81) · [`client/word-quote.tsx:208-232`](client/word-quote.tsx#L208-L232) · [`package.json:46-72`](package.json#L46-L72) · [`DOC-02`](#doc-02)

<a id="sec-fig"></a>

## 9. Source links embedded in figures

[Contents](#coverage) · [中文版](decisions.zh.md#sec-fig)

<a id="fig-01"></a>

### FIG-01 · Record the actual inputs

`RULE` `D` Prompt for a separate manifest beside the figure with the script and each known input's path and SHA-256 over the bytes used. Use relative project paths, preserve original remote locations and mark unknowns Unverified. For an original photograph record its file and digest. Write PNG `dsh-input-sources` JSON where possible.

**Recorded basis**  A filename, URL or later run cannot establish which input was used. An original photograph may have no generating script.

**Evidence**  [`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`tests/figure-annotation.test.ts:248-254`](tests/figure-annotation.test.ts#L248-L254) · [`README.md:136-139`](README.md#L136-L139) · [`U06`](#record-u06)

<a id="fig-02"></a>

### FIG-02 · Restrict script markers

`NOW` `I` Accept one decoded, workspace-relative Python or R script path, up to 1,024 characters after trimming and removing a leading `./`. Reject empty, dot, parent, backslash, colon and control-bearing segments. A separate optional digest must be one lowercase 64-hex value.

**Inferred reason**  Untrusted metadata should not create ambiguous paths or imply provenance by itself.

**Evidence**  [`src/figure-source.ts:1-13`](src/figure-source.ts#L1-L13) · [`src/figure-source.ts:63-98`](src/figure-source.ts#L63-L98) · [`tests/figure-annotation.test.ts:13-30`](tests/figure-annotation.test.ts#L13-L30)

<a id="fig-03"></a>

### FIG-03 · Replace metadata without redrawing

`NOW` `I` For PNG walk a complete chunk list, validate marker CRCs and bound path chunks at 16,384 bytes. Replace the two recognized text keys before IEND. For SVG use escaped comment markers, encoding hyphens and removing earlier markers. Malformed or duplicate evidence yields no trusted path.

**Inferred reason**  Preserve the graphic content and unrelated chunks while allowing a link to be corrected. Stamping changes file bytes.

**Evidence**  [`src/figure-source.ts:22-61`](src/figure-source.ts#L22-L61) · [`src/figure-source.ts:70-98`](src/figure-source.ts#L70-L98) · [`src/figure-source.ts:100-121`](src/figure-source.ts#L100-L121) · [`tests/figure-annotation.test.ts:13-30`](tests/figure-annotation.test.ts#L13-L30)

<a id="fig-04"></a>

### FIG-04 · Offer a path-only command

`NOW` `D` `dsh-figure-source` reads a PNG or SVG and prints its link with one argument. Missing links exit 1 and usage errors exit 2. With a script argument replace the file through an exclusive temporary sibling and rename. The CLI supplies no run digest and restamping replaces prior markers.

**Recorded basis**  An existing graphic may have a known script path without evidence of which script revision ran.

**Evidence**  [`tools/figure-source.mjs:7-28`](tools/figure-source.mjs#L7-L28) · [`package.json:93-96`](package.json#L93-L96) · [`README.md:102-106`](README.md#L102-L106)

<a id="fig-05"></a>

### FIG-05 · Distinguish a requested manifest from a verified run

`GAP` `I` The image viewer reads the script path. The hash helper exists, but this path neither enforces the full input manifest nor verifies a run from it. Explicit publication can capture supplied files. Re-encoding can strip embedded links. General Word/TeX document-side persistence and a DVC or insertion service are outside this path.

**Inferred reason**  Only the producing execution or separately collected evidence can substantiate stronger provenance.

**Evidence**  [`src/plugin.ts:22-28`](src/plugin.ts#L22-L28) · [`client/image.tsx:14-18`](client/image.tsx#L14-L18) · [`src/figure-source.ts:89-103`](src/figure-source.ts#L89-L103) · [`src/research-tools.ts:26-34`](src/research-tools.ts#L26-L34) · [`README.md:136-139`](README.md#L136-L139) · [`U06`](#record-u06)

<a id="sec-pin"></a>

## 10. Point comments and attachments

[Contents](#coverage) · [中文版](decisions.zh.md#sec-pin)

<a id="pin-01"></a>

### PIN-01 · Retire the two marked attachments

`OLD` `D` The early Annotate → Quote This flow staged a numbered image and another with the note, suppressing a duplicate when empty. It was superseded by direct point selection and one clean attachment plus text. Both flows kept the final send manual.

**Recorded basis**  The useful information is the exact image, point and request. Marked pixels can obscure the evidence and a second image duplicates content.

**Successors**  [`PIN-04`](#pin-04) · [`PIN-07`](#pin-07)

**Evidence**  [`U07`](#record-u07) · [`U08`](#record-u08) · [`README.md:108-118`](README.md#L108-L118) · [`client/image-quote.ts:26-43`](client/image-quote.ts#L26-L43)

<a id="pin-02"></a>

### PIN-02 · Extend the lightbox and sidebar

`HOST` `D` Use unmodified primary clicks on loaded images in the owning sidebar or artifact view. In native user and assistant image galleries intercept clicks from the enlarged portal only. Pass the original gallery arguments through and let the thumbnail retain its normal action.

**Recorded basis**  The observed native Quote action covered selected text. Image annotation needed a point gesture without replacing chat gallery navigation.

**Evidence**  [`client/image.tsx:237-283`](client/image.tsx#L237-L283) · [`README.md:108-112`](README.md#L108-L112) · [`U08`](#record-u08) · [`U12`](#record-u12)

<a id="pin-03"></a>

### PIN-03 · Anchor persistent pins to verified image bounds

`RULE` `D` Normalize image points from the actual image’s top left, rejecting zero-size or outside points. Keep all saved draft pins on the same verified revision. Redraw after zoom, scroll and reopening; nearby markers must remain individually selectable. Draw overlays only in the preview, leaving original pixels unchanged.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="pin-04"></a>

### PIN-04 · Edit one pin while retaining multiple notes

`RULE` `D` One editor may move a new point without losing text. Saved pins remain visible and can be opened, edited, moved or deleted. Each note has a stable identity. Number each draft target using the highest remaining number plus one: deleting ② keeps ①③ and the next is ④. Reordering and moving do not renumber; removing the highest permits its reuse. Cancelled edits retain the prior point and text.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="pin-05"></a>

### PIN-05 · Obtain names without parsing UI labels

`NOW` `I` Decode the session resource path by segment before using its filename, excluding query and fragment. For a gallery take the sole image or a unique URL match via the attachment cache. Preserve literal multilingual preview prefixes. Use a generic name on ambiguity.

**Inferred reason**  Two attachments can share a URL yet have different names. Translated labels are unreliable identifiers.

**Evidence**  [`client/artifact-open.ts:1-29`](client/artifact-open.ts#L1-L29) · [`tests/figure-annotation.test.ts:32-51`](tests/figure-annotation.test.ts#L32-L51) · [`client/image.tsx:247-256`](client/image.tsx#L247-L256) · [`client/image.tsx:268-276`](client/image.tsx#L268-L276)

<a id="pin-06"></a>

### PIN-06 · Verify original bytes before conversion

`NOW` `I` Fetch only blob, data or same-origin previews. Read embedded source and hash the displayed bytes before conversion when Web Crypto is available. Carry a recorded UUID only if both UUID and expected hash match. Otherwise use the byte digest, or omit identity if hashing is unavailable. Mark a recorded cell only for the matched version.

**Inferred reason**  The same name or stale DOM metadata cannot authenticate a figure. A PNG conversion has a different digest.

**Evidence**  [`client/artifact-open.ts:31-45`](client/artifact-open.ts#L31-L45) · [`client/image.tsx:15-29`](client/image.tsx#L15-L29) · [`client/image.tsx:107-128`](client/image.tsx#L107-L128) · [`tests/figure-annotation.test.ts:87-92`](tests/figure-annotation.test.ts#L87-L92)

<a id="pin-07"></a>

### PIN-07 · Preserve supported pixels and convert once

`NOW` `D` Pass PNG, JPEG, WebP and GIF bytes unchanged to DSH with a normalized filename extension. DSH may re-encode an attachment as WebP. This leaves the archived original unchanged. Render other previews, including SVG, to one clean PNG without marks or text. Preserve aspect ratio, avoid upscaling and cap the longest side at 2,048 pixels. Surface canvas and encoding failures.

**Recorded basis**  The DSH image attachment interface accepts a limited set of media types. This fallback applies to chat attachments only.

**Evidence**  [`client/image-quote.ts:26-43`](client/image-quote.ts#L26-L43) · [`tests/figure-annotation.test.ts:123-144`](tests/figure-annotation.test.ts#L123-L144) · [`README.md:112-118`](README.md#L112-L118) · [`U08`](#record-u08)

<a id="pin-08"></a>

### PIN-08 · Own shared attachments and submit native drafts safely

`RULE` `D` Within one outgoing message, notes for the same verified revision share one clean image. Remove only an attachment owned exclusively by that group when its last note is deleted or the draft cleared; preserve user attachments even with identical names or bytes. Undo restores the association. If a required image is removed manually, require restoration or deletion of the related notes before send. Snapshot the current draft for submission, retain it on failure and clear only host-accepted content.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="pin-09"></a>

### PIN-09 · Share images within a draft without assuming model history

`RULE` `D` Share one clean attachment for multiple points on the same verified revision within one outgoing message. Under PIN-07, pass supported bytes unchanged to DSH and convert other formats once in Science. Never omit the image because the model may have seen it earlier; never merge unverified sources by filename.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="sec-ref"></a>

## 11. Reference identity and message rendering

[Contents](#coverage) · [中文版](decisions.zh.md#sec-ref)

<a id="ref-01"></a>

### REF-01 · Retire prefixed and permissive version keys

`OLD` `D` Earlier versions minted `dshv_` identifiers, hashed imported version IDs into local keys and accepted loose reference tokens. Use canonical UUID validation for stored versions and preserve source UUIDs. A `sha256:` reference with 64 lowercase hex digits is a distinct attachment identity.

**Recorded basis**  The user rejected rewriting Claude identifiers. Exact import and round-trip links depend on preserving identity.

**Successors**  [`REF-03`](#ref-03) · [`ART-02`](#art-02)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/artifact-reference.ts:43-78`](src/artifact-reference.ts#L43-L78) · [`tests/figure-annotation.test.ts:162-168`](tests/figure-annotation.test.ts#L162-L168) · [`U11`](#record-u11)

<a id="ref-02"></a>

### REF-02 · Serialize complete annotation sources and notes

`RULE` `D` Native draft References retain each scientific note’s source, stable identity and location. Outgoing image annotations include the exact source, number, normalized coordinates and full text alongside one clean image per verified revision. Documents include original selection, pages or source range and the full note. Keep recognized scientific reference rendering and native thumbnails/lightbox; do not send extra numbered or captioned images.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="ref-03"></a>

### REF-03 · Parse only well-formed references

`NOW` `I` Recognize captured blocks and blockquoted native variants. Accept circled 1–20 or positive decimal pin numbers, finite in-range percentages and literal legacy quotation marks. Reject duplicate numbers, malformed pin-like suffixes, invalid UUID variants, placeholder tokens and invalid overlays. Continue looking for a later valid inline token.

**Inferred reason**  Ordinary prose and malformed input should not take over the host's text rendering or redirect a click.

**Evidence**  [`src/artifact-reference.ts:68-79`](src/artifact-reference.ts#L68-L79) · [`src/artifact-reference.ts:92-157`](src/artifact-reference.ts#L92-L157) · [`tests/figure-annotation.test.ts:162-205`](tests/figure-annotation.test.ts#L162-L205)

<a id="ref-04"></a>

### REF-04 · Distinguish an attachment candidate from a verified original

`NOW` `D` Resolve a candidate only from a single named text/image pair adjacent within one message and a unique matching version declaration for that name. Keep the overlay independent. Return the original block index and require the saved SHA-256 to verify the bytes.

**Recorded basis**  Reference captures included a marked first attachment labeled like the original. Neither name nor placement proves identity.

**Evidence**  [`src/artifact-reference.ts:169-216`](src/artifact-reference.ts#L169-L216) · [`tests/figure-annotation.test.ts:147-184`](tests/figure-annotation.test.ts#L147-L184) · [`README.md:120-126`](README.md#L120-L126) · [`U07`](#record-u07) · [`U10`](#record-u10)

<a id="ref-05"></a>

### REF-05 · Separate annotation display from outgoing content

`RULE` `D` Native draft References show readable source, number and note while retaining complete source identity and attachment associations for submission. Preview numbers do not modify original pixels. Sent scientific references retain readable text, native thumbnails and the lightbox; preserve unrelated following text, other version tokens and independent links.

**Recorded basis**  The approved annotation revision preserves native presentation and complete outgoing content.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts)

<a id="ref-06"></a>

### REF-06 · Keep history immutable and reverify reloaded sources

`RULE` `D` Historical annotations are read-only snapshots of the source revision, location and text at submission. Reusing one creates a new native draft Reference; editing a draft never changes history. Reopen only verified original bytes. An expired browser attachment ID after draft reload, a converted preview or a matching filename cannot stand in for the original.

**Recorded basis**  The approved annotation revision; see DOC-01 and PIN-08 for draft ownership and submission.

**Evidence**  [`client/image.tsx`](client/image.tsx) · [`client/image-quote.ts`](client/image-quote.ts) · [`client/word-quote.tsx`](client/word-quote.tsx) · [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx)

<a id="ref-07"></a>

### REF-07 · Keep native chat thumbnails clickable

`NOW` `D` For saved PNG, JPEG and WebP results feed the exact version image to `conversation.images.content` with thumbnail mode. A primary click opens that version when possible. Other saved files get a titled result action. Show a neutral unavailable state on lookup failure. Retire the separate Open figure action in chat. The imported transcript still has explicit Open exact version controls.

**Recorded basis**  The user rejected an extra chat entry absent from both workflows. A read-only transcript has a different navigation context.

**Evidence**  [`client/image.tsx:201-235`](client/image.tsx#L201-L235) · [`client/research.tsx:672-691`](client/research.tsx#L672-L691) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765) · [`client/research.tsx:109-124`](client/research.tsx#L109-L124) · [`U12`](#record-u12)

<a id="ref-08"></a>

### REF-08 · Deduplicate results within one turn

`NOW` `I` Gather valid UUIDs from assistant text and successful Python, R or publish metadata in turn order. A set renders each exact version once at the turn tail, including imported assistant references. Preserve distinct versions even when their names match.

**Inferred reason**  A tool and its reply can both cite one plot. Per-turn deduplication must not collapse later revisions.

**Evidence**  [`client/research-navigation.ts:29-53`](client/research-navigation.ts#L29-L53) · [`tests/research-navigation.test.ts:40-49`](tests/research-navigation.test.ts#L40-L49) · [`src/kernel-tools.ts:223`](src/kernel-tools.ts#L223) · [`src/research-tools.ts:43`](src/research-tools.ts#L43) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765)

<a id="ref-09"></a>

### REF-09 · Keep technical keys out of ordinary UI

`NOW` `I` Keep exact identifiers in model and archive payloads. In supported display text replace recognized tokens and standalone UUIDs with Figure, strip generated environment/artifact tails from tool disclosures and show titles, version labels and native inspection controls. Preserve numbers such as slope 4.000. Explicit hashes, source, raw evidence and downloads remain inspectable.

**Inferred reason**  Opaque IDs make normal reading harder. The formatter is presentation logic, with no promise of universal redaction in arbitrary code or raw data.

**Evidence**  [`src/artifact-reference.ts:59-66`](src/artifact-reference.ts#L59-L66) · [`client/research.tsx:56-79`](client/research.tsx#L56-L79) · [`client/research.tsx:109-144`](client/research.tsx#L109-L144) · [`client/research.tsx:162-174`](client/research.tsx#L162-L174) · [`tests/figure-annotation.test.ts:82-85`](tests/figure-annotation.test.ts#L82-L85) · [`src/plugin.ts:25-26`](src/plugin.ts#L25-L26)

<a id="ref-10"></a>

### REF-10 · Retire the hand-written UUID grammar

`OLD` `D` One draft recognized lowercase hexadecimal groups and hyphens by shape. Use Zod's UUID pattern for link candidates and `z.uuid()` at schema boundaries. Keep the attachment digest rule separate. A malformed variant may precede a good token, so scan past invalid candidates.

**Recorded basis**  The user asked to reuse an existing UUID implementation. A shape check admitted invalid variants. The regression fixture protects both the base image and an annotated overlay, and keeps later valid links reachable.

**Successors**  [`REF-03`](#ref-03) · [`ART-02`](#art-02)

**Evidence**  [`U15`](#record-u15) · [`U54`](#record-u54) · [`src/artifact-reference.ts:43-78`](src/artifact-reference.ts#L43-L78) · [`src/claim-review.ts:12-14`](src/claim-review.ts#L12-L14) · [`src/conversation-import.ts:26`](src/conversation-import.ts#L26) · [`tests/figure-annotation.test.ts:162-168`](tests/figure-annotation.test.ts#L162-L168) · [`d4ca5bd`](#git-d4ca5bd)

<a id="ref-11"></a>

### REF-11 · Replace short-key result buttons in chat

`OLD` `D` An intermediate turn tail rendered `Artifact` plus the first 8 identifier characters. Imported transcript actions also carried an 8-character suffix. Keep the exact target in the click handler. Use the native image thumbnail in chat and omit the suffix from transcript actions. Retain deduplication per turn.

**Recorded basis**  A short key still exposes a technical identifier and offers little visual recognition. The existing result image already gives the user a meaningful target. The remaining fallback labels elsewhere have their own audit entry.

**Successors**  [`REF-07`](#ref-07) · [`REF-08`](#ref-08) · [`REF-09`](#ref-09) · [`LIB-17`](#lib-17)

**Evidence**  [`U56`](#record-u56) · [`U12`](#record-u12) · [`client/research.tsx:109-124`](client/research.tsx#L109-L124) · [`client/research.tsx:672-691`](client/research.tsx#L672-L691) · [`client/research.tsx:757-765`](client/research.tsx#L757-L765) · [`client/research-navigation.ts:29-53`](client/research-navigation.ts#L29-L53)

<a id="sec-mig"></a>

## 12. Desktop onboarding and resumable migration

[Contents](#coverage) · [中文版](decisions.zh.md#sec-mig)

<a id="mig-01"></a>

### MIG-01 · Move the optional introduction behind native setup

`OLD` `D` HEAD registers the settings introduction at −50. The working tree orders it at 100 after native welcome and credential steps at −100 and 0 on slot-based hosts. Remember completion on skip or finish. Modern Desktop uses a different route.

**Recorded basis**  The user saw import before native setup had finished. Slot order cannot control a welcome screen mounted outside those slots.

**Successors**  [`MIG-02`](#mig-02) · [`MIG-03`](#mig-03) · [`MIG-04`](#mig-04)

**Evidence**  [`d4ca5bd`](#git-d4ca5bd) · [`client/Import.tsx:155-175`](client/Import.tsx#L155-L175) · [`docs/science-baseline.md:18`](docs/science-baseline.md#L18) · [`U13`](#record-u13)

<a id="mig-02"></a>

### MIG-02 · Wait until full-screen onboarding yields

`NOW` `D` On hosts with `dshOnboarding`, bind the shell overlay to `ui-settings-account`. Require ready state, step `done` after completion or skip, and a root without `inert`. Observe readiness and native overlay state, recheck before display and abort on teardown.

**Recorded basis**  This serves both a first launch and an existing installation without replaying or obscuring native onboarding.

**Evidence**  [`client/Import.tsx:97-140`](client/Import.tsx#L97-L140) · [`client/Import.tsx:142-153`](client/Import.tsx#L142-L153) · [`tests/desktop-import-notice.test.tsx:23-32`](tests/desktop-import-notice.test.tsx#L23-L32) · [`U13`](#record-u13)

<a id="mig-03"></a>

### MIG-03 · Detect availability quietly

`NOW` `D` Request only a boolean for visible, eligible and unimported roots. Ignore includeHidden during the probe. Missing databases, transient detection errors or inaccessible local storage do not block startup. A negative result consumes no offer.

**Recorded basis**  Detection should neither reveal titles nor import, create or attach any session.

**Evidence**  [`client/Import.tsx:8-16`](client/Import.tsx#L8-L16) · [`client/Import.tsx:115-131`](client/Import.tsx#L115-L131) · [`src/conversation-import.ts:64-85`](src/conversation-import.ts#L64-L85) · [`tests/conversation-import.test.ts:342-353`](tests/conversation-import.test.ts#L342-L353) · [`tests/desktop-import-notice.test.tsx:34-51`](tests/desktop-import-notice.test.tsx#L34-L51) · [`U13`](#record-u13)

<a id="mig-04"></a>

### MIG-04 · Offer once and leave the manual route

`NOW` `D` On a positive check set `dsh-science.import-intro` in local storage before showing a 15-second native English or Chinese toast. Import opens the existing dialog. Not now or timeout returns to idle. Notebook → Imported remains available. The key is per storage context, shared with the older introduction.

**Recorded basis**  The existing-install experience must be optional and nonblocking with no automatic migration.

**Evidence**  [`client/Import.tsx:115-140`](client/Import.tsx#L115-L140) · [`client/Import.tsx:155-172`](client/Import.tsx#L155-L172) · [`tests/desktop-import-notice.test.tsx:42-61`](tests/desktop-import-notice.test.tsx#L42-L61) · [`README.md:25-31`](README.md#L25-L31) · [`U13`](#record-u13)

<a id="mig-05"></a>

### MIG-05 · Keep the native offer test open

`OPEN` `D` The notice tests stub hooks, the form, network and local storage and check ordering, no-result, decline, opt-in and repeat suppression. Actual first-run, skipped and already-installed Desktop windows remain separate acceptance cases. The slot-based modal has no availability gate.

**Recorded basis**  A component test cannot establish actual shell timing or prove an installed host surfaces a toast.

**Evidence**  [`tests/desktop-import-notice.test.tsx:1-40`](tests/desktop-import-notice.test.tsx#L1-L40) · [`tests/desktop-import-notice.test.tsx:42-61`](tests/desktop-import-notice.test.tsx#L42-L61) · [`docs/science-baseline.md:18`](docs/science-baseline.md#L18) · [`U13`](#record-u13)

<a id="mig-06"></a>

### MIG-06 · Catalog an explicit host-local source

`NOW` `D` Read the host's local standalone SQLite catalog read-only, with an optional `DSH_SCIENCE_CLAUDE_DIR` override. Select root frames with messages in the tree or artifacts and order by latest update. Manual catalog requests include hidden roots and display conversation kind. Missing support returns 501 and an unopened database can yield an empty list. Group roots by source `project_id`. Show the original project name and disambiguate missing or duplicate names by ID. Group unassigned roots separately. The startup probe returns only availability.

**Recorded basis**  A deliberate import can include hidden work without advertising it at startup or depending on a cloud account.

**Evidence**  [`src/claude-import.ts:63-77`](src/claude-import.ts#L63-L77) · [`src/conversation-import.ts:64-85`](src/conversation-import.ts#L64-L85) · [`docs/science-baseline.md:18-20`](docs/science-baseline.md#L18-L20) · [`client/Import.tsx:8-16`](client/Import.tsx#L8-L16)

<a id="mig-07"></a>

### MIG-07 · Batch explicit selections

`RULE` `D` Keep search, selection by source and select all unimported conversations, including hidden ones. Use one destination per import. Show source counts and require a deliberate destination and confirmation to combine sources. Use the DSH directory picker, project creation and environment registration. Prefill an editable name from one named source, otherwise default to the folder name. Rename only a newly created project. For an existing main directory, offer the existing project or another folder without changing its settings. Reuse a created project after rename or import failure. Send batches of up to 50 UUIDs, deduplicate each request, reject concurrent imports with 409 and check cancellation between roots.

**Recorded basis**  Selection and destination stay explicit. Batches bound request size and allow progress and per-item outcomes.

**Evidence**  [`client/Import.tsx:21-93`](client/Import.tsx#L21-L93) · [`src/conversation-import.ts:36`](src/conversation-import.ts#L36) · [`src/conversation-import.ts:87-100`](src/conversation-import.ts#L87-L100) · [`src/plugin.ts:267-277`](src/plugin.ts#L267-L277)

<a id="mig-08"></a>

### MIG-08 · Report partial outcomes and continue natively

`NOW` `D` Warn that raw content can be sensitive. Disable dismissal while importing. Report visible messages, archived originals, versions, missing files or item errors. Expose a limited error set. Keep the footer accessible as results scroll. Refresh the native DSH session list once after the last attempted batch, including partial failure. Closing the results leaves imported titles visible in the workspace. Use native navigation for Open and report navigation errors.

**Recorded basis**  Users need to know what was copied, what is missing and when a continued chat may send visible history to a model.

**Evidence**  [`client/Import.tsx:33-91`](client/Import.tsx#L33-L91) · [`client/research.css:1-2`](client/research.css#L1-L2) · [`tests/desktop-import-notice.test.tsx:63-79`](tests/desktop-import-notice.test.tsx#L63-L79) · [`src/conversation-import.ts:173-185`](src/conversation-import.ts#L173-L185) · [`docs/science-baseline.md:22-25`](docs/science-baseline.md#L22-L25)

<a id="mig-09"></a>

### MIG-09 · Drop the session prefix and legacy reads

`OLD` `D` Early import used a scratch portable export and `claude-` session keys. A temporary compatibility approach recognized prefixed sessions and older archives. The later direction removed those branches. Use the original root UUID, standard UUID validation and the current store only. A proposed migration command stayed outside the committed package. The separate fixture conversion does not imply upgrade support.

**Recorded basis**  Explicit guidance superseded the compatibility proposal. Old prefixed records are outside current deduplication and may require separate handling.

**Successors**  [`MIG-10`](#mig-10) · [`ARC-10`](#arc-10)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/conversation-import.ts:99-112`](src/conversation-import.ts#L99-L112) · [`src/artifact-reference.ts:44-52`](src/artifact-reference.ts#L44-L52) · [`U11`](#record-u11) · [`U14`](#record-u14) · [`U15`](#record-u15) · [`U53`](#record-u53) · [`ART-21`](#art-21)

<a id="mig-10"></a>

### MIG-10 · Deduplicate by source root across workspaces

`RULE` `D` Deduplicate an import by original root and exact native workspace membership. Mark a root as imported only after its initial history is complete and the workspace contains it. New imports use the selected workspace’s default environment main directory from DSH’s environment registry. Use DSH’s current membership. Record the destination Workspace ID in the existing import marker of each new root. Projects can share a main directory, so paths cannot establish ownership.

**Recorded basis**  The user approved the rc.1 import and native Markdown plan: preserve exact versions and sources, reuse native persistence and read-only archived files, and leave existing libraries and personal data unchanged.

**Evidence**  [`src/conversation-import.ts:72-85`](src/conversation-import.ts#L72-L85) · [`src/conversation-import.ts:98-124`](src/conversation-import.ts#L98-L124) · [`tests/conversation-import.test.ts:100-122`](tests/conversation-import.test.ts#L100-L122)

<a id="mig-11"></a>

### MIG-11 · Seed history without replay

`NOW` `D` Create a bounded title and preserve native user and assistant messages, completed tool calls and their results, original UUIDs where present, and ordered completed turns and steps. Keep tool previews with their original result rather than creating a user message. Use an import provider label and the source model or unknown; append Science preset selection last. Import invokes no model or historical tools. Follow the native importer by reserving an empty system message in the first step for DSH to replace on resume. It contains no past instructions and does not count towards the imported message total.

**Recorded basis**  Historical responses remain history; a tool preview must not invent a user turn.

**Evidence**  [`src/claude-history.ts:69-116`](src/claude-history.ts#L69-L116) · [`src/claude-import.ts:133-168`](src/claude-import.ts#L133-L168) · [`tests/claude-preview.test.ts:10-23`](tests/claude-preview.test.ts#L10-L23)

<a id="mig-12"></a>

### MIG-12 · Use rc.1 native session creation and persistence

`RULE` `D` Preflight the selected conversation tree, evidence files and deterministic native seeds. Create sessions through `sessionData.create` → `agents.createFromData` → `handle.dispose`. DSH saves the seed and initializes permissions and titles. After transferring the data handle, do not prepare, flush or close it separately. Save verified artifacts and descendants before the root, then attach the workspace. Preserve original UUIDs, parent relationships and scientific version sources. Do not add a second persistence interface or import journal.

**Recorded basis**  The user approved reuse of rc.1 native creation, with persistence, permissions and titles owned by the host.

**Evidence**  [`src/plugin.ts:267-275`](src/plugin.ts#L267-L275) · [`src/conversation-import.ts:24-35`](src/conversation-import.ts#L24-L35) · [`src/conversation-import.ts:163-174`](src/conversation-import.ts#L163-L174) · [`tests/conversation-import.test.ts:100-122`](tests/conversation-import.test.ts#L100-L122)

<a id="mig-13"></a>

### MIG-13 · Reuse complete seeds without event-by-event continuation

`RULE` `D` If the root is missing, reconstruct seeds from the original source in the selected workspace. Use `sessionPersistence` read-only to verify each existing descendant’s session header, parent ID, delegation depth, complete initial events and immediately following ordinary `session/end-seed`. Require the expected boundary position and sequence number with an empty data object. DSH supplies the timestamp. Reuse complete matching records and preserve subsequent permissions, renaming and conversation history. Create only missing records. Reject incomplete records, source conflicts and ownership conflicts without appending missing events, overwriting data, attaching empty sessions or storing another seed.

**Recorded basis**  The user approved the native-import and interruption-recovery review proposal. Keep deduplication, workspace attachment repair and history preservation. Remove event-by-event continuation.

**Evidence**  [`src/conversation-import.ts:38-49`](src/conversation-import.ts#L38-L49) · [`src/conversation-import.ts:100-114`](src/conversation-import.ts#L100-L114) · [`src/conversation-import.ts:145-162`](src/conversation-import.ts#L145-L162) · [`tests/conversation-import.test.ts:436-483`](tests/conversation-import.test.ts#L436-L483)

<a id="mig-14"></a>

### MIG-14 · Distinguish missing-session creation from attachment retry

`RULE` `D` A descendant or artifact write failure must not publish the root. Retry reuses verified complete matching descendants and creates only missing sessions. If the native root is complete but workspace attachment failed, reuse stored content and repair only attachment and scientific associations without rewriting the root or rereading the source. If the log ends at the verified seed boundary, the session is inactive and its cached title is missing, use `agents.resume` → `handle.dispose` to finish initialization before attachment. Do not restart an initialized session. These changes apply to new imports without rewriting existing libraries or personal data. Before repairing attachment, check the saved destination and any recorded artifact ownership. If a prior record has no destination ID, require unambiguous existing ownership. Stop on conflicts or uncertainty. Preserve recorded working directories and later history.

**Recorded basis**  The user approved deduplication, attachment repair and native initialization recovery for complete records without another recovery system.

**Evidence**  [`src/conversation-import.ts:51-56`](src/conversation-import.ts#L51-L56) · [`src/conversation-import.ts:98-114`](src/conversation-import.ts#L98-L114) · [`tests/conversation-import.test.ts:100-122`](tests/conversation-import.test.ts#L100-L122) · [`tests/conversation-import.test.ts:151-169`](tests/conversation-import.test.ts#L151-L169) · [`tests/conversation-import.test.ts:436-461`](tests/conversation-import.test.ts#L436-L461)

<a id="mig-15"></a>

### MIG-15 · State the recovery limit for incomplete records

`RULE` `D` Do not retain a duplicate import journal or recovery UI. Missing sessions can be recreated from an available source. Report saved records with incomplete seeds as errors, even when the source remains available. Do not repair them event by event, invent records or replay historical actions.

**Recorded basis**  The user approved removing event-by-event continuation while retaining protection against empty-session attachment and overwriting existing content.

**Evidence**  [`src/conversation-import.ts:38-48`](src/conversation-import.ts#L38-L48) · [`src/conversation-import.ts:100-114`](src/conversation-import.ts#L100-L114) · [`src/research.ts:82-89`](src/research.ts#L82-L89) · [`client/research.tsx:475-485`](client/research.tsx#L475-L485) · [`client/Import.tsx:80-93`](client/Import.tsx#L80-L93) · [`U12`](#record-u12) · [`tests/conversation-import.test.ts:124-136`](tests/conversation-import.test.ts#L124-L136)

<a id="mig-16"></a>

### MIG-16 · Separate discovery from the former export filter

`OLD` `I` The first catalog and the committed baseline limited results to 1,000 recently updated, visible agent roots with messages directly on the root. The working catalog broadens eligibility to trees and artifact-bearing roots. It treats a manual request for hidden conversations separately from the startup probe.

**Inferred reason**  A non-agent root or a conversation with only delegated work or files could be absent even from the manual picker. Advertising hidden work automatically would defeat its visibility setting.

**Successors**  [`MIG-03`](#mig-03) · [`MIG-06`](#mig-06)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/claude-import.ts:63-77`](src/claude-import.ts#L63-L77) · [`src/conversation-import.ts:63-85`](src/conversation-import.ts#L63-L85) · [`tests/conversation-import.test.ts:342-353`](tests/conversation-import.test.ts#L342-L353)

<a id="mig-17"></a>

### MIG-17 · Retire existence as a completion flag

`RULE` `D` Publication is complete only when the root native seed is complete and the workspace contains it. Check existing native records for safe retry rather than maintaining import status in Science.

**Recorded basis**  User-approved native session import without duplicate archive or journal.

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/conversation-import.ts:72-85`](src/conversation-import.ts#L72-L85) · [`src/conversation-import.ts:98-114`](src/conversation-import.ts#L98-L114) · [`tests/conversation-import.test.ts:100-169`](tests/conversation-import.test.ts#L100-L169)

<a id="mig-18"></a>

### MIG-18 · Limit the hidden-chat walkthrough to the operations observed

`RUN` `D` The adaptation record identifies standalone 0.1.76 and isolated DSH Web 0.3.0-rc.3 build `4dc8703c334f03becd46d65654a70ca4303424be`. A synthetic hidden conversation opened from Notebook showed its title, visible chat history and Science Mode. Its image download matched the source. A live follow-up, pin navigation in that continued chat and a full native-style run remained open.

**Recorded basis**  The picker can deliberately expose hidden sessions while the startup notice excludes them. This result concerns the manual path and cannot prove a Desktop welcome sequence, model handoff or restored kernel.

**Evidence**  [`docs/parity.md:55-60`](docs/parity.md#L55-L60) · [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`README.md:17-22`](README.md#L17-L22) · [`tests/conversation-import.test.ts:167-245`](tests/conversation-import.test.ts#L167-L245) · [`U13`](#record-u13)

<a id="sec-arc"></a>

## 13. Private archives and portable imports

[Contents](#coverage) · [中文版](decisions.zh.md#sec-arc)

<a id="arc-01"></a>

### ARC-01 · Separate continuation and portable transfer

`NOW` `D` Direct import seeds a continuable DSH session, archives original blocks locally and includes ephemeral versions. Portable export selects one conversation's visible history and saved non-ephemeral files. Portable import attaches a read-only transcript to the chosen DSH session. Neither path restores kernel RAM, remote resources or the entire workspace.

**Recorded basis**  The two tasks have different privacy and continuation requirements.

**Evidence**  [`docs/science-baseline.md:16-25`](docs/science-baseline.md#L16-L25) · [`docs/science-baseline.md:29-42`](docs/science-baseline.md#L29-L42) · [`src/claude-import.ts:119-149`](src/claude-import.ts#L119-L149) · [`client/research.tsx:612-622`](client/research.tsx#L612-L622) · [`U10`](#record-u10)

<a id="arc-02"></a>

### ARC-02 · Read a consistent conversation tree

`NOW` `I` Open SQLite read-only, begin a read transaction and confirm the requested eligible root. Order versions by artifact creation and version number and messages by frame and index. Convert stored times to ISO for versions. Only the observed standalone schema is covered.

**Inferred reason**  A stable order and common database snapshot keep references associated with the selected conversation. External files still need byte checks.

**Evidence**  [`src/claude-import.ts:48-67`](src/claude-import.ts#L48-L67) · [`src/claude-import.ts:119-145`](src/claude-import.ts#L119-L145) · [`tests/conversation-import.test.ts:11-24`](tests/conversation-import.test.ts#L11-L24) · [`tests/conversation-import.test.ts:167-196`](tests/conversation-import.test.ts#L167-L196)

<a id="arc-03"></a>

### ARC-03 · Project native messages and completed tool results

`NOW` `D` Normalize string and block content and preserve known message UUIDs. Project each frame into its own native session, including completed tool calls and results. Keep tool-result text and images with their original result, never a synthetic user turn. Extract only recognized annotations from internal notices; preserve host preview descriptions, other notices, hidden instructions, thinking and unprojected blocks as source evidence without sending them as active instructions.

**Recorded basis**  Continuation may send active history to a model. Source notices must not become new user instructions.

**Evidence**  [`src/claude-import.ts:125-168`](src/claude-import.ts#L125-L168) · [`src/claude-history.ts:14-66`](src/claude-history.ts#L14-L66) · [`src/conversation-import.ts:129-147`](src/conversation-import.ts#L129-L147) · [`tests/claude-preview.test.ts:10-23`](tests/claude-preview.test.ts#L10-L23)

<a id="arc-04"></a>

### ARC-04 · Preserve relevant source evidence without a duplicate archive

`RULE` `D` Leave the original source unchanged. Import native visible conversations, completed tools and results, images, child sessions, exact artifact versions and their provenance. Retain original text and version associations when rewriting an assistant Markdown target for display. Keep otherwise-lost source-specific evidence without another full transcript, unrelated host records, account credentials or global settings. Keep frame project IDs and the original root project name in the same source snapshot for provenance only. Do not copy the projects table or apply source instructions or settings.

**Recorded basis**  Changing a display target must not discard its original text or provenance.

**Evidence**  [`src/claude-import.ts:83-101`](src/claude-import.ts#L83-L101) · [`src/claude-import.ts:174-193`](src/claude-import.ts#L174-L193) · [`src/conversation-import.ts:129-147`](src/conversation-import.ts#L129-L147) · [`tests/conversation-import.test.ts:208-245`](tests/conversation-import.test.ts#L208-L245)

<a id="arc-05"></a>

### ARC-05 · Read imported activity from native records

`RULE` `D` Read imported history and activity from DSH native sessions and attachments, and artifact-specific evidence from version records. Use native Markdown and file previews for ordinary display; preserve Science cards for the exact version, provenance and annotations. Do not maintain a duplicate transcript or renderer. Portable input not yet represented in the native conversation remains read-only source evidence. Report missing files.

**Recorded basis**  DSH already owns conversation history and ordinary file rendering; Science retains artifact-specific semantics.

**Evidence**  [`src/research.ts:652-701`](src/research.ts#L652-L701) · [`client/research.tsx:493-507`](client/research.tsx#L493-L507) · [`client/research.tsx:571-579`](client/research.tsx#L571-L579) · [`tests/conversation-import.test.ts:248-301`](tests/conversation-import.test.ts#L248-L301)

<a id="arc-06"></a>

### ARC-06 · Resolve images within their frame and exact saved version

`NOW` `D` Resolve disk references in their frame and deduplicate by frame and source string. A verified `_saved_artifact.vid` may supply that exact version’s original bytes when its tool preview is missing. Do not choose an artifact by name, recency or another frame. Keep previews and original result text with their tool result; retain host preview descriptions as source evidence and preserve unavailable references.

**Recorded basis**  An explicit saved version identifies an original; a matching filename does not.

**Evidence**  [`src/claude-images.ts:41-97`](src/claude-images.ts#L41-L97) · [`tests/claude-images.test.ts:7-33`](tests/claude-images.test.ts#L7-L33)

<a id="arc-07"></a>

### ARC-07 · Verify images before native attachment storage

`NOW` `D` Verify available image bytes before storing them through DSH attachments. Keep frame-directory and hash checks for loose disk images and retain verified originals as evidence when attachment storage is unavailable. Preview fallback requires an explicit verified saved version, not a filename match. Preserve explanations and notifications as evidence without converting them into user messages or executable instructions.

**Recorded basis**  Reuse native attachment storage for supported images and retain evidence when a preview is unavailable.

**Evidence**  [`src/claude-images.ts:17-38`](src/claude-images.ts#L17-L38) · [`src/claude-images.ts:66-97`](src/claude-images.ts#L66-L97) · [`src/conversation-import.ts:133-145`](src/conversation-import.ts#L133-L145) · [`tests/claude-images.test.ts:24-33`](tests/claude-images.test.ts#L24-L33)

<a id="arc-08"></a>

### ARC-08 · Specify portable limits without truncation

`NOW` `I` Validate `claude-science-local-v1`, UUIDs, positive version numbers, byte counts and SHA-256. Reject repeated version IDs or series/number pairs. Portable limits are 1,000 source rows, 1,048,576 JSON characters per row, 200 visible messages, 60 versions, 16 MiB per asset, 96 MiB total, 131,072 characters per reconstructed code field and a 12 MiB manifest.

**Inferred reason**  Exceeding a limit must fail explicitly. Native import has a separate size policy and does not impose these aggregate export limits.

**Evidence**  [`src/claude-import.ts:6-33`](src/claude-import.ts#L6-L33) · [`src/claude-import.ts:122-148`](src/claude-import.ts#L122-L148) · [`src/research.ts:93-106`](src/research.ts#L93-L106) · [`tests/conversation-import.test.ts:159-165`](tests/conversation-import.test.ts#L159-L165)

<a id="arc-09"></a>

### ARC-09 · Publish the portable directory only after checks

`NOW` `I` Require a data directory, exact root UUID and new output folder. Stage verified files under `artifacts/<version UUID>` and a manifest under private permissions in a sibling temporary directory. Rename into the new destination and clean up temporary output. Report counts and provide CLI help.

**Inferred reason**  A recipient should not mistake a partially copied export for a complete transfer.

**Evidence**  [`tools/export-claude-science.mjs:10-42`](tools/export-claude-science.mjs#L10-L42) · [`src/claude-import.ts:146-149`](src/claude-import.ts#L146-L149) · [`tests/conversation-import.test.ts:159-195`](tests/conversation-import.test.ts#L159-L195) · [`tests/package-contents.test.ts:33-34`](tests/package-contents.test.ts#L33-L34)

<a id="arc-10"></a>

### ARC-10 · Preflight every version and keep absence explicit

`NOW` `D` Require safe file components, a basename, exact length and SHA-256. Preflight before copying, reject collisions or changed bytes and reuse matching imports. Native import records missing files; portable import fails on them. Rewrite only a complete supported single- or double-closing-brace target for a verified available version. Leave unavailable references intact; never substitute by name or recency.

**Recorded basis**  An unavailable old version must never acquire a newer version’s bytes, evidence or annotations.

**Evidence**  [`src/research.ts:85-106`](src/research.ts#L85-L106) · [`src/research.ts:364-386`](src/research.ts#L364-L386) · [`src/claude-import.ts:174-193`](src/claude-import.ts#L174-L193) · [`tests/conversation-import.test.ts:208-245`](tests/conversation-import.test.ts#L208-L245)

<a id="arc-11"></a>

### ARC-11 · Preserve origin, exact cards and annotation identity

`NOW` `D` Store source session, series, version number, original UUID and time. Before display rewriting, associate messages only with the exact version named by an explicit version attachment, complete source target or original/overlay annotation. Recognize the supported single- and double-closing-brace source forms. Preserve original source text and reconstruction labels; keep cards and annotation entry points tied to that version rather than inferring ownership from a file path or tool turn.

**Recorded basis**  Source matching precedes display rewriting; a projected path must not replace the original source record.

**Evidence**  [`src/claude-import.ts:36-60`](src/claude-import.ts#L36-L60) · [`src/research.ts:278-287`](src/research.ts#L278-L287) · [`src/artifact-reference.ts:57-76`](src/artifact-reference.ts#L57-L76) · [`tests/conversation-import.test.ts:208-245`](tests/conversation-import.test.ts#L208-L245)

<a id="arc-12"></a>

### ARC-12 · Continue a conversation without changing its evidence

`RULE` `D` Native and imported references retain exact-version and annotation semantics. New imports may replace verified assistant Markdown targets with absolute named read-only links in the archive, while retaining their original source and version association. Continue with new DSH turns and execution evidence. An unavailable historical image remains unavailable; do not substitute the latest version, replay tools, rewrite old libraries or change personal data.

**Recorded basis**  A replacement figure or new runtime would change the result seen by the original author.

**Evidence**  [`src/claude-import.ts:174-193`](src/claude-import.ts#L174-L193) · [`src/research-blobs.ts:17-30`](src/research-blobs.ts#L17-L30) · [`tests/conversation-import.test.ts:208-245`](tests/conversation-import.test.ts#L208-L245) · [`tests/research.test.ts:287-332`](tests/research.test.ts#L287-L332)

<a id="arc-13"></a>

### ARC-13 · Retire the silent transcript cuts

`OLD` `D` The first portable exporter filtered out JSON rows longer than 1,048,576 characters in SQL and sliced each visible message at 32,768 code units. The revised reader detects oversize source rows, keeps accepted visible text intact and enforces the complete encoded manifest budget before delivery.

**Recorded basis**  A valid-looking export could lose a message, a trailing annotation or a qualification. A reported limit lets the recipient distinguish a complete export from a failed one.

**Successors**  [`ARC-08`](#arc-08) · [`ARC-09`](#arc-09)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`docs/science-baseline.md:29-42`](docs/science-baseline.md#L29-L42) · [`src/claude-import.ts:119-149`](src/claude-import.ts#L119-L149) · [`tests/conversation-import.test.ts:159-195`](tests/conversation-import.test.ts#L159-L195)

<a id="sec-env"></a>

## 14. Execution environments and package evidence

[Contents](#coverage) · [中文版](decisions.zh.md#sec-env)

<a id="env-01"></a>

### ENV-01 · Separate the earlier environment proposals

`OLD` `D` A Pixi-first mixed-project proposal preceded the project-lock implementation. A later walkthrough prioritized micromamba for reference parity and deferred additional uv integration. The tree still supports existing uv and Pixi projects plus separately installed named prefixes. It has no new-project provisioner.

**Recorded basis**  The earlier argument concerned portable project locks. The walkthrough concerned matching a managed reference environment. These aims explain the apparent conflict.

**Successors**  [`ENV-02`](#env-02) · [`ENV-03`](#env-03) · [`ENV-05`](#env-05) · [`ENV-11`](#env-11)

**Evidence**  [`U16`](#record-u16) · [`docs/parity.md:62-65`](docs/parity.md#L62-L65) · [`src/kernel-tools.ts:53-82`](src/kernel-tools.ts#L53-L82) · [`README.md:47-67`](README.md#L47-L67)

<a id="env-02"></a>

### ENV-02 · Select a prepared project Python

`NOW` `D` Prefer `uv.lock` with `pyproject.toml` and `.venv/bin/python`. Otherwise require `pixi.lock`, `pixi.toml` or its pyproject equivalent and `.pixi/envs/default/bin/python`. Use that interpreter with isolated, unbuffered flags for the bridge. Require Jupyter client and IPython kernel components where used.

**Recorded basis**  A missing selected environment must surface as an error. Starting a cell must not install software, rewrite a lock or silently select system Python.

**Evidence**  [`README.md:47-56`](README.md#L47-L56) · [`src/kernel-tools.ts:53-64`](src/kernel-tools.ts#L53-L64) · [`tests/kernel-tools.test.ts:41-62`](tests/kernel-tools.test.ts#L41-L62) · [`tests/kernel-tools.test.ts:109-121`](tests/kernel-tools.test.ts#L109-L121)

<a id="env-03"></a>

### ENV-03 · Pin project R separately

`NOW` `D` For R also require `uvr.toml` and an exact three-part version in the R section of `uvr.lock`. Resolve the installed executable from the default version store or absolute `UVR_R_INSTALL_DIR` and IRkernel from `.uvr/library`. Start R directly, with the project Python still supplying Jupyter client.

**Recorded basis**  The selected R and library must agree with the project. No system R or environment-solving launcher should intervene at execution.

**Evidence**  [`README.md:53-56`](README.md#L53-L56) · [`src/kernel-tools.ts:65-82`](src/kernel-tools.ts#L65-L82) · [`tools/jupyter-bridge.py:88-96`](tools/jupyter-bridge.py#L88-L96) · [`tests/kernel-tools.test.ts:54-61`](tests/kernel-tools.test.ts#L54-L61) · [`U16`](#record-u16)

<a id="env-04"></a>

### ENV-04 · Control R library resolution

`NOW` `I` Remove inherited R home and library overrides in the bridge. Set the selected user library, clear the site library, point dynamic library paths at the chosen prefix and run vanilla, noninteractive IRkernel.

**Inferred reason**  Ambient R configuration can load a different installation or package set. The named fixture checks both R home and IRkernel path.

**Evidence**  [`tools/jupyter-bridge.py:82-97`](tools/jupyter-bridge.py#L82-L97) · [`tests/kernel-tools.test.ts:169-191`](tests/kernel-tools.test.ts#L169-L191)

<a id="env-05"></a>

### ENV-05 · Resolve named prefixes inside the registry

`NOW` `I` Only accept a 1–64 character alphanumeric-led name with letters, digits, underscores or hyphens under `$DSH_HOME/science/environments`. Require a nonredirecting prefix, Conda history and Python inside it. R additionally requires the executable and IRkernel in that prefix.

**Inferred reason**  An arbitrary path or redirected installation would undermine the selected environment boundary.

**Evidence**  [`src/kernel-tools.ts:85-112`](src/kernel-tools.ts#L85-L112) · [`src/research.ts:154-155`](src/research.ts#L154-L155) · [`tests/kernel-tools.test.ts:137-151`](tests/kernel-tools.test.ts#L137-L151) · [`README.md:58-65`](README.md#L58-L65)

<a id="env-06"></a>

### ENV-06 · Remember selection per language and session

`NOW` `D` Omitting `environment` retains that language's current choice, initially `project`. Explicit `project` returns to the workspace. A changed execution key closes the old kernel. A named prefix can be selected from another session, which gets independent live state.

**Recorded basis**  Reusing installed packages is useful across chats. Sharing variables between chats would break isolation.

**Evidence**  [`src/kernel-tools.ts:197-212`](src/kernel-tools.ts#L197-L212) · [`src/kernel-tools.ts:251-263`](src/kernel-tools.ts#L251-L263) · [`README.md:60-77`](README.md#L60-L77) · [`tests/kernel-tools.test.ts:150-191`](tests/kernel-tools.test.ts#L150-L191)

<a id="env-07"></a>

### ENV-07 · Separate locks from prefix history

`NOW` `D` Fingerprint lock and manifest bytes with SHA-256 under an 8 MiB file guard. For project plots recapture files and keep only path and digest matches. Named environments record the name and `conda-meta/history` digest with capture disabled.

**Recorded basis**  A history hash is neither a full lock nor an installed inventory. A post-cell change must not be saved as the original environment.

**Evidence**  [`src/kernel-tools.ts:46-51`](src/kernel-tools.ts#L46-L51) · [`src/kernel-tools.ts:63-82`](src/kernel-tools.ts#L63-L82) · [`src/kernel-tools.ts:110-112`](src/kernel-tools.ts#L110-L112) · [`src/kernel-tools.ts:299-306`](src/kernel-tools.ts#L299-L306) · [`README.md:64-70`](README.md#L64-L70)

<a id="env-08"></a>

### ENV-08 · Query the producing kernel for installed packages

`NOW` `D` After a successful image-producing cell query the running Python or R process for language version and sorted package/version pairs. Use Python distribution metadata or uncached R installed packages in isolated bindings. Suppress notebook history for the probe and separate probe output from the user's output.

**Recorded basis**  A lock describes intended dependencies. Only a runtime observation can report installed versions visible to that kernel, including session-local paths.

**Evidence**  [`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79) · [`tools/jupyter-bridge.py:137-143`](tools/jupyter-bridge.py#L137-L143) · [`src/kernel-tools.ts:30-34`](src/kernel-tools.ts#L30-L34) · [`src/kernel-tools.ts:312-317`](src/kernel-tools.ts#L312-L317) · [`tests/kernel-tools.test.ts:183-190`](tests/kernel-tools.test.ts#L183-L190) · [`U43`](#record-u43)

<a id="env-09"></a>

### ENV-09 · Allow absent inventory

`NOW` `I` The bridge drops an unavailable inventory, malformed JSON or output exceeding 524,288 characters. The receiver validates version and nonempty package pairs. Absent or invalid snapshots can leave a successful plot with no inventory. Old, manually published and text-only results have no guarantee of a runtime inventory.

**Inferred reason**  Losing supplementary information should not justify inventing packages or discarding an otherwise valid figure.

**Evidence**  [`tools/jupyter-bridge.py:67-79`](tools/jupyter-bridge.py#L67-L79) · [`src/kernel-tools.ts:30-34`](src/kernel-tools.ts#L30-L34) · [`src/kernel-tools.ts:135-141`](src/kernel-tools.ts#L135-L141) · [`README.md:91-93`](README.md#L91-L93)

<a id="env-10"></a>

### ENV-10 · Separate managed packages from session-local installs

`REF` `D` The standalone walkthrough records starter Python 3.11.18 and R 4.5.3, a managed named-environment installer and a separate session-local layer. Inspection found isolated wheel-only pip with existing-package constraints in the managed PyPI path. Compute settings concern remote targets.

**Recorded basis**  The reference distinguishes installation lifetimes. Restart persistence and disappearance after shutdown require different tests.

**Evidence**  [`docs/parity.md:33-34`](docs/parity.md#L33-L34) · [`docs/parity.md:65`](docs/parity.md#L65)

<a id="env-11"></a>

### ENV-11 · Leave installation operations unclaimed

`GAP` `I` DSH selects installed prefixes and records package snapshots. The audited path has no starter provisioning, managed install/create UI, separate guaranteed ephemeral package layer or chronological Operations table. Mirror, GPU and installation-admission cases remain open.

**Inferred reason**  Package names, lock bytes and a Conda history digest cannot reconstruct who installed what, by which route or when.

**Evidence**  [`docs/parity.md:33-34`](docs/parity.md#L33-L34) · [`docs/parity.md:65`](docs/parity.md#L65) · [`README.md:58-69`](README.md#L58-L69) · [`src/kernel-tools.ts:85-112`](src/kernel-tools.ts#L85-L112) · [`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79)

<a id="sec-ker"></a>

## 15. Kernel ownership, limits and capture

[Contents](#coverage) · [中文版](decisions.zh.md#sec-ker)

<a id="ker-01"></a>

### KER-01 · Use upstream Jupyter over private IPC

`NOW` `D` Replace earlier custom execution handling with a packaged Python bridge and upstream Jupyter client. Build a temporary kernel spec and connection file, use Unix sockets under a private temporary directory and wait up to 15 seconds for readiness. Stop channels and shut down on exit. No JupyterLab, Jupyter Server or listening TCP service is required.

**Recorded basis**  DSH needs stateful Python and R without a second browser workspace. The current bridge assumes a POSIX-style host.

**Evidence**  [`README.md:45-50`](README.md#L45-L50) · [`tools/jupyter-bridge.py:1-17`](tools/jupyter-bridge.py#L1-L17) · [`tools/jupyter-bridge.py:82-115`](tools/jupyter-bridge.py#L82-L115) · [`tools/jupyter-bridge.py:144-157`](tools/jupyter-bridge.py#L144-L157) · [`U16`](#record-u16)

<a id="ker-02"></a>

### KER-02 · Constrain a language call

`RULE` `D` Python and R interactive execution requires a workspace-relative .ipynb path, nonblank code up to 64 KiB and a label. Create the selected notebook and append a code cell if absent; optionally select an existing code cell and supply its expected source when editing. Verify the file is inside the writable workspace and its language matches. Keep working directory, environment and exact artifact parent optional. Ordinary shell/script execution remains native.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`src/kernel-tools.ts:189-215`](src/kernel-tools.ts#L189-L215) · [`src/kernel-tools.ts:225-241`](src/kernel-tools.ts#L225-L241) · [`src/kernel-tools.ts:289-292`](src/kernel-tools.ts#L289-L292) · [`tests/kernel-tools.test.ts:109-135`](tests/kernel-tools.test.ts#L109-L135)

<a id="ker-03"></a>

### KER-03 · Resolve confinement before spawn

`HOST` `D` Reject remote execution selections and unknown sandbox modes. Ask DSH to confine the argument vector unless the resolved mode is full access. Require a nonempty resulting command. Launch through DSH subprocess pipes in the workspace with a one-second termination grace. Recheck disposal and cancellation after asynchronous confinement.

**Recorded basis**  Permissions are determined by the host before launch. The test adapter records policy calls but cannot prove operating-system enforcement.

**Evidence**  [`src/kernel-tools.ts:17-27`](src/kernel-tools.ts#L17-L27) · [`src/kernel-tools.ts:228-240`](src/kernel-tools.ts#L228-L240) · [`src/kernel-tools.ts:259-283`](src/kernel-tools.ts#L259-L283) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`tests/kernel-tools.test.ts:123-135`](tests/kernel-tools.test.ts#L123-L135) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56)

<a id="ker-04"></a>

### KER-04 · Reuse only a matching live kernel

`RULE` `D` Key live kernels by DSH session, canonical notebook path and language. Reuse the matching environment, policy and invocation; close on a changed execution key. Give distinct process generations distinct execution groups. Never silently share variables across notebooks.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`src/kernel-tools.ts:115-120`](src/kernel-tools.ts#L115-L120) · [`src/kernel-tools.ts:189-201`](src/kernel-tools.ts#L189-L201) · [`src/kernel-tools.ts:251-282`](src/kernel-tools.ts#L251-L282) · [`tests/kernel-tools.test.ts:41-69`](tests/kernel-tools.test.ts#L41-L69)

<a id="ker-05"></a>

### KER-05 · Remove the five-minute kernel timeout

`OLD` `D` An earlier timer killed idle kernels after 300 seconds. Keep state for a live session until explicit disposal, service close, cancellation, timeout, policy/environment replacement or process failure. On session disposal close its kernels and release their slots.

**Recorded basis**  Real idle loss broke follow-ups. Removing the timer alone would let abandoned sessions exhaust capacity.

**Successors**  [`KER-04`](#ker-04) · [`KER-06`](#ker-06)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/kernel-tools.ts:189-200`](src/kernel-tools.ts#L189-L200) · [`src/kernel-tools.ts:338`](src/kernel-tools.ts#L338) · [`tests/kernel-tools.test.ts:194-239`](tests/kernel-tools.test.ts#L194-L239) · [`U17`](#record-u17)

<a id="ker-06"></a>

### KER-06 · Bound concurrent kernels and cell execution

`NOW` `I` Count starting and live processes toward a 16-kernel service limit. Reject another start for the same language and execution key while it is pending. One kernel accepts one pending cell. Clear reservations even on failed starts and remove the matching instance on close.

**Inferred reason**  The start guard prevents duplicate launches during asynchronous preparation. It can also make another session with the same key retry.

**Evidence**  [`src/kernel-tools.ts:163-166`](src/kernel-tools.ts#L163-L166) · [`src/kernel-tools.ts:261-284`](src/kernel-tools.ts#L261-L284) · [`tests/kernel-tools.test.ts:194-239`](tests/kernel-tools.test.ts#L194-L239)

<a id="ker-07"></a>

### KER-07 · Retain the requested working directory

`NOW` `I` Resolve a requested directory against the canonical workspace and reject escapes. Change directory in the running language, then run the code only on success. Omission retains the previous directory. Save the last requested directory relative to the workspace or `.` for its root.

**Inferred reason**  A later cell often relies on earlier relative paths. Recorded requests cannot track arbitrary directory changes inside user code.

**Evidence**  [`src/kernel-tools.ts:243-250`](src/kernel-tools.ts#L243-L250) · [`src/kernel-tools.ts:285-292`](src/kernel-tools.ts#L285-L292) · [`tools/jupyter-bridge.py:131-139`](tools/jupyter-bridge.py#L131-L139) · [`tests/kernel-tools.test.ts:65-70`](tests/kernel-tools.test.ts#L65-L70)

<a id="ker-08"></a>

### KER-08 · Wait for complete display output

`NOW` `I` Use Jupyter interactive execution matched to the parent message, wait for IOPub idle and the shell reply, disable stdin and give execution 115 seconds. Use tagged newline JSON between DSH and the bridge. Require matching tags and text. Malformed or over-budget frames close the kernel.

**Inferred reason**  A shell reply can arrive before an image. An out-of-sequence response would associate output with the wrong cell.

**Evidence**  [`tools/jupyter-bridge.py:17-42`](tools/jupyter-bridge.py#L17-L42) · [`src/kernel-tools.ts:122-151`](src/kernel-tools.ts#L122-L151) · [`src/kernel-tools.ts:166-181`](src/kernel-tools.ts#L166-L181)

<a id="ker-09"></a>

### KER-09 · Limit text and inline media

`NOW` `I` Collect stream text, PNG displays and plain text fallback. Keep up to 16 PNGs within an aggregate base64 budget of roughly 2 MiB decoded. Overflow can produce a notice or plain text. Cap bridge text and the Node output tail at 65,536 characters each and the Node transport buffer at 4,194,304 characters. Keep explicit error output when available.

**Inferred reason**  A single cell must not fill the transport. Bounded output may omit earlier text or images, so recorded logs have limits.

**Evidence**  [`tools/jupyter-bridge.py:12-34`](tools/jupyter-bridge.py#L12-L34) · [`tools/jupyter-bridge.py:119-143`](tools/jupyter-bridge.py#L119-L143) · [`src/kernel-tools.ts:37-38`](src/kernel-tools.ts#L37-L38) · [`src/kernel-tools.ts:128-155`](src/kernel-tools.ts#L128-L155) · [`src/kernel-tools.ts:215-223`](src/kernel-tools.ts#L215-L223)

<a id="ker-10"></a>

### KER-10 · Differentiate code errors and state loss

`NOW` `I` An ordinary execution error records failure and any captured cell output while allowing the process to remain usable. Cancellation or the 120-second host timeout terminates the kernel and clears variables. Treat a successful empty response as `(No output)`.

**Inferred reason**  A code exception need not erase earlier work. A cancelled or unresponsive process has uncertain state and should start fresh.

**Evidence**  [`src/kernel-tools.ts:156-187`](src/kernel-tools.ts#L156-L187) · [`src/kernel-tools.ts:327-335`](src/kernel-tools.ts#L327-L335) · [`tests/kernel-tools.test.ts:63-65`](tests/kernel-tools.test.ts#L63-L65) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`README.md:70-77`](README.md#L70-L77)

<a id="ker-11"></a>

### KER-11 · Persist the attempt before execution

`RULE` `D` Before interactive execution, write the selected code cell to the real workspace .ipynb. Record an execution ID, notebook path, stable cell ID, exact code, environment, time, group, directory, status and captured output in execution_log. Finalize a running record once; do not modify completed executions or duplicate a whole notebook. Link produced artifact versions to execution IDs and resolve replay history from those immutable records. The notebook retains the current editable cell and latest output. Keep the execution group in the `record` JSON and use a SQLite expression index for queries by session, group and time.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence and index queries by execution group.

**Evidence**  [`src/research.ts:33-44`](src/research.ts#L33-L44) · [`src/research.ts:170-193`](src/research.ts#L170-L193) · [`src/kernel-tools.ts:288-335`](src/kernel-tools.ts#L288-L335)

<a id="ker-12"></a>

### KER-12 · Return native images and archive metadata together

`NOW` `I` Save each accepted PNG through the attachment service when present, expose the first and full image list and render native image blocks. Return an environment label, internal exact references and presentation metadata for the cell and versions. Report unavailable attachment storage even when archival succeeded.

**Inferred reason**  Chat, Notebook and artifacts consume different representations of one recorded execution.

**Evidence**  [`src/kernel-tools.ts:215-224`](src/kernel-tools.ts#L215-L224) · [`src/kernel-tools.ts:298-326`](src/kernel-tools.ts#L298-L326) · [`tests/kernel-tools.test.ts:71-84`](tests/kernel-tools.test.ts#L71-L84) · [`client/research.tsx:56-78`](client/research.tsx#L56-L78)

<a id="sec-nbk"></a>

## 16. Notebook dispatch, trust and navigation

[Contents](#coverage) · [中文版](decisions.zh.md#sec-nbk)

<a id="nbk-01"></a>

### NBK-01 · Move Notebook out of the composer

`OLD` `D` The committed implementation adds a Notebook button below the input and opens a combined Science tab. The working tree instead contributes Notebook and Artifacts to sidebar Start at orders 40 and 50. Use the existing plus control to return to Start. Artifact preview is a destination without a guide entry.

**Recorded basis**  The extra composer button was judged inconsistent with DSH. Native tab discovery avoids another permanent entry.

**Successors**  [`NBK-02`](#nbk-02) · [`LIB-03`](#lib-03)

**Evidence**  [`d4ca5bd`](#git-d4ca5bd) · [`README.md:12-15`](README.md#L12-L15) · [`client/research.tsx:694-729`](client/research.tsx#L694-L729) · [`U15`](#record-u15)

<a id="nbk-02"></a>

### NBK-02 · Follow only live foreground calls

`NOW` `I` Subscribe to the mounted session, rebind on change and open Notebook only for newly appended Python or R tool calls in the current Science session. Ignore historical replacements, prepends, shell calls, other presets and background sessions. Unsubscribe on disposal.

**Inferred reason**  Rehydrating history or switching chats must not steal the user's current pane.

**Evidence**  [`client/research-navigation.ts:3-27`](client/research-navigation.ts#L3-L27) · [`tests/research-navigation.test.ts:13-38`](tests/research-navigation.test.ts#L13-L38) · [`client/research.tsx:706-723`](client/research.tsx#L706-L723)

<a id="nbk-03"></a>

### NBK-03 · Run a cell without sending chat

`RULE` `D` Use an explicit workspace notebook path in the manual Notebook pane. Open an existing file to select its code cell or provide a new notebook path and append a cell. Users and agents share the selected notebook kernel within the same session. Keep language/environment selection, cancellation, and execution status visible; do not display internal IDs as labels.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`client/Notebook.tsx:4-48`](client/Notebook.tsx#L4-L48) · [`client/research.css:1-18`](client/research.css#L1-L18) · [`client/research.tsx:593-612`](client/research.tsx#L593-L612)

<a id="nbk-04"></a>

### NBK-04 · Use host authentication and source checks

`NOW` `D` Register the owner-only host POST route. Honor older `requestRejection` or require the native `isTrustedRequest` guard. Preserve 401 for an authentication rejection. Fail closed with 403 for a missing guard, an untrusted source, cross-site metadata or Origin without fetch-site metadata. Trusted Desktop forwarding can omit both browser headers.

**Recorded basis**  The authenticated Desktop forwarder can remove browser metadata. Requiring browser headers unconditionally rejected valid local requests.

**Evidence**  [`src/notebook.ts:7-34`](src/notebook.ts#L7-L34) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46) · [`src/plugin.ts:70-73`](src/plugin.ts#L70-L73) · [`U18`](#record-u18)

<a id="nbk-05"></a>

### NBK-05 · Validate manual input before dispatch

`RULE` `D` Require an active agent, same strict JSON and source guard, a bounded workspace-relative notebook path, Python or R, nonblank code, optional existing cell index and expected source for editing, and optional environment. The authenticated read endpoint loads existing code cells without executing them. Dispatch only the native language tool.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`src/notebook.ts:4-5`](src/notebook.ts#L4-L5) · [`src/notebook.ts:35-43`](src/notebook.ts#L35-L43) · [`src/kernel-tools.ts:231-232`](src/kernel-tools.ts#L231-L232)

<a id="nbk-06"></a>

### NBK-06 · Reserve the agent's idle phase

`HOST` `D` Use `runMaintenance` on the same live agent, invoke one language tool through `tools.execute` with a generated call UUID and the manual label, and combine request and maintenance abort signals. A busy agent returns 409, tool failure 422 and success an acknowledgment. Let the host queue incoming turns.

**Recorded basis**  Manual work should use the agent's kernel and policy pipeline without submitting a new model turn or racing active work.

**Evidence**  [`src/notebook.ts:44-61`](src/notebook.ts#L44-L61) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70) · [`docs/parity.md:35`](docs/parity.md#L35)

<a id="nbk-07"></a>

### NBK-07 · Reconstruct the sidebar from stored records

`RULE` `D` Poll the visible index every 2.5 seconds while foregrounded and cancel stale requests. List the latest 100 historical executions with code, time, notebook, working directory, status, output, errors and exact result links; retain truncation notice. The actual .ipynb remains the editable workspace document.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:545-578`](client/research.tsx#L545-L578) · [`client/research.tsx:603-622`](client/research.tsx#L603-L622) · [`src/research.ts:170-179`](src/research.ts#L170-L179)

<a id="nbk-08"></a>

### NBK-08 · Record the sequence of Notebook acceptance

`RUN` `D` Web separately demonstrated Python 21 → 42, named R 7 → 42, a 409 on overlap, reset after R cancellation and a ZIP with real Python output. Seeded two-language ZIP checks were separate. Desktop first rejected the request, then passed its source guard, and later recorded the distinct post-plot marker. The paired autonomous handoff remains open.

**Recorded basis**  A guard passing does not prove a cell executed. Stored fixtures, manual operation and an autonomous model reading the same variable are distinct assertions.

**Evidence**  [`docs/parity.md:35`](docs/parity.md#L35) · [`docs/parity.md:40`](docs/parity.md#L40) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46) · [`U18`](#record-u18) · [`U19`](#record-u19)

<a id="nbk-09"></a>

### NBK-09 · Keep the predecessor’s cell conflict decision separate

`RULE` `D` Use guarded atomic notebook writes. Before changing a selected cell check its expected source; when writing outputs reload the notebook and require the same stable cell ID and source. Preserve other cells and metadata; refuse a conflicting edit rather than overwriting it. Independently keep the execution result in the log if write-back conflicts.

**Recorded basis**  User-approved real notebook before interactive execution; preserve distinct historical execution evidence.

**Evidence**  [`U38`](#record-u38) · [`client/Notebook.tsx:4-48`](client/Notebook.tsx#L4-L48) · [`src/notebook.ts:35-61`](src/notebook.ts#L35-L61) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70)

<a id="nbk-10"></a>

### NBK-10 · Extend the earlier kernel-only acceptance target

`OLD` `D` The early target required variables to survive successive language calls and plots to return to chat. It left shared manual state optional. The current target adds a person running a cell on the same session agent and handing work back. It retains the narrower Jupyter client integration.

**Recorded basis**  Unexplained variables were a concern. Recording who ran a cell and when makes the handoff inspectable. Restarts, a language or environment change and cancellation still affect which state is available.

**Successors**  [`NBK-06`](#nbk-06) · [`NBK-07`](#nbk-07) · [`NBK-08`](#nbk-08)

**Evidence**  [`U49`](#record-u49) · [`docs/parity.md:35`](docs/parity.md#L35) · [`src/notebook.ts:44-61`](src/notebook.ts#L44-L61) · [`tests/kernel-tools.test.ts:95-107`](tests/kernel-tools.test.ts#L95-L107) · [`tests/notebook.test.ts:47-70`](tests/notebook.test.ts#L47-L70) · [`KER-04`](#ker-04)

<a id="nbk-11"></a>

### NBK-11 · Relax the browser-header requirement only after host checks

`OLD` `D` A draft rejected every manual cell unless `Sec-Fetch-Site` was `same-origin`. Its browser fixtures exercised cross-site refusal, normal dispatch and the busy response. They did not cover authenticated Desktop forwarding with both browser headers removed. The replacement requires a native source check even when browser headers look friendly.

**Recorded basis**  Desktop inspection found a rejected legitimate request. Treating missing headers as blanket permission would also admit unverified sources. The host guard lets the two cases be tested separately.

**Successors**  [`NBK-04`](#nbk-04) · [`NBK-06`](#nbk-06)

**Evidence**  [`U55`](#record-u55) · [`U18`](#record-u18) · [`src/notebook.ts:7-34`](src/notebook.ts#L7-L34) · [`tests/notebook.test.ts:9-46`](tests/notebook.test.ts#L9-L46)

<a id="sec-art"></a>

## 17. Artifact storage, lineage and retention

[Contents](#coverage) · [中文版](decisions.zh.md#sec-art)

<a id="art-01"></a>

### ART-01 · Retire the versioned data directory

`OLD` `D` The earlier store lived under `dsh-science-v2`. Drop that root and the proposal to support two layouts. The current store neither reads nor automatically converts the older tree.

**Recorded basis**  The user requested one Science directory without backward compatibility. The earlier path remains relevant when diagnosing why a previous installation appears empty.

**Successors**  [`ART-23`](#art-23) · [`ART-06`](#art-06) · [`MIG-10`](#mig-10)

**Evidence**  [`src/research.ts:16-19`](src/research.ts#L16-L19) · [`src/research.ts:151-169`](src/research.ts#L151-L169) · [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`U14`](#record-u14)

<a id="art-02"></a>

### ART-02 · Separate a series from an immutable version

`NOW` `D` Generate UUIDs for versions, local explicit series, cells and claim batches using standard facilities. A series carries a number and optional exact parent. Resolve series by local metadata, imported origin or the individual version ID. Read imported version numbers when local numbering is absent. Internal kernel group tags and attachment digests have separate formats.

**Recorded basis**  Versions need stable exact citations and series need an independent grouping key. General identifiers do not need a vendor-specific validator.

**Evidence**  [`src/research.ts:16-44`](src/research.ts#L16-L44) · [`src/research.ts:170-213`](src/research.ts#L170-L213) · [`src/artifact-reference.ts:4-21`](src/artifact-reference.ts#L4-L21) · [`tests/research.test.ts:20-35`](tests/research.test.ts#L20-L35) · [`d4ca5bd`](#git-d4ca5bd) · [`U15`](#record-u15)

<a id="art-03"></a>

### ART-03 · Save only deliberate outputs

`NOW` `D` A displayed kernel PNG is saved automatically. Other workspace files become versions through `publish_artifact` with an optional title, source, inputs and parent. An ordinary file write, chat upload or shell execution alone does not supply an archived recorded-kernel result.

**Recorded basis**  Research workspaces contain scratch files and uploads. The library must distinguish saved results from incidental files.

**Evidence**  [`README.md:78-82`](README.md#L78-L82) · [`src/research-tools.ts:24-49`](src/research-tools.ts#L24-L49) · [`src/kernel-tools.ts:307-326`](src/kernel-tools.ts#L307-L326) · [`docs/parity.md:36`](docs/parity.md#L36) · [`tests/research.test.ts:10-24`](tests/research.test.ts#L10-L24)

<a id="art-04"></a>

### ART-04 · Read the intended file within host bounds

`NOW` `I` For file publication and portable import require a local session workspace matching the effective sandbox root. Reject absolute and escaping paths. Check lexical and real containment, open read-only with no-follow and nonblocking flags, verify a bounded regular file and compare path, byte count, size and modification time across capture.

**Inferred reason**  This guards against a wrong workspace, replacement symlink, blocking special file or change during capture. Files resolving inside the root have a different policy from Typst's final-link ban.

**Evidence**  [`src/research-tools.ts:9-22`](src/research-tools.ts#L9-L22) · [`src/research.ts:46-80`](src/research.ts#L46-L80) · [`tests/research.test.ts:59-72`](tests/research.test.ts#L59-L72)

<a id="art-05"></a>

### ART-05 · Bound fresh publication separately from preservation

`NOW` `I` For new local publications require nonempty bytes, a listed extension and at most 16 MiB. The list covers images, documents, tables, notebooks, structures, sequence and track files, trees and scripts. Optional source is capped at 1 MiB. Allow up to 16 declared inputs and deduplicate repeated path strings. Verified imports and restored copies bypass the fresh-publication allowlist.

**Inferred reason**  Historical binary files such as an imported NPY can be worth preserving even without a local preview. Declared input fingerprints cover only nominated files.

**Evidence**  [`src/research.ts:16-30`](src/research.ts#L16-L30) · [`src/research.ts:255-274`](src/research.ts#L255-L274) · [`src/research.ts:334-354`](src/research.ts#L334-L354) · [`tests/conversation-import.test.ts:247-268`](tests/conversation-import.test.ts#L247-L268)

<a id="art-06"></a>

### ART-06 · Publish immutable versions and named read-only links

`RULE` `D` Store version metadata, series membership, sources and immutable execution references in SQLite. Resolve replay history by execution ID without duplicating code or logs; retain manual/reconstructed code where no execution exists. Link assessments to exact versions and archive captured environment files. Publish metadata after staging verified bytes. For verified version targets found in assistant Markdown during new local imports, reuse SHA-256 archive objects through read-only hard links at `<Science Home>/artifact-versions/<version UUID>/<original filename>`. Create names only for referenced versions. Keep each linked object and its names read-only; do not expose a writable workspace link to the archived inode.

**Recorded basis**  The approved local display plan reuses archived bytes, original filenames and native Markdown without another byte store or renderer.

**Evidence**  [`src/research.ts:266-292`](src/research.ts#L266-L292) · [`src/research.ts:364-386`](src/research.ts#L364-L386) · [`src/claude-import.ts:174-193`](src/claude-import.ts#L174-L193) · [`src/research-blobs.ts:17-46`](src/research-blobs.ts#L17-L46)

<a id="art-07"></a>

### ART-07 · Verify archived bytes and retain exact-version access

`NOW` `D` Science retrieval resolves the exact version within its owning session and verifies its length and SHA-256. Metadata reads alone do not verify bytes. Native file previews read the named archived path under host filesystem permissions; they do not perform Science session or checksum validation. Preserve Science’s exact-version cards, provenance, annotations and verified downloads. Missing versions stay missing.

**Recorded basis**  Native file access and Science’s verified version retrieval provide different checks.

**Evidence**  [`src/research.ts:250-259`](src/research.ts#L250-L259) · [`src/research-blobs.ts:10-30`](src/research-blobs.ts#L10-L30) · [`tests/research.test.ts:27-59`](tests/research.test.ts#L27-L59) · [`tests/research.test.ts:287-328`](tests/research.test.ts#L287-L328)

<a id="art-08"></a>

### ART-08 · End basename-only lineage

`OLD` `I` The older default grouped workspace publications by basename and had a path-derived legacy fallback. Now automatically continue a workspace file only within the session, matching the hash of the canonical workspace and normalized relative path. Equal names in different folders or workspaces remain independent.

**Inferred reason**  A shared basename is weak evidence of continuity. The workspace path hash still cannot serve as a permanent project identifier.

**Successors**  [`ART-02`](#art-02) · [`ART-09`](#art-09)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:341-353`](src/research.ts#L341-L353) · [`src/artifact-reference.ts:4-9`](src/artifact-reference.ts#L4-L9) · [`tests/research.test.ts:300-319`](tests/research.test.ts#L300-L319)

<a id="art-09"></a>

### ART-09 · Serialize numbering and preserve the selected parent

`RULE` `D` For explicit file publication resolve an exact version first or the latest member of a named series. Reject unknown parents. Use one plus the largest existing number, including when branching from an older version. Serialize file publication, revision and restore per session in the store instance, releasing the queue after failure. Record explicit version numbers in `series_number`, including those from Claude imports. Preserve the original import provenance. Independent kernel artifacts may remain unnumbered. Explicit numbers must be positive and unique within a session and series. A parent must exist, belong to the same session and series, and differ from the version itself. Allocate new numbers within a database write transaction.

**Recorded basis**  The user approved explicit numbering and parent constraints. Two simultaneous writes must not claim the same next number. Choosing v1 after v2 creates v3 with v1 as parent.

**Evidence**  [`src/research.ts:139-144`](src/research.ts#L139-L144) · [`src/research.ts:309-355`](src/research.ts#L309-L355) · [`tests/research.test.ts:29-45`](tests/research.test.ts#L29-L45) · [`tests/research.test.ts:321-345`](tests/research.test.ts#L321-L345)

<a id="art-10"></a>

### ART-10 · Revise a kernel figure by exact parent

`NOW` `D` For a kernel revision require a same-session PNG, JPEG or WebP parent version and exactly one returned PNG. Create a distinct version and cell in that series. Without `version_of` each fresh kernel image starts independently even if the generated filename repeats. A missing image fails the revision.

**Recorded basis**  A point comment addresses one historical image. Several possible outputs would make the requested successor ambiguous.

**Evidence**  [`src/kernel-tools.ts:233-238`](src/kernel-tools.ts#L233-L238) · [`src/kernel-tools.ts:293-321`](src/kernel-tools.ts#L293-L321) · [`src/research.ts:316-323`](src/research.ts#L316-L323) · [`tests/kernel-tools.test.ts:267-279`](tests/kernel-tools.test.ts#L267-L279) · [`tests/kernel-tools.test.ts:292-313`](tests/kernel-tools.test.ts#L292-L313) · [`U12`](#record-u12)

<a id="art-11"></a>

### ART-11 · Freeze a bounded producing history

`NOW` `I` Take the latest 200 session cell records, filter prior rows to the producer's kernel group and append the producing cell. Store the log, code, environment evidence and optional runtime with that version. Mark possible truncation when the session window has older rows. Later cells cannot extend the saved history.

**Inferred reason**  The plot may rely on prior definitions, while later cells and unrelated kernel groups would contaminate its evidence.

**Evidence**  [`src/kernel-tools.ts:289-323`](src/kernel-tools.ts#L289-L323) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`tests/research.test.ts:74-106`](tests/research.test.ts#L74-L106)

<a id="art-12"></a>

### ART-12 · Restore as a new byte snapshot

`NOW` `D` Read and verify the selected historical version. Save its title, asset path and bytes under the next number with the exact restored parent. Do not copy a producing cell, code, original import claim, execution log or environment into the new result.

**Recorded basis**  Restoration is a copy. Attributing a new execution would create false provenance and overwriting history would break earlier citations.

**Evidence**  [`src/research.ts:324-333`](src/research.ts#L324-L333) · [`tests/research.test.ts:321-346`](tests/research.test.ts#L321-L346) · [`docs/science-baseline.md:9`](docs/science-baseline.md#L9) · [`docs/parity.md:38`](docs/parity.md#L38)

<a id="art-13"></a>

### ART-13 · Rename a series without renaming the archive

`NOW` `I` Store the trimmed display name under a hash of the series key and apply it across versions. Reject empty or dot-only names, control characters, slashes, backslashes and names longer than 160 characters. Continue to identify the original asset by its stored path, size, version and hash.

**Inferred reason**  Readers can organize their project and download under a new name while old messages and byte comparisons keep working.

**Evidence**  [`src/research.ts:214-248`](src/research.ts#L214-L248) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`docs/parity.md:37`](docs/parity.md#L37) · [`d4ca5bd`](#git-d4ca5bd)

<a id="art-14"></a>

### ART-14 · Use one visibility state per series

`NOW` `D` Store star, hidden or neither in a separate series-level record. Hiding replaces starring. Clearing the setting returns the series to neutral. Hidden versions remain retrievable by exact reference and can be explicitly selected for eligible exports.

**Recorded basis**  The observed reference made these states exclusive. Hiding is reversible and cannot serve as evidence of deletion.

**Evidence**  [`src/research.ts:214-248`](src/research.ts#L214-L248) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`docs/parity.md:37`](docs/parity.md#L37) · [`docs/parity.md:41`](docs/parity.md#L41)

<a id="art-15"></a>

### ART-15 · Inspect a version without replay

`NOW` `I` Require the owning session and exact version for `inspect_artifact`. Return metadata, up to 24 × 1,024 characters of source, compact history rows, computed integrity results and numeric batch summaries. Do not start a kernel or execute the code.

**Inferred reason**  Models need provenance without the cost or side effects of another execution. A bounded inspection response can omit details available through the archive.

**Evidence**  [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research.ts:194-214`](src/research.ts#L194-L214) · [`d4ca5bd`](#git-d4ca5bd)

<a id="art-16"></a>

### ART-16 · Move beyond references to mutable files

`OLD` `D` An early proposal reused workspace files and source metadata alone. The later store copies intentional outputs and tracks versions independently of current working paths. Ordinary work files remain mutable.

**Recorded basis**  A comment or a download of v1 must remain meaningful after the path has been changed, overwritten or removed.

**Successors**  [`ART-06`](#art-06) · [`ART-07`](#art-07)

**Evidence**  [`U36`](#record-u36) · [`docs/parity.md:36-38`](docs/parity.md#L36-L38) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`27beddc`](#git-27beddc)

<a id="art-17"></a>

### ART-17 · Test retention independently of listing

`RULE` `D` Require saved bytes and history to survive removal of disposable working files. For a synthetic project also remove the conversation header, cold restart and check how retained results are discovered. Use no production conversation for destructive checks.

**Recorded basis**  A version can remain on disk while its owner is no longer in the project index. Presence in storage and reachability in the UI are different guarantees.

**Evidence**  [`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`U20`](#record-u20)

<a id="art-18"></a>

### ART-18 · Expose the session-header dependency

`GAP` `I` The project enumerator and owner routes depend on session identity and a resolvable project or workspace. Tests after removing working files do not establish retained access after deleting a session header. No independent project-retention guarantee follows from the archive alone.

**Inferred reason**  Resolving saved data only through currently discoverable owners leaves a gap when an owner disappears from enumeration.

**Evidence**  [`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/plugin.ts:97-106`](src/plugin.ts#L97-L106) · [`src/plugin.ts:127-131`](src/plugin.ts#L127-L131) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`ART-17`](#art-17)

<a id="art-19"></a>

### ART-19 · Retire custom prefixes and legacy summary recovery

`OLD` `D` Previous archive layouts used `dshv_` for versions, `dsha_` for local series, `c_` for cells and `check_` for numeric batches. Earlier listing could reconstruct a missing summary from full metadata. The UUID migration removed those legacy read paths. Runtime groups and content-addressed attachments remain different kinds of keys.

**Recorded basis**  The explicit migration requirement favors a single current layout and interoperable identifiers. Existing installations cannot assume that an inaccessible old record will be read or converted on demand.

**Successors**  [`ART-02`](#art-02) · [`ART-23`](#art-23) · [`MIG-10`](#mig-10)

**Evidence**  [`27beddc`](#git-27beddc) · [`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:139-213`](src/research.ts#L139-L213) · [`src/artifact-reference.ts:1-21`](src/artifact-reference.ts#L1-L21) · [`U14`](#record-u14) · [`U15`](#record-u15)

<a id="art-20"></a>

### ART-20 · Retain ownership independently of a session header

`RULE` `D` The requested retention rule would associate a result with a stable project identity at capture. Removing a disposable source header should disable only Open source session. After restart the original project alone should still list the result, return its exact bytes and open provenance. Preserve normal DSH archive and removal semantics. This design is not demonstrated by the current path hash.

**Recorded basis**  A checkout may move and a workspace registry can omit removed sessions. A path match or a preserved directory of bytes cannot by itself prove historical project membership.

**Evidence**  [`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/research.ts:334-355`](src/research.ts#L334-L355) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`ART-17`](#art-17) · [`ART-18`](#art-18)

<a id="art-21"></a>

### ART-21 · Withdraw the one-time archive converter

`OLD` `D` A local proposal would ship `dsh-science-migrate-archive` for one stopped session at a time. It staged a copy, rejected symlinks and UUID collisions, rechecked every converted asset and kept the original directory as a backup. A failed switch attempted to restore it. Neither the package file list nor the command table in the audited tree includes this helper.

**Recorded basis**  Changing identifiers in place could damage an entire archive. The explicit decision to keep one-off scripts out of the repository and drop legacy reads limits supported migration to the current import paths. A reported fixture conversion supplies no upgrade guarantee.

**Successors**  [`PKG-07`](#pkg-07) · [`ART-23`](#art-23) · [`MIG-10`](#mig-10)

**Evidence**  [`U53`](#record-u53) · [`U14`](#record-u14) · [`U15`](#record-u15) · [`d4ca5bd`](#git-d4ca5bd) · [`package.json:27-39`](package.json#L27-L39) · [`package.json:93-96`](package.json#L93-L96) · [`src/research.ts:151-169`](src/research.ts#L151-L169)

<a id="art-22"></a>

### ART-22 · Preserve historical links without guessing future continuity

`OLD` `I` The unshipped converter recovered source UUIDs or reinserted hyphens in old local keys. It remapped structured parents, cell outputs, names, flags, claims and review evidence while preserving literal chat, code and output. Old text links could therefore stop opening. Only a single-path series with a known workspace got an automatic continuation key. Mixed paths kept their history but future publications separated unless given `version_of`.

**Inferred reason**  A mixed series could reflect an intentional choice or a basename collision. Rewriting quoted text would alter evidence. An explicit parent resolved ambiguity without guessing what the author meant. These rules describe the proposal only.

**Successors**  [`ART-02`](#art-02) · [`ART-09`](#art-09)

**Evidence**  [`U53`](#record-u53) · [`U14`](#record-u14) · [`src/research.ts:309-355`](src/research.ts#L309-L355) · [`tests/research.test.ts:300-319`](tests/research.test.ts#L300-L319) · [`ART-08`](#art-08)

<a id="art-23"></a>

### ART-23 · One authoritative Science metadata store

`RULE` `D` Use `$DSH_HOME/science`, defaulting to `~/.dsh/science`. `science.db` is the sole authoritative SQLite metadata store. Use `artifacts`, `artifact_versions`, `execution_log`, and `assessments`. Keep environment snapshots with their versions. Reference DSH-owned Workspace and Session identities rather than duplicating host entities. Preserve actual artifact files under `artifacts/` and execution environments under `environments/`. Migrate existing current-format data once, verify the preserved records and bytes, and remove the old storage implementation; do not ship a migration utility or backward-compatible reader. Store every `created_at` as `TEXT` in UTC using the fixed ISO 8601 format `YYYY-MM-DDTHH:mm:ss.sssZ`.

**Recorded basis**  The user approved replacing filesystem metadata with SQLite for efficient multi-level queries and a single storage model, with ISO 8601 text for timestamps.

<a id="sec-lib"></a>

## 18. Project library and preview interaction

[Contents](#coverage) · [中文版](decisions.zh.md#sec-lib)

<a id="lib-01"></a>

### LIB-01 · Retire the session list as the file library

`OLD` `D` The earlier Science pane listed individual versions under the current session with repeated titles. The first revision proposed one row per series, latest first, explicitly avoiding filename merges. That still scoped discovery to a single session. Retain series grouping inside a project library organized by origin.

**Recorded basis**  A researcher needs to find a result produced in another conversation. Identically named files can belong to different series.

**Successors**  [`LIB-03`](#lib-03)

**Evidence**  [`d4ca5bd`](#git-d4ca5bd) · [`client/research.tsx:694-739`](client/research.tsx#L694-L739) · [`client/ArtifactLibrary.tsx:88-130`](client/ArtifactLibrary.tsx#L88-L130) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-02"></a>

### LIB-02 · Use the reference Files screen for the browsing contract

`REF` `D` The standalone project displayed Your uploads separately, grouped saved artifacts by originating conversation, represented a two-version result once and offered thumbnail or list browsing. The captured reference included a result whose source conversation had been deleted.

**Recorded basis**  The reference made the project the discovery scope and the preview the place to inspect versions. It also exposed a retention requirement beyond ordinary session history.

**Evidence**  [`docs/parity.md:36-41`](docs/parity.md#L36-L41) · [`docs/parity.md:70-73`](docs/parity.md#L70-L73) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-03"></a>

### LIB-03 · Browse saved results by project and source

`NOW` `D` Open Artifacts from the native sidebar. Resolve the project from the current DSH session and group eligible results by their producing conversation, using one entry per series and opening the selected series in a separate preview. Keep Notebook execution history session-specific.

**Recorded basis**  Switching a conversation should not erase discovery of other saved work in the same project. Switching a project must not combine unrelated results.

**Evidence**  [`client/ArtifactLibrary.tsx:40-55`](client/ArtifactLibrary.tsx#L40-L55) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`src/project-artifacts.ts:15-45`](src/project-artifacts.ts#L15-L45) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`tests/project-artifacts.test.ts:14-34`](tests/project-artifacts.test.ts#L14-L34) · [`client/research.tsx:694-729`](client/research.tsx#L694-L729) · [`U41`](#record-u41)

<a id="lib-04"></a>

### LIB-04 · Keep owner and viewing context distinct

`NOW` `I` Open another session’s result in the viewing session’s sidebar. Carry the owner and selected version in tab navigation. Build preview, download and update requests against that owner. Project selection checks membership. The separate research route looks up an existing session and the requested version without an additional project-membership check.

**Inferred reason**  The viewer can be opened from a conversation that never executed the underlying code. Evidence lookup must still reach the producer.

**Evidence**  [`src/project-artifacts.ts:27-63`](src/project-artifacts.ts#L27-L63) · [`src/plugin.ts:94-132`](src/plugin.ts#L94-L132) · [`tests/project-artifacts.test.ts:22-55`](tests/project-artifacts.test.ts#L22-L55) · [`client/research.tsx:735-753`](client/research.tsx#L735-L753)

<a id="lib-05"></a>

### LIB-05 · Reuse DSH for browsing controls

`NOW` `D` Use the host’s right sidebar, file icons, search control and menus. Keep file discovery and file actions in the library, detailed evidence in the preview and Notebook controls in their own surface. Make version identity readable without exposing a raw storage key as the normal file label.

**Recorded basis**  A file browser should help the reader recognize and locate a result. A permanent row of debugging or Reviewer controls distracted from that task.

**Evidence**  [`client/ArtifactLibrary.tsx:1-37`](client/ArtifactLibrary.tsx#L1-L37) · [`client/ArtifactLibrary.tsx:91-129`](client/ArtifactLibrary.tsx#L91-L129) · [`client/research.css:123-241`](client/research.css#L123-L241) · [`client/research.tsx:627-666`](client/research.tsx#L627-L666) · [`U20`](#record-u20) · [`U41`](#record-u41)

<a id="lib-06"></a>

### LIB-06 · Switch and compare inside one preview

`NOW` `D` Keep Previous and Next inside one series. Put the version next to the filename and provide direct download and comparison. Opening provenance replaces the preview area. Closing it returns to the selected result. Desktop showed a side-by-side pair of images.

**Recorded basis**  Two identical titles in a list do not communicate whether the user is seeing revisions or separate files. In-place comparison makes visual changes inspectable.

**Evidence**  [`client/research.tsx:294-303`](client/research.tsx#L294-L303) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:451-472`](client/research.tsx#L451-L472) · [`client/research.css:123-148`](client/research.css#L123-L148) · [`docs/parity.md:38`](docs/parity.md#L38) · [`U19`](#record-u19) · [`U41`](#record-u41)

<a id="lib-07"></a>

### LIB-07 · Keep missing library categories visible in the record

`GAP` `D` A separate Your uploads section and continued discovery after source-session deletion were outside the verified Desktop result. Keep upload identity, durable retention, copy-link and jump-to-context verification separate from project listing and comparison.

**Recorded basis**  Treating every attachment as a published result would erase the distinction between input and output. Keeping bytes and recovering their context require different evidence.

**Evidence**  [`docs/parity.md:36-37`](docs/parity.md#L36-L37) · [`docs/parity.md:68-73`](docs/parity.md#L68-L73) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`U20`](#record-u20) · [`U41`](#record-u41) · [`ART-18`](#art-18)

<a id="lib-08"></a>

### LIB-08 · Resolve the catalog from the registered workspace

`NOW` `D` Require the anchor session to be live or persisted. Use the first workspace containing it and deduplicate its session list. An unassigned anchor lists only its own data. Read archives in batches of 8 and count unavailable sessions. Keep nonempty successful groups in registry order.

**Recorded basis**  The host registry determines membership. Opening every archive at once would exhaust resources in a large project. One damaged archive should not hide the others.

**Evidence**  [`src/project-artifacts.ts:27-51`](src/project-artifacts.ts#L27-L51) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`tests/project-artifacts.test.ts:22-34`](tests/project-artifacts.test.ts#L22-L34)

<a id="lib-09"></a>

### LIB-09 · Order cards by series, star and save time

`NOW` `I` Count versions by series within each owner. Use the latest representative, displayed name or basename, falling back to its title. Sort starred entries first and then by descending saved time. Show version and count only for multiple versions. Keep separate series even with equal timestamps and filenames.

**Inferred reason**  A card identifies one result. Name and time describe it but cannot establish its identity. The card count describes stored versions, which can differ from the displayed version number.

**Evidence**  [`src/project-artifacts.ts:4-25`](src/project-artifacts.ts#L4-L25) · [`src/artifact-reference.ts:1-35`](src/artifact-reference.ts#L1-L35) · [`tests/project-artifacts.test.ts:9-20`](tests/project-artifacts.test.ts#L9-L20) · [`client/ArtifactLibrary.tsx:17-28`](client/ArtifactLibrary.tsx#L17-L28)

<a id="lib-10"></a>

### LIB-10 · Search within the chosen visibility and layout

`NOW` `I` Start in Grid and offer List. Match a trimmed, case-insensitive substring in the displayed name. Switch between hidden and visible sets, omit empty groups and count matching cards. Groups start expanded. Grid loads PNG, JPEG and WebP thumbnails lazily. Other formats, failed thumbnails and List use the host file icon.

**Inferred reason**  Search can narrow the list without changing which versions exist. The icon keeps the entry usable when an image cannot be rendered. A table icon is not a table preview.

**Evidence**  [`client/ArtifactLibrary.tsx:10-37`](client/ArtifactLibrary.tsx#L10-L37) · [`client/ArtifactLibrary.tsx:88-130`](client/ArtifactLibrary.tsx#L88-L130) · [`client/research.css:150-241`](client/research.css#L150-L241)

<a id="lib-11"></a>

### LIB-11 · Refresh a mounted library without overlapping fetches

`NOW` `I` Keep Notebook and Artifacts mounted per session. For a visible library fetch the same-origin catalog initially and every 5 seconds, skipping hidden documents and in-flight requests. Abort on cleanup. Distinguish loading, retryable failure, partial results, no saved files, no hidden files and an empty search. Keep previous results on a failed refresh.

**Inferred reason**  A fetch for an old session can finish after navigation. Partial, stale and genuinely empty catalogs call for different responses.

**Evidence**  [`client/ArtifactLibrary.tsx:45-90`](client/ArtifactLibrary.tsx#L45-L90) · [`client/ArtifactLibrary.tsx:112-130`](client/ArtifactLibrary.tsx#L112-L130) · [`client/research.tsx:719-742`](client/research.tsx#L719-L742)

<a id="lib-12"></a>

### LIB-12 · Keep file and library actions at separate levels

`NOW` `I` A card opens its preview. Its menu can open preview, provenance, the source session or a download. The library menu switches visibility, exports the workspace or session, refreshes and opens Reviewer settings. The preview’s back action opens Artifacts in the viewing session and requests closure of the preview. A failed source jump reports an error.

**Inferred reason**  The list is for finding results across conversations. File actions belong to the chosen owner. A source jump can change conversation, while an ordinary preview should preserve the reader’s place.

**Evidence**  [`client/ArtifactLibrary.tsx:29-37`](client/ArtifactLibrary.tsx#L29-L37) · [`client/ArtifactLibrary.tsx:91-111`](client/ArtifactLibrary.tsx#L91-L111) · [`client/research.tsx:627-665`](client/research.tsx#L627-L665) · [`client/research.tsx:735-746`](client/research.tsx#L735-L746) · [`U41`](#record-u41)

<a id="lib-13"></a>

### LIB-13 · Choose a comparison within the series

`NOW` `I` Order by version number, then save time and ID. Disable arrows at the ends. Start comparison with the previous result or another distinct result if there is no previous one. Let the reader choose any other member. A different selected version remounts comparison controls. The file match label compares saved SHA-256 values.

**Inferred reason**  Save times can tie. A previous result is a useful default but may differ from the recorded parent on a branch. The hash tests byte equality only.

**Evidence**  [`client/research.tsx:294-303`](client/research.tsx#L294-L303) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:451-472`](client/research.tsx#L451-L472) · [`client/research.tsx:584-589`](client/research.tsx#L584-L589) · [`src/artifact-reference.ts:4-21`](src/artifact-reference.ts#L4-L21)

<a id="lib-14"></a>

### LIB-14 · Limit visual comparison to renderable originals

`NOW` `I` For compatible raster versions show Current beside Reference. Only Current carries the selected artifact’s annotation metadata. For allowed text formats load Archived content when expanded and show it as code with a download suggestion on failure. Comparing two files does not supply a general text diff, two PDF renderers or an editable grid.

**Inferred reason**  A side-by-side image is meaningful only when both sides can render. Assigning the selected version’s point to the reference image would give the comment the wrong target.

**Evidence**  [`client/research.tsx:204-225`](client/research.tsx#L204-L225) · [`client/research.tsx:328-330`](client/research.tsx#L328-L330) · [`client/research.tsx:449-472`](client/research.tsx#L449-L472) · [`src/research.ts:708-723`](src/research.ts#L708-L723) · [`client/image.tsx:243-256`](client/image.tsx#L243-L256)

<a id="lib-15"></a>

### LIB-15 · Apply mutations explicitly and refresh from storage

`NOW` `I` The preview menu offers Rename, Restore as new version, Star or Unstar, and Hide or Unhide. The rename form focuses the name, caps it at 160 characters and blocks blank or repeated submission. Keep the form open on failure. Disable competing flag or restore actions while saving. Open the new record after a successful restore.

**Inferred reason**  A renamed title and a restored version have different effects on identity. Refetching the result keeps a failed operation from appearing successful.

**Evidence**  [`client/research.tsx:34-41`](client/research.tsx#L34-L41) · [`client/research.tsx:254-293`](client/research.tsx#L254-L293) · [`client/research.tsx:419-448`](client/research.tsx#L419-L448) · [`src/plugin.ts:132-155`](src/plugin.ts#L132-L155) · [`ART-12`](#art-12) · [`ART-13`](#art-13) · [`ART-14`](#art-14)

<a id="lib-16"></a>

### LIB-16 · Distinguish native file previews from exact version actions

`NOW` `D` For new local imports, assistant body images and file links naming a verified version use ordinary Markdown pointing to an absolute named read-only archive link. DSH can preserve the absolute path in a quoted link. Moving DSH Home or changing machines can break it. DSH handles file preview, lightbox, selection and original-name download. Science cards retain the exact version, source and annotation actions. Copied version references retain machine-readable identity. Open workspace file remains a separate native action for the current mutable file, which may have changed or disappeared.

**Recorded basis**  Ordinary file viewing and exact-version actions have distinct uses; both retain their existing native entry points.

**Evidence**  [`src/claude-import.ts:174-193`](src/claude-import.ts#L174-L193) · [`src/research-blobs.ts:17-30`](src/research-blobs.ts#L17-L30) · [`src/artifact-reference.ts:57-82`](src/artifact-reference.ts#L57-L82) · [`client/research.tsx:493-507`](client/research.tsx#L493-L507) · [`tests/research-navigation.test.ts:32-49`](tests/research-navigation.test.ts#L32-L49)

<a id="lib-17"></a>

### LIB-17 · Keep remaining identifier fallbacks visible in the audit

`GAP` `I` Prefer the host session title. When one is missing the current group says Current session, another group can show the last 8 characters of its key and the workspace download label can show the full owner value. Imported transcript summaries also show the first 8 characters. These paths still fall short of the ordinary-UI naming requirement.

**Inferred reason**  Chat token replacement does not cover group titles, missing-title fallbacks and selection dialogs. A passing thumbnail assertion cannot establish that all navigation labels are clean.

**Evidence**  [`client/ArtifactLibrary.tsx:122-145`](client/ArtifactLibrary.tsx#L122-L145) · [`client/research.tsx:614-619`](client/research.tsx#L614-L619) · [`client/Import.tsx:75-88`](client/Import.tsx#L75-L88) · [`client/research.tsx:672-692`](client/research.tsx#L672-L692) · [`REF-09`](#ref-09) · [`MIG-15`](#mig-15)

<a id="sec-exp"></a>

## 19. Original downloads, exports and replay

[Contents](#coverage) · [中文版](decisions.zh.md#sec-exp)

<a id="exp-01"></a>

### EXP-01 · Replace the generic binary response for known files

`OLD` `D` The committed file route used the generic binary default while image preview chose its MIME type. On Desktop two selected PNGs contained correct bytes but saved as `.bin`. Send the actual recognized media type on the original download path as well.

**Recorded basis**  Correct bytes alone did not give users a file that the expected application would open by default.

**Successors**  [`EXP-02`](#exp-02)

**Evidence**  [`d4ca5bd`](#git-d4ca5bd) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:164-179`](tests/research.test.ts#L164-L179) · [`U18`](#record-u18) · [`U41`](#record-u41)

<a id="exp-02"></a>

### EXP-02 · Send the archived original with its own media type

`NOW` `D` Verify the selected version’s original bytes. Derive MIME from the archived asset path independently of the editable display name. Recognized downloads include PNG, JPEG, WebP, PDF, CSV, TSV, JSON, Notebook, Markdown, plain text, Python, R, Julia, TeX and selected structure formats. Unmapped extensions retain a binary fallback. Keep download separate from inline preview.

**Recorded basis**  Changing a label or converting an image for display must not change the original payload. Publication support and safe inline rendering are separate lists.

**Evidence**  [`src/research.ts:16-30`](src/research.ts#L16-L30) · [`src/research.ts:249-254`](src/research.ts#L249-L254) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:164-179`](tests/research.test.ts#L164-L179) · [`U18`](#record-u18) · [`ART-07`](#art-07)

<a id="exp-03"></a>

### EXP-03 · Send compatible filenames and private headers

`NOW` `I` Build the ASCII fallback from at most 120 basename characters, mapping unsupported characters to underscores. For a renamed file add an encoded UTF-8 name. Send attachment disposition, `nosniff` and private no-store headers. Keep the display name out of source path resolution and the archived metadata file.

**Inferred reason**  A download should work with Unicode names while clients with limited disposition support still have a usable filename. An archive response can carry untrusted user data.

**Evidence**  [`src/research.ts:146-149`](src/research.ts#L146-L149) · [`src/research.ts:671-677`](src/research.ts#L671-L677) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:251-275`](tests/research.test.ts#L251-L275)

<a id="exp-04"></a>

### EXP-04 · Restrict inline image and text previews

`NOW` `I` Use the image route only for supported raster types. Restrict the plain-text route to the selected table, source and text extensions, strict UTF-8 and at most 256 KiB. Return 415 for unsupported preview types. Do not execute an archived HTML document in the plugin’s origin.

**Inferred reason**  Saved evidence may include arbitrary markup. A preview limit must not silently truncate a download or expand the inline content policy.

**Evidence**  [`src/research.ts:708-723`](src/research.ts#L708-L723) · [`client/research.tsx:204-225`](client/research.tsx#L204-L225) · [`client/research.tsx:449-450`](client/research.tsx#L449-L450) · [`tests/research.test.ts:160-170`](tests/research.test.ts#L160-L170) · [`tests/claim-review.test.ts:37-40`](tests/claim-review.test.ts#L37-L40)

<a id="exp-05"></a>

### EXP-05 · Distinguish a runnable script from the source cell

`NOW` `D` For recorded Python or R, export available preceding successful code from the same run through the producer. Exclude later cells. Preserve a separately supplied or reconstructed source as such and expose the selected metadata independently. Never treat a downloaded script as proof that all external inputs were captured.

**Recorded basis**  An individual plot call can depend on earlier state. Including subsequent experiments changes what an exported script would reproduce.

**Evidence**  [`src/artifact-reference.ts:10-12`](src/artifact-reference.ts#L10-L12) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`src/research.ts:736-743`](src/research.ts#L736-L743) · [`client/research.tsx:332-345`](client/research.tsx#L332-L345) · [`tests/kernel-tools.test.ts:294-311`](tests/kernel-tools.test.ts#L294-L311) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19)

<a id="exp-06"></a>

### EXP-06 · Clear outputs in a replay notebook

`NOW` `I` Emit nbformat 4.5 with a Python or R kernel specification, code cell IDs, source, recorded working directory, state and environment metadata. On the artifact replay path use only the version’s saved history, skip running cells, clear execution counts and omit old outputs. A standalone group export needs an explicit valid kernel group.

**Inferred reason**  Opening an exported replay should not make historical output appear to be the result of a fresh local execution.

**Evidence**  [`src/research.ts:109-123`](src/research.ts#L109-L123) · [`src/research.ts:652-658`](src/research.ts#L652-L658) · [`src/research.ts:696-700`](src/research.ts#L696-L700) · [`src/research.ts:724-728`](src/research.ts#L724-L728) · [`tests/research.test.ts:147-181`](tests/research.test.ts#L147-L181) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-07"></a>

### EXP-07 · Preserve text in the session Notebook archive

`NOW` `I` For the session ZIP, separate non-running cells by kernel group and language, preserve recorded output and error text and assign sequential counts for export. Exclude plots. Reject empty history and over-limit sessions at the 2,000-cell boundary. Return no fabricated cells.

**Inferred reason**  A history download answers what happened. A replay file answers what code to inspect and run. Mixing kernel generations would imply shared state that never existed.

**Evidence**  [`src/research.ts:109-123`](src/research.ts#L109-L123) · [`src/research.ts:660-668`](src/research.ts#L660-L668) · [`src/research.ts:695`](src/research.ts#L695) · [`client/research.tsx:603-610`](client/research.tsx#L603-L610) · [`tests/research.test.ts:185-205`](tests/research.test.ts#L185-L205) · [`docs/parity.md:35`](docs/parity.md#L35) · [`NBK-08`](#nbk-08)

<a id="exp-08"></a>

### EXP-08 · Build a replay bundle around one immutable artifact

`NOW` `D` Include the archived output, version manifest, available replay Notebook or source, captured environment files rechecked by size and SHA-256, and a cautionary README. Use gzip-compressed tar. Declared input fingerprints do not include the input bytes by default. Require independent inspection before executing code.

**Recorded basis**  The bundle can preserve a recipe without collecting a project’s data or establishing a successful clean replay.

**Evidence**  [`src/research.ts:628-651`](src/research.ts#L628-L651) · [`src/research.ts:707`](src/research.ts#L707) · [`src/capsule.ts:3-25`](src/capsule.ts#L3-L25) · [`docs/science-baseline.md:44`](docs/science-baseline.md#L44) · [`README.md:97-100`](README.md#L97-L100) · [`U19`](#record-u19)

<a id="exp-09"></a>

### EXP-09 · Limit replay claims to the observed fixture

`RUN` `D` The Desktop exercise checked script, Notebook and metadata for both synthetic versions. Supplying the separate synthetic CSV allowed both PNGs to be reproduced byte for byte. The later marker was absent. No general reproducibility badge or automatic rerun gate follows.

**Recorded basis**  The CSV had to be supplied separately. External files, installed software, random state and remote data can differ in another environment.

**Evidence**  [`docs/parity.md:40`](docs/parity.md#L40) · [`docs/parity.md:60`](docs/parity.md#L60) · [`U19`](#record-u19) · [`U42`](#record-u42) · [`U44`](#record-u44)

<a id="exp-10"></a>

### EXP-10 · Keep bulk downloads latest-only

`NOW` `I` Accept 1–50 entries and at most 64 MiB in total. The session path deduplicates first. The workspace route bounds the request before deduplication. Rebuild each owner’s latest versions, reject any stale choice and keep hidden files opt-in. Use individual download for old versions. The flat ZIP contains selected originals and an optional rename map.

**Inferred reason**  Exporting an unexpected successor would change the user’s selection. A flat set of files cannot stand for all versions or a complete provenance bundle.

**Evidence**  [`src/research.ts:591-625`](src/research.ts#L591-L625) · [`src/project-artifacts.ts:53-63`](src/project-artifacts.ts#L53-L63) · [`tests/project-artifacts.test.ts:50-92`](tests/project-artifacts.test.ts#L50-L92) · [`tests/research.test.ts:40-50`](tests/research.test.ts#L40-L50) · [`tests/research.test.ts:276-298`](tests/research.test.ts#L276-L298) · [`docs/parity.md:41`](docs/parity.md#L41) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-11"></a>

### EXP-11 · Avoid ambiguous archive extraction names

`NOW` `I` Sanitize basenames, suppress leading dots and neutralize special build or package filenames. Reserve `renamed_files.txt` and suffix collisions case-insensitively, keeping the extension. Include a rename map only when needed. Keep the asset bytes unchanged.

**Inferred reason**  A flat download can combine names from different directories or sessions. Extraction should neither overwrite another file nor silently create a project entry point.

**Evidence**  [`src/research.ts:146-149`](src/research.ts#L146-L149) · [`src/research.ts:595-625`](src/research.ts#L595-L625) · [`tests/project-artifacts.test.ts:58-92`](tests/project-artifacts.test.ts#L58-L92) · [`tests/research.test.ts:46-49`](tests/research.test.ts#L46-L49) · [`d4ca5bd`](#git-d4ca5bd)

<a id="exp-12"></a>

### EXP-12 · Make the media-type map explicit

`NOW` `I` The image map has `image/png`, `image/jpeg` for both jpg and jpeg, and `image/webp`. The file route adds `application/pdf`, `text/csv`, `text/tab-separated-values`, `application/json`, `application/x-ipynb+json`, `text/markdown` and `text/plain`. Python, R, Julia and TeX use `text/x-python`, `text/x-r`, `text/x-julia` and `application/x-tex`. PDB, CIF, MOL, MOL2 and SDF have specific chemical media types. Unmapped formats including SVG, HTML and Typst download as `application/octet-stream`.

**Inferred reason**  DSH may derive a suffix from the media type even with a suggested name. Tests cover representative raster, document, table and fallback types. They do not certify every viewer or every extension.

**Evidence**  [`src/research.ts:20-30`](src/research.ts#L20-L30) · [`src/research.ts:671-677`](src/research.ts#L671-L677) · [`src/research.ts:717-723`](src/research.ts#L717-L723) · [`tests/project-artifacts.test.ts:36-48`](tests/project-artifacts.test.ts#L36-L48) · [`tests/research.test.ts:160-179`](tests/research.test.ts#L160-L179) · [`U18`](#record-u18)

<a id="exp-13"></a>

### EXP-13 · Use the host save action when available

`NOW` `I` Pass a suggested name and abortable, same-origin blob reader to the host’s download action. Distinguish Downloaded, Download started, cancellation with no success notice and failure. Block a duplicate preview download in flight. Without the service, use browser download links. The session-selection dialog uses its own ZIP link.

**Inferred reason**  A native save request may be queued, completed or cancelled. Dispatching the request alone cannot verify bytes written. The fallback supports a host that does not supply the service.

**Evidence**  [`client/research.tsx:232-243`](client/research.tsx#L232-L243) · [`client/research.tsx:305-327`](client/research.tsx#L305-L327) · [`client/research.tsx:414-430`](client/research.tsx#L414-L430) · [`client/research.tsx:638-658`](client/research.tsx#L638-L658) · [`client/research.tsx:734-754`](client/research.tsx#L734-L754)

<a id="exp-14"></a>

### EXP-14 · Keep export selection independent of the search filter

`NOW` `I` Enable the workspace export menu when the catalog has a workspace title and entries. Offer all its catalog entries with owner labels. Preselect every nonhidden card if there are at most 50, otherwise start with none. Validate the owner and UUID pair at the server against registry membership. Without a registered workspace the server admits only the anchor session. For session export fetch only that session and offer its latest versions separately. A narrowed search or a hidden-only view does not define the ZIP.

**Inferred reason**  The same file may appear in multiple conversations. A checked list makes owner, visibility and limits reviewable before download. The two scopes have different server checks and filenames.

**Evidence**  [`client/ArtifactLibrary.tsx:53-66`](client/ArtifactLibrary.tsx#L53-L66) · [`client/ArtifactLibrary.tsx:103-108`](client/ArtifactLibrary.tsx#L103-L108) · [`client/ArtifactLibrary.tsx:131-147`](client/ArtifactLibrary.tsx#L131-L147) · [`client/research.tsx:498-518`](client/research.tsx#L498-L518) · [`client/research.tsx:635-665`](client/research.tsx#L635-L665) · [`src/plugin.ts:106-118`](src/plugin.ts#L106-L118) · [`src/project-artifacts.ts:48-63`](src/project-artifacts.ts#L48-L63) · [`LIB-08`](#lib-08) · [`tests/project-artifacts.test.ts:50-56`](tests/project-artifacts.test.ts#L50-L56)

<a id="exp-15"></a>

### EXP-15 · Separate the summary, metadata, source and live detail

`NOW` `I` Omit code, history, imported messages and runtime inventory from the lightweight summary. Export the selected record as JSON without the separate live integrity, claim or Reviewer lookups. Prefer the source basename for script download, otherwise use `plot.py`, `plot.R` or `source.txt`. Reject absent script content or an absent notebook language with 404.

**Inferred reason**  Cards and chat thumbnails need only identity and display metadata. A metadata download is a record of the selected result. It does not contain every owner event or the independently updated review history.

**Evidence**  [`src/artifact-reference.ts:10-12`](src/artifact-reference.ts#L10-L12) · [`src/research.ts:125-137`](src/research.ts#L125-L137) · [`src/research.ts:729-748`](src/research.ts#L729-L748) · [`client/research.tsx:332-343`](client/research.tsx#L332-L343) · [`client/research.tsx:425-431`](client/research.tsx#L425-L431) · [`tests/research.test.ts:165-181`](tests/research.test.ts#L165-L181)

<a id="sec-prv"></a>

## 20. Five views of one version

[Contents](#coverage) · [中文版](decisions.zh.md#sec-prv)

<a id="prv-01"></a>

### PRV-01 · End the single research-pane assumption

`OLD` `D` The committed pane already listed five view names. For ordinary native history it could offer an artifact token in Messages and generic review and environment summaries. The working version adds an artifact-specific preview and links each view to saved evidence for the selected version.

**Recorded basis**  The earlier surface could list all the right tabs without showing the operation that produced the figure or its original message context.

**Successors**  [`PRV-02`](#prv-02)

**Evidence**  [`client/research.tsx:227-230`](client/research.tsx#L227-L230) · [`client/research.tsx:331-395`](client/research.tsx#L331-L395) · [`docs/parity.md:40`](docs/parity.md#L40) · [`d4ca5bd`](#git-d4ca5bd) · [`U56`](#record-u56) · [`U19`](#record-u19) · [`U43`](#record-u43)

<a id="prv-02"></a>

### PRV-02 · Use one version as the five-view boundary

`NOW` `D` Resolve the selected artifact through its owning session. Code, Execution Log, Messages, Environment and Review must follow that selection, including an older version after restart. Preserve explicit absence when a record is missing. The live Notebook and project index have wider scopes.

**Recorded basis**  A matching file name, session, series or nearby timestamp cannot establish that a log or review belongs to this figure.

**Evidence**  [`client/research.tsx:531-591`](client/research.tsx#L531-L591) · [`client/research.tsx:735-749`](client/research.tsx#L735-L749) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`src/research.ts:729-749`](src/research.ts#L729-L749) · [`docs/parity.md:40`](docs/parity.md#L40) · [`tests/research.test.ts:74-145`](tests/research.test.ts#L74-L145) · [`U19`](#record-u19)

<a id="prv-03"></a>

### PRV-03 · Code · Label how source was obtained

`NOW` `D` Distinguish an executed cell, a source file explicitly supplied at publication, code reconstructed from an import and missing code. Keep the actual recorded source inspectable and use its available exports. A supplied script proves only that it was archived with the file.

**Recorded basis**  The reference can reconstruct code from history. Reconstruction, capture and witnessed execution support different conclusions about reproducibility.

**Evidence**  [`README.md:84-85`](README.md#L84-L85) · [`client/research.tsx:46-54`](client/research.tsx#L46-L54) · [`client/research.tsx:332-345`](client/research.tsx#L332-L345) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`src/research.ts:736-741`](src/research.ts#L736-L741) · [`tests/kernel-tools.test.ts:294-311`](tests/kernel-tools.test.ts#L294-L311) · [`U43`](#record-u43)

<a id="prv-04"></a>

### PRV-04 · Execution Log · End at the producing cell

`NOW` `D` Use the captured run history through the producing cell with its code, state, textual output and available errors. Preserve incomplete-history warnings. Exclude later runs, unrelated kernel generations and unrecorded shell output. A live session log must not silently replace the version snapshot.

**Recorded basis**  A stateful plot can depend on earlier cells. Displaying later work would change the apparent cause of an already saved figure.

**Evidence**  [`README.md:86-87`](README.md#L86-L87) · [`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:346-354`](client/research.tsx#L346-L354) · [`src/research.ts:269-290`](src/research.ts#L269-L290) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`ART-11`](#art-11) · [`U42`](#record-u42)

<a id="prv-05"></a>

### PRV-05 · Messages · Show the exchange behind the result

`NOW` `D` Show the relevant request and response with inspectable edits and execution output where available. Preserve the actual change and matching figure without generating a new answer. Retain native clickable image thumbnails in chat. Use linked imported messages for imported versions and keep missing context explicit.

**Recorded basis**  Readers need to see which change was requested and what actually ran. A raw UUID or an extra open button did not convey that relationship.

**Evidence**  [`README.md:88-90`](README.md#L88-L90) · [`client/research.tsx:109-175`](client/research.tsx#L109-L175) · [`client/research.tsx:355-360`](client/research.tsx#L355-L360) · [`src/reviewer.ts:52-102`](src/reviewer.ts#L52-L102) · [`src/research.ts:729-735`](src/research.ts#L729-L735) · [`tests/research.test.ts:74-134`](tests/research.test.ts#L74-L134) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U12`](#record-u12) · [`U19`](#record-u19) · [`REF-07`](#ref-07)

<a id="prv-06"></a>

### PRV-06 · Environment · Keep four kinds of evidence distinct

`NOW` `D` Group the interpreter and installed distribution snapshot, declared environment files and their captured bytes, artifact/source fingerprints and declared inputs under the selected result. Keep an unavailable inventory visible. Installation operations would require a separate chronological source.

**Recorded basis**  A distribution snapshot describes the environment seen at capture. A lock describes intent. Neither identifies every read or every install event.

**Evidence**  [`README.md:91-93`](README.md#L91-L93) · [`client/research.tsx:81-86`](client/research.tsx#L81-L86) · [`client/research.tsx:361-379`](client/research.tsx#L361-L379) · [`src/kernel-tools.ts:289-323`](src/kernel-tools.ts#L289-L323) · [`tools/jupyter-bridge.py:45-79`](tools/jupyter-bridge.py#L45-L79) · [`tests/kernel-tools.test.ts:281-311`](tests/kernel-tools.test.ts#L281-L311) · [`ENV-07`](#env-07) · [`ENV-08`](#env-08) · [`ENV-11`](#env-11) · [`U43`](#record-u43)

<a id="prv-07"></a>

### PRV-07 · Review · Scope independent findings to the selected version

`NOW` `D` Associate review evidence with the exact selection and retain the short empty state otherwise. Keep independent results distinguishable from numeric report batches. Historical screenshots with local check totals describe the older surface.

**Recorded basis**  A technically valid finding about v1 can mislead a reader viewing v2. Local integrity totals also cannot stand in for a child’s assessment.

**Evidence**  [`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`src/research.ts:522-536`](src/research.ts#L522-L536) · [`src/research.ts:744-748`](src/research.ts#L744-L748) · [`tests/research.test.ts:129-145`](tests/research.test.ts#L129-L145) · [`tests/reviewer.test.ts:8-72`](tests/reviewer.test.ts#L8-L72) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U29`](#record-u29) · [`REV-12`](#rev-12) · [`REV-14`](#rev-14)

<a id="prv-08"></a>

### PRV-08 · Name the actual five-page reference

`RUN` `D` The standalone reference opened a synthetic two-circle example in full and split views. It showed a reconstructed Code view with a raw source link and a Notebook reference, package inventory and Operations, plus `No checks run yet.` in Review. DSH used a scatterplot. Another build’s walkthrough must not be substituted for this observation.

**Recorded basis**  The operator directly inspected both interfaces, but the images, runtimes and run histories differed. The paired screenshots compare page behavior only.

**Evidence**  [`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19) · [`U42`](#record-u42) · [`U43`](#record-u43)

<a id="prv-09"></a>

### PRV-09 · Exercise a real annotation and redraw

`RUN` `D` Use x = 0 through 5 and y = 1, 3, 5, 7, 9, 25. The Desktop operator marked the label at 54%, 95.4%, sent the change, edited plotting code and redrew in recorded Python. The label changed from 9 pt to 15 pt bold. The six inputs, slope 4.000 and intercept −1.667 stayed fixed. Both versions belonged to one series.

**Recorded basis**  The fixture separates a visual revision from a change to the data or fit. The local relay validated the real edit and kernel path. Autonomous model behavior was outside that run.

**Evidence**  [`U19`](#record-u19) · [`U42`](#record-u42) · [`docs/parity.md:40`](docs/parity.md#L40) · [`ART-10`](#art-10) · [`TST-15`](#tst-15)

<a id="prv-10"></a>

### PRV-10 · Use a later marker as a negative control

`RUN` `D` After v2, a separate Notebook execution emitted `LATER_ONLY_6_POINTS_314`. After a cold restart, the operator reopened v2, v1 and v2 and inspected the five views. The later marker stayed outside the historical evidence and exports. This test predates the final Review layout change.

**Recorded basis**  A positive screenshot alone cannot reveal an implementation that always shows the latest run. The extra marker makes such drift visible.

**Evidence**  [`U19`](#record-u19) · [`U42`](#record-u42) · [`docs/parity.md:40`](docs/parity.md#L40) · [`TST-15`](#tst-15)

<a id="prv-11"></a>

### PRV-11 · Preserve the terminal v3 evidence gap

`GAP` `D` An earlier terminal-produced v3 had no captured execution log or environment. Leave both absent and retain any independently archived source as such. The later recorded-kernel v1/v2 test belongs to a separate exercise.

**Recorded basis**  Manufacturing a history, borrowing the latest environment or replaying now would attribute new evidence to an old artifact.

**Evidence**  [`U44`](#record-u44) · [`U19`](#record-u19) · [`docs/parity.md:40`](docs/parity.md#L40) · [`src/research.ts:269-290`](src/research.ts#L269-L290)

<a id="prv-12"></a>

### PRV-12 · Let provenance occupy the preview

`NOW` `D` Open Provenance from the library card or the preview’s Artifact actions menu. Enter on Code and remove the image and comparison from that area. Keep the chosen tab when stepping between versions. Close returns to the current result. All artifacts is a separate navigation action. Hide an obsolete detail while the new ID loads and cancel superseded requests.

**Recorded basis**  In the observed reference both split and full views replace the image. Keeping the chosen page makes it possible to compare the same evidence across revisions.

**Evidence**  [`README.md:78-82`](README.md#L78-L82) · [`client/research.tsx:227-231`](client/research.tsx#L227-L231) · [`client/research.tsx:397-424`](client/research.tsx#L397-L424) · [`client/research.tsx:473-495`](client/research.tsx#L473-L495) · [`client/research.tsx:536-591`](client/research.tsx#L536-L591) · [`docs/parity.md:40`](docs/parity.md#L40) · [`U43`](#record-u43)

<a id="prv-13"></a>

### PRV-13 · Make all five pages reachable in a narrow sidebar

`NOW` `I` Keep the filename and version controls in the header. Display the local save time with a full date tooltip. Below 520 px hide that time, reduce tab gaps and type size, and allow wrapping. The selected tab alone receives ordinary Tab focus. Left and Right wrap, Home and End move to the bounds, and selection and panel labels follow focus. Keep the panel scrollable.

**Inferred reason**  A narrow split view can lose controls to clipping. Native action buttons coexist here with a custom tab list using DSH theme variables. Keyboard behavior needs its own implementation and verification.

**Evidence**  [`client/research.tsx:227-231`](client/research.tsx#L227-L231) · [`client/research.tsx:397-414`](client/research.tsx#L397-L414) · [`client/research.tsx:473-495`](client/research.tsx#L473-L495) · [`client/research.css:32-78`](client/research.css#L32-L78) · [`client/research.css:123-148`](client/research.css#L123-L148)

<a id="prv-14"></a>

### PRV-14 · Separate a visible cell from a runnable download

`NOW` `I` Use the native numbered, wrapped CodeBlock with copy. Label the Code origin, link to Execution Log only when history exists and warn when a script includes earlier successful cells. In the log number rows from 0, expand running and final rows, show time, directory and state, and mark the producer and its output path. Offer notebook download there when history and language exist.

**Inferred reason**  A one-line plotting call can require several earlier definitions. A reader needs both the precise source of this image and the context needed to inspect or rerun it.

**Evidence**  [`client/research.tsx:46-54`](client/research.tsx#L46-L54) · [`client/research.tsx:88-106`](client/research.tsx#L88-L106) · [`client/research.tsx:332-354`](client/research.tsx#L332-L354) · [`client/research.css:66-78`](client/research.css#L66-L78) · [`src/research.ts:130-137`](src/research.ts#L130-L137) · [`tests/kernel-tools.test.ts:302-311`](tests/kernel-tools.test.ts#L302-L311)

<a id="prv-15"></a>

### PRV-15 · Identify the producing turn from the save result

`NOW` `D` Find the first non-error result whose version list includes the saved ID and whose cell value equals the record’s. Require the preceding turn boundary to be a start with the same turn. Return visible user and assistant text until the next end or start. No matching boundary yields no conversation. Imported versions use their stored linked messages directly.

**Recorded basis**  The request may name the parent image. Another turn can mention the child later. Neither is evidence that a turn produced the selected revision.

**Evidence**  [`src/reviewer.ts:29-50`](src/reviewer.ts#L29-L50) · [`src/reviewer.ts:90-102`](src/reviewer.ts#L90-L102) · [`src/plugin.ts:145-148`](src/plugin.ts#L145-L148) · [`src/research.ts:731-735`](src/research.ts#L731-L735) · [`tests/research.test.ts:74-105`](tests/research.test.ts#L74-L105)

<a id="prv-16"></a>

### PRV-16 · Admit only supported edit and execution steps

`NOW` `I` Match tool calls to successful results by call ID through the save event. For an edit require parsed old and new strings, a matching returned diff and the diff’s new text in the recorded code. Show the basename and a concise diff. Python and R must match a successful saved cell by ID and language. Only the producer carries the file and environment labels. Sort steps and text by event sequence.

**Inferred reason**  Raw tool envelopes may contain unrelated information. Filtering by matching text is useful evidence, though it cannot prove every causal edit. Later edits in the same turn are outside the saved step window.

**Evidence**  [`src/reviewer.ts:52-88`](src/reviewer.ts#L52-L88) · [`src/reviewer.ts:98-102`](src/reviewer.ts#L98-L102) · [`tests/research.test.ts:107-133`](tests/research.test.ts#L107-L133) · [`client/research.tsx:127-146`](client/research.tsx#L127-L146)

<a id="prv-17"></a>

### PRV-17 · Render conversation context without replay

`NOW` `I` Use user message bubbles, assistant Markdown or annotation-aware text, and expandable rows for changes and code. Let output expand separately. Show note coordinates as percentages to one decimal place. For native raster results clicking the matching thumbnail returns to the current image. Refresh after 2.5 seconds only while the turn remains open. Stop timers on unmount.

**Inferred reason**  The assistant may finish writing after the save. A bounded event range can still include that response, without borrowing the next turn or replaying a tool. Exact-version buttons on read-only imports and the thumbnail in ordinary chat serve different surfaces.

**Evidence**  [`client/research.tsx:109-175`](client/research.tsx#L109-L175) · [`client/research.tsx:355-360`](client/research.tsx#L355-L360) · [`client/research.css:79-90`](client/research.css#L79-L90) · [`src/reviewer.ts:90-102`](src/reviewer.ts#L90-L102) · [`tests/research.test.ts:107-134`](tests/research.test.ts#L107-L134)

<a id="prv-18"></a>

### PRV-18 · Preserve inventory and missing-data states side by side

`NOW` `I` Show the environment name, language version and package count above the package/version table. Explicitly disclose when package operations were not recorded. If the inventory is absent, keep environment files, version files, declared inputs and replay download accessible. File detail includes the path, bytes and SHA-256.

**Inferred reason**  Package metadata, declared input fingerprints and replay contents can exist independently. Hiding an entire page when one source is absent would conceal useful evidence.

**Evidence**  [`client/research.tsx:81-86`](client/research.tsx#L81-L86) · [`client/research.tsx:361-379`](client/research.tsx#L361-L379) · [`client/research.css:91-104`](client/research.css#L91-L104) · [`src/research.ts:628-651`](src/research.ts#L628-L651) · [`docs/parity.md:40`](docs/parity.md#L40)

<a id="sec-rev"></a>

## 21. Independent product Reviewer

[Contents](#coverage) · [中文版](decisions.zh.md#sec-rev)

<a id="rev-01"></a>

### REV-01 · Use an independent native Review Session

`RULE` `D` Explicit `/review` and Request review start an independent native Review Session. Bind the actual session ID to the initiating session and review target; a display name grants no Reviewer identity and must not affect ordinary tasks with that name. Retain general `record_assessment`, local integrity and numerical checks. Engineering change review remains separate.

**Recorded basis**  The user approved independent native review sessions, on-demand original evidence and restricted recomputation, retaining settings and existing reports rather than the former packet and no-tool implementation.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-02"></a>

### REV-02 · Choose a target explicitly

`RULE` `D` Keep manual review, cancellation, provider, model and review-instruction settings. A bare `/review` uses native DSH interaction to choose an Artifact from the current session, the current Session or its current Project. Hide unavailable categories. Resolve one selectable exact revision directly; multiple revisions open a second selection showing names, exact revisions and All. All covers only the session candidates at selection time. Cancellation starts nothing. Natural-language arguments start a custom review with the original request; clarify only an ambiguous target. Artifact and project review require no prior assistant reply.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-03"></a>

### REV-03 · Preserve settings and explain unsupported execution

`RULE` `D` Preserve provider and model settings and distinguish disabled, incompatible and unavailable execution. Native spawn uses `agents.create` for an independent session. Do not execute fork or an external route when it cannot guarantee the required evidence scope, tools and permissions. Explain the restriction without silently changing the selected provider or weakening protection. Adapter readiness alone proves neither these guarantees nor account availability.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-04"></a>

### REV-04 · Validate the model against host capabilities

`NOW` `I` Only adapters advertising agent options offer model selection. Read the shared model directory, reset a stale choice on backend change and check that the provider advertises the selected model before saving. Reject unavailable backend or model choices. Keep adapter-controlled model configuration with the adapter.

**Inferred reason**  The settings dialog should not silently translate one provider/model choice into another or promise an unsupported override.

**Evidence**  [`client/Reviewer.tsx:32-39`](client/Reviewer.tsx#L32-L39) · [`client/Reviewer.tsx:88-112`](client/Reviewer.tsx#L88-L112) · [`src/plugin.ts:184-199`](src/plugin.ts#L184-L199) · [`src/reviewer-settings.ts:3-8`](src/reviewer-settings.ts#L3-L8) · [`src/reviewer-settings.ts:24-28`](src/reviewer-settings.ts#L24-L28) · [`tests/reviewer-settings.test.ts:4-22`](tests/reviewer-settings.test.ts#L4-L22)

<a id="rev-05"></a>

### REV-05 · Keep settings reachable through a native dialog

`RUN` `D` A Desktop pass found blank Reviewer settings at two entry points. A subsequent pass observed the settings dialog opening. Keep a rendered-dialog regression independent of backend unit tests. Opening settings establishes no finding or live invocation.

**Recorded basis**  A valid settings API can coexist with a blank surface at the host component boundary.

**Evidence**  [`client/Reviewer.tsx:12-37`](client/Reviewer.tsx#L12-L37) · [`client/Reviewer.tsx:91-120`](client/Reviewer.tsx#L91-L120) · [`tests/reviewer-dialog.test.tsx:1-64`](tests/reviewer-dialog.test.tsx#L1-L64) · [`client/research.tsx:594-603`](client/research.tsx#L594-L603) · [`client/research.tsx:654-660`](client/research.tsx#L654-L660) · [`U18`](#record-u18)

<a id="rev-06"></a>

### REV-06 · Run reviews asynchronously in native sessions

`RULE` `D` Run explicit reviews asynchronously and retain cancellation and the initiating session’s in-flight guard. Do not apply that guard to ordinary task delegation. Use DSH for execution status and history rather than another Science run table. An incomplete or failed run is not a scientific finding.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-07"></a>

### REV-07 · Keep review scheduling explicit

`RULE` `D` Do not start a Reviewer on completed-turn events. Remove cadence counters and resets. A maintenance event, imported trace or Reviewer activity must not implicitly schedule review. Determine scope from the explicit target and request rather than a fixed completed-message window.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-08"></a>

### REV-08 · Provide scope and original-source access

`RULE` `D` Provide the target, scope, original request, review instructions and evidence access methods. Let the Reviewer decide which original materials to inspect. Do not preselect recent-message windows or excerpts, cap selected artifacts, fingerprint a packet or automatically inject past findings. Avoid loading the whole project into the prompt. Explain material missing or unreadable evidence.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-09"></a>

### REV-09 · Enforce Review Session permissions in DSH

`RULE` `D` Use a minimal native Review Session with an independent temporary working directory, read-only evidence and `read-only` sandbox plus `never` approval policy. Offer only `review_evidence`, `review_calculate` and `review_publish`. Scoped evidence reads and basic arithmetic or statistical recomputation must not gain direct archive writes, inherited full access, extra project writes or escalation. Verify effective permissions on creation, reopening and follow-up; stop and explain when enforcement is unavailable. Leave ordinary sessions, native plan mode and other plugins unchanged.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-10"></a>

### REV-10 · Validate findings against original sources

`RULE` `D` Store one assessment per natural-language claim. Validate the verdict and structured evidence at the boundary. Check quotations against original text and files, versions and executions against their own source records. Reject malformed or invented evidence. Missing evidence does not establish contradiction. Use trusted host publication for Review Session charts, recomputation code, data and reports, linked to the reviewed target; the calculation process cannot write the archive directly.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-11"></a>

### REV-11 · Retire packet membership as the only version check

`OLD` `D` The initial evidence check could accept a different version of the same artifact when both were in the packet. The Reviewer branch added a citation-specific comparison and regression cases. Its tip is included in the audited main history.

**Recorded basis**  A real historical value can still be wrong for the version the answer discusses.

**Successors**  [`REV-12`](#rev-12)

**Evidence**  [`src/reviewer.ts:170-180`](src/reviewer.ts#L170-L180) · [`tests/reviewer.test.ts:8-34`](tests/reviewer.test.ts#L8-L34) · [`tests/reviewer.test.ts:56-66`](tests/reviewer.test.ts#L56-L66) · [`410390a`](#git-410390a) · [`9a86b94`](#git-9a86b94) · [`U40`](#record-u40)

<a id="rev-12"></a>

### REV-12 · Preserve exact historical and comparative references

`RULE` `D` Validate the exact version and source relevant to each finding, retaining valid historical references and explicit comparisons. Never substitute the latest version for a missing revision or reject a valid comparison merely because it cites an older version. Reuse existing report history and source checks; keep old reports.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-13"></a>

### REV-13 · Shorten the empty Review page twice

`OLD` `D` An earlier page explained absent model findings and showed integrity counts. `No review findings.` was proposed. Desktop then showed `No reviews` with an expandable `Deterministic checks` section. The later decision removed both that section and its expander.

**Recorded basis**  The standalone empty state was a single short sentence. Combining local checks with independent feedback confused two sources of evidence.

**Successors**  [`REV-14`](#rev-14)

**Evidence**  [`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`docs/parity.md:40`](docs/parity.md#L40) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U56`](#record-u56) · [`U19`](#record-u19) · [`U28`](#record-u28) · [`U29`](#record-u29)

<a id="rev-14"></a>

### REV-14 · Show No reviews without generic check counts

`NOW` `D` With no independent findings show `No reviews`. Do not render a `Deterministic checks` label, count or expander. Backend checks remain. Explicit numeric report results still have their own presentation. Read the older README description of visible integrity checks against this later change.

**Recorded basis**  An empty review should communicate absence briefly. A programmatic consistency check must not look like a model judgment.

**Evidence**  [`client/research.tsx:380-395`](client/research.tsx#L380-L395) · [`client/research.css:105-121`](client/research.css#L105-L121) · [`README.md:94-95`](README.md#L94-L95) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`src/research.ts:436-466`](src/research.ts#L436-L466) · [`src/research.ts:742-748`](src/research.ts#L742-L748) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`CHK-07`](#chk-07)

<a id="rev-15"></a>

### REV-15 · Record the one metered DSH review precisely

`RUN` `D` Earlier attempts stopped before inference. The authorized script later issued one real DSH review. For its synthetic v2 the reviewer counted five observations against a claim of seven and accepted slope 4.000. Cost was USD 0.00062145. The script result supersedes the old live-call gap for this route only. It does not verify the Desktop button or the six-point redraw fixture.

**Recorded basis**  A measured invocation has a different evidentiary scope from a settings dialog, an empty page or a simulated adapter.

**Evidence**  [`docs/parity.md:44`](docs/parity.md#L44) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U40`](#record-u40)

<a id="rev-16"></a>

### REV-16 · Leave the paired Claude Science review open

`OPEN` `D` The reference Review page was opened. Its native client reached a metering adapter with simulated upstream responses. The separate 33-test adapter report adds no live inference. A real Claude Science Reviewer call on the same version and a paired nonempty UI comparison remain unverified. Require approval and metering before such a run.

**Recorded basis**  Calling ordinary chat or testing the ledger cannot substitute for the independent product Reviewer. The single DSH authorization does not grant recurring or cross-provider calls.

**Evidence**  [`docs/parity.md:12`](docs/parity.md#L12) · [`docs/parity.md:44`](docs/parity.md#L44) · [`U19`](#record-u19) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="rev-17"></a>

### REV-17 · Read the nested native model store

`NOW` `I` Obtain a directory controller for the session, subscribe to its nested `store` snapshot and request a load. Handle an absent or inaccessible directory with an empty snapshot. Report advertised provider failures. Keep Use the session model available and show a missing saved selection as unavailable. The fixture exercises subscriptions and the initial read, with React hooks stubbed.

**Inferred reason**  Desktop returns a controller containing a store. Treating the controller itself as the store broke rendering. Presence of a profile or an option says nothing about the availability of a paid route.

**Evidence**  [`client/Reviewer.tsx:12-39`](client/Reviewer.tsx#L12-L39) · [`client/Reviewer.tsx:88-110`](client/Reviewer.tsx#L88-L110) · [`tests/reviewer-dialog.test.tsx:31-64`](tests/reviewer-dialog.test.tsx#L31-L64) · [`client/research.tsx:735-749`](client/research.tsx#L735-L749)

<a id="rev-18"></a>

### REV-18 · Separate viewing, configuration and execution

`RULE` `D` Opening the Review tab or settings starts no review. Keep manual requests, validated provider and model choices, loading and active-run guards, status and errors. Selecting or cancelling a target does not enable automatic review. Read running status from DSH without copying it to a Science task ledger.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-19"></a>

### REV-19 · Read scoped evidence on demand

`RULE` `D` `review_evidence` supports scoped enumeration, search and paged reads of original native session events, tool calls, PTC calls, results, exact artifact revisions and execution sources. Keep source identity available for citation validation. Do not replace source access with clipped excerpts, fixed message or revision counts, or injected previous verdicts. This contract does not authorize unrestricted project access.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-20"></a>

### REV-20 · Publish verified findings and ordinary artifacts

`RULE` `D` Validate completed assessment output at the boundary, including each evidence relation and reference; reject invalid structured results rather than treating them as a judgment. Retain cancellation. `review_publish` is a trusted host operation that archives Review Session outputs as ordinary artifacts and preserves their target association. Add no separate report reader or evidence copy.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-21"></a>

### REV-21 · Query findings and open their native review session

`RULE` `D` Reuse report queries, exact-target filtering, provenance checks, export and history. Bind initiating session, actual Review Session ID and target; artifact findings match exact versions rather than names. Review list entries open the corresponding native session for follow-up under the same scope and permissions. Keep numeric reports and integrity inspection distinct.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-22"></a>

### REV-22 · Delegate lifecycle and follow-up to native sessions

`RULE` `D` Use DSH’s native Review Session for model, status, execution history, reopening and follow-up. Check its bound identity, scope and effective permissions on each activation. Store only necessary relationships that native sessions and existing research records cannot express; add no parallel run ledger. A failed or unverified execution is not a scientific judgment.

**Recorded basis**  The approved Reviewer revision; see REV-01, REV-08 and REV-09.

**Evidence**  [`src/reviewer.ts`](src/reviewer.ts) · [`src/reviewer-tools.ts`](src/reviewer-tools.ts) · [`src/plugin.ts`](src/plugin.ts) · [`client/Reviewer.tsx`](client/Reviewer.tsx)

<a id="rev-23"></a>

### REV-23 · Keep authorization and billing evidence outside the verdict

`RULE` `D` Use approved synthetic or public inputs for live acceptance, record the actual route and cost, and run unrelated verification in parallel. The production adapter hands the request to DSH. The checked plugin code does not implement the separate acceptance ledger or a per-call approval dialog. Do not infer approval from a ready adapter or a successful previous test.

**Recorded basis**  A model may receive conversation text and evidence excerpts. Technical availability, a recorded charge and permission for a subsequent run are distinct facts.

**Evidence**  [`docs/parity.md:9-13`](docs/parity.md#L9-L13) · [`docs/parity.md:44-46`](docs/parity.md#L44-L46) · [`docs/review.md:14-18`](docs/review.md#L14-L18) · [`src/plugin.ts:178-199`](src/plugin.ts#L178-L199) · [`src/reviewer.ts:147-161`](src/reviewer.ts#L147-L161) · [`U25`](#record-u25) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="rev-24"></a>

### REV-24 · Persist assessments and export scientific argument relations

`RULE` `D` Use one `assessments` table: `id` (TEXT primary key), `session_id` (TEXT, owning main session, indexed), `agent_session_id` (TEXT, actual agent session or NULL for a purely programmatic check), `claim` (TEXT NOT NULL, natural-language proposition), `verdict` (TEXT NOT NULL, supported/contradicted/inconclusive), `evidence` (valid JSON array), `source_ref` (reference to the assessed source or exact artifact version), and `created_at` (UTC ISO 8601 TEXT with fixed millisecond precision, `YYYY-MM-DDTHH:mm:ss.sssZ`). Each evidence item has its own source reference, explanation and relation (supports/challenges; omit a relation when the item only documents unavailable or insufficient evidence). A challenge does not alone establish contradiction. Do not classify agents or checks, duplicate settings or runs, or create a separate claims or Micropublications table. Export the claim, attributable evidence and support/challenge relations as Micropublications from these records without storing a duplicate graph. Migrate existing review data once without a compatibility reader; preserve existing functionality and evidence. All Science assessment APIs return `created_at` as a string. When looking up assessments for an artifact version, first restrict the search to the target session and its main session, then match the exact version and session in the source reference or evidence. Store Review Session outputs as ordinary artifacts of that session, linked to the reviewed target. Add only necessary relationships absent from native sessions and existing research records; retain old reports.

**Recorded basis**  User approval on 2026-12-23: one independently queryable assessment with evidence relationships; export the argument graph from authoritative records. On 2026-12-25 the user approved the time format and session scope for version lookups.

**Reference**  [Micropublications ontology](https://github.com/timclark001/mp)

<a id="sec-chk"></a>

## 22. Integrity and explicit numerical checks

[Contents](#coverage) · [中文版](decisions.zh.md#sec-chk)

<a id="chk-01"></a>

### CHK-01 · Pin the report and evidence for each numeric claim

`NOW` `I` Check a saved plain-text, Markdown, LaTeX or Typst report against a named evidence UUID. Require a trimmed 1–160 character label and bounded excerpts before and after the value, each at most 512 characters and together at least 4 characters. For log measures require context there too. Return the report and evidence identities with available hashes.

**Inferred reason**  A number alone is ambiguous and a later correction may change only one paragraph. Pinning both sides preserves the discrepancy in the older report.

**Evidence**  [`src/claim-review.ts:4-26`](src/claim-review.ts#L4-L26) · [`src/claim-review.ts:93-101`](src/claim-review.ts#L93-L101) · [`docs/science-baseline.md:46-52`](docs/science-baseline.md#L46-L52) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36)

<a id="chk-02"></a>

### CHK-02 · Require one finite value and an explicit tolerance

`NOW` `I` Normalize CRLF and locate a single signed decimal or scientific number using the literal context, with a bounded search near each match. Apply a finite nonnegative absolute tolerance, zero by default. Distinguish `matched` and `mismatch` from `unverified` for missing, ambiguous or invalid evidence. Keep the reason.

**Inferred reason**  Treating duplicate contexts as the first match or turning missing data into a mismatch would claim more than was measured.

**Evidence**  [`src/claim-review.ts:25-51`](src/claim-review.ts#L25-L51) · [`src/claim-review.ts:93-120`](src/claim-review.ts#L93-L120) · [`tests/claim-review.test.ts:44-55`](tests/claim-review.test.ts#L44-L55)

<a id="chk-03"></a>

### CHK-03 · Resolve JSON fields and percentages independently

`NOW` `I` Use RFC 6901 pointers with valid escapes, canonical array indices and own properties. Require finite numeric leaves. Compute percentages from separate numerator and positive denominator pointers. Reject malformed JSON, missing fields and nonfinite ratios.

**Inferred reason**  The fixture’s printed 20 conflicts with an archived total of 18 while 9/18 still supports 50%. Correct arithmetic in one claim cannot clear another claim.

**Evidence**  [`src/claim-review.ts:53-64`](src/claim-review.ts#L53-L64) · [`src/claim-review.ts:83-90`](src/claim-review.ts#L83-L90) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36)

<a id="chk-04"></a>

### CHK-04 · Count complete filtered records

`NOW` `I` Restrict row counts to CSV or TSV, including at most 100,001 parsed rows with the header. Require distinct nonblank headers and a consistent row width. Match every named filter by exact column value. Reject unknown columns, truncation and malformed quoting.

**Inferred reason**  Quoted newlines count as part of a field. Counting physical lines or preview rows would produce a different answer.

**Evidence**  [`src/claim-review.ts:65-82`](src/claim-review.ts#L65-L82) · [`src/delimited.ts:1-32`](src/delimited.ts#L1-L32) · [`tests/claim-review.test.ts:44-55`](tests/claim-review.test.ts#L44-L55)

<a id="chk-05"></a>

### CHK-05 · Treat printed parameters as logged values

`NOW` `D` For `cell_output` use only the saved producing cell of the selected evidence version. Retain its identity and matching excerpt. The fixture with identical SVG bytes and F1 0.667 distinguishes a logged 0.327, missing output and a logged 0.500 against a stated 0.500. The outcomes are mismatch, unverified and match.

**Recorded basis**  Identical pixels or metrics cannot identify which setting was logged. Even an exact log match does not prove the implementation used the printed parameter.

**Evidence**  [`src/claim-review.ts:101-114`](src/claim-review.ts#L101-L114) · [`tests/claim-review.test.ts:57-99`](tests/claim-review.test.ts#L57-L99) · [`U24`](#record-u24)

<a id="chk-06"></a>

### CHK-06 · Use a bounded archive format for evidence

`NOW` `I` Write ordinary USTAR entries only for plugin-owned ASCII paths of at most 99 bytes. Reject dot components and unsafe names. Use mode 0600, zero owner, group and timestamp, 512-byte blocks, a header checksum and two terminal zero blocks. SHA-256 separately identifies file contents.

**Inferred reason**  Predictable portable headers avoid inheriting user paths and file metadata. The tar checksum covers a different property from the content hash.

**Evidence**  [`src/capsule.ts:3-25`](src/capsule.ts#L3-L25) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116)

<a id="chk-07"></a>

### CHK-07 · Keep integrity checks behind the review page

`RULE` `D` Check original asset bytes, recorded cell or source presence, source text hash, environment evidence and captured bytes. Warn about missing or truncated history and declared inputs versus observed reads. Record or recompute these results independently of the model; when persisted, represent them as assessments. Do not show a generic deterministic-check section in Review.

**Recorded basis**  Integrity checks cannot certify citations, conclusions or a clean reproduction. Keeping backend access supports inspection without presenting a programmatic result as an independent opinion.

**Evidence**  [`src/research.ts:436-466`](src/research.ts#L436-L466) · [`src/research.ts:744-749`](src/research.ts#L744-L749) · [`src/research-tools.ts:52-65`](src/research-tools.ts#L52-L65) · [`tests/research.test.ts:50-55`](tests/research.test.ts#L50-L55) · [`U29`](#record-u29)

<a id="chk-08"></a>

### CHK-08 · Check explicit claims within one report

`RULE` `D` The `review_claims` tool accepts 1–16 explicit checks, validates their schema and resolves the exact report in the session. Execute the bounded checks within the native tool invocation and atomically store completed results as assessments. Read the reported value from archived text. The caller supplies context and a measure, never an expected answer.

**Inferred reason**  Native tool calls retain the request without duplicating a pending-work journal. Letting the caller provide both the claim and its answer would make the test circular.

**Evidence**  [`docs/science-baseline.md:46-52`](docs/science-baseline.md#L46-L52) · [`src/research-tools.ts:80-107`](src/research-tools.ts#L80-L107) · [`src/research.ts:468-479`](src/research.ts#L468-L479) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36) · [`d4ca5bd`](#git-d4ca5bd)

<a id="chk-09"></a>

### CHK-09 · Read completed bounded local checks

`RULE` `D` Bound numeric-check execution and cache each referenced version during a batch. Read completed assessments without restarting work. Strictly decode text within 4 MiB. Use successful producing cells only. Return the newest 20 batches for the existing presentation; do not persist a second result store.

**Inferred reason**  Reading results must not trigger new checks. A binary figure may supply recorded output while remaining unsuitable as text evidence.

**Evidence**  [`src/research.ts:480-520`](src/research.ts#L480-L520) · [`tests/claim-review.test.ts:57-99`](tests/claim-review.test.ts#L57-L99) · [`d4ca5bd`](#git-d4ca5bd)

<a id="chk-10"></a>

### CHK-10 · Export only the checked evidence

`NOW` `D` Require a completed, correctly scoped batch with one result per claim. Recheck report and evidence hashes, deduplicate versions, enumerate evidence entries and mark a missing file only when no prior hash requires it. Limit asset bytes to 24 MiB. Package the report, evidence and `review.json` as gzip-compressed tar. Reject tampering or cross-session requests.

**Recorded basis**  A reviewer can inspect a specific discrepancy without receiving the conversation, complete log or any automatic upload. The packet includes relevant recorded excerpts.

**Evidence**  [`src/research.ts:556-589`](src/research.ts#L556-L589) · [`src/research.ts:702-706`](src/research.ts#L702-L706) · [`src/capsule.ts:1-25`](src/capsule.ts#L1-L25) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116) · [`docs/science-baseline.md:58`](docs/science-baseline.md#L58) · [`U24`](#record-u24)

<a id="chk-11"></a>

### CHK-11 · Verify the actual review packet format

`RUN` `D` A Web 0.3.0-rc.1 run downloaded and unpacked the evidence packet. The package test uses tar to verify the exact file list, SVG bytes, threshold excerpt and hash. Where a checklist calls it a ZIP, the response and extraction test establish `.tar.gz`. Keep the separate artifact-selection ZIP distinct.

**Recorded basis**  Choosing the wrong archive reader can hide a missing manifest or lead to an incorrect statement about what was exported.

**Evidence**  [`U24`](#record-u24) · [`tests/claim-review.test.ts:16-41`](tests/claim-review.test.ts#L16-L41) · [`tests/claim-review.test.ts:100-116`](tests/claim-review.test.ts#L100-L116) · [`src/capsule.ts:1-25`](src/capsule.ts#L1-L25) · [`docs/parity.md:60`](docs/parity.md#L60) · [`src/research.ts:702-706`](src/research.ts#L702-L706)

<a id="sec-net"></a>

## 23. Public lookup, connectors and remote execution

[Contents](#coverage) · [中文版](decisions.zh.md#sec-net)

<a id="net-01"></a>

### NET-01 · Restrict public lookups to exact identifiers

`NOW` `D` Use `science_lookup` through the configured DSH web fetch provider. Accept one Crossref DOI, PubMed PMID or PubChem CID. Normalize a DOI prefix or HTTPS DOI link, reject unsafe or ambiguous path components, and require positive integer IDs of at most 12 digits for the other two sources. Construct the official endpoint from the identifier.

**Recorded basis**  A metadata operation needs one public identifier. Arbitrary URLs, private manuscript excerpts and dataset uploads are outside this contract.

**Evidence**  [`src/science-lookup.ts:3-29`](src/science-lookup.ts#L3-L29) · [`src/science-lookup.ts:67-81`](src/science-lookup.ts#L67-L81) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-02"></a>

### NET-02 · Check response origin, completeness and identity

`NOW` `I` Propagate cancellation. Require status 200, a complete text response of at most two million characters and the same URL origin. Parse JSON and check the returned DOI, PMID or CID against the request. Reject a response for another record.

**Inferred reason**  A valid HTTP response can still be a redirect to another origin, an incomplete result or the wrong publication.

**Evidence**  [`src/science-lookup.ts:33-59`](src/science-lookup.ts#L33-L59) · [`src/science-lookup.ts:77-80`](src/science-lookup.ts#L77-L80) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-03"></a>

### NET-03 · Keep source identity with a compact result

`NOW` `D` Return selected bibliographic fields, at most ten Crossref authors, or the selected public compound properties. Include a citation URL, exact source URL, retrieval time and the SHA-256 of the received text. Compare an optional title locally with Unicode compatibility normalization, case folding by lowercasing and punctuation or space normalization. Omit the match if unavailable.

**Recorded basis**  The title stays off the provider request. A metadata identity check gives no conclusion on whether a scientific statement is supported.

**Evidence**  [`src/science-lookup.ts:30-32`](src/science-lookup.ts#L30-L32) · [`src/science-lookup.ts:42-65`](src/science-lookup.ts#L42-L65) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27)

<a id="net-04"></a>

### NET-04 · Keep permission and connector state in DSH

`HOST` `D` Register the public lookup tool when the web service is available. Use host permissions, profiles, scoped skills and connector configuration for access. The public-ID adapter is a narrow addition. No private reference safeguard or duplicate connector catalog is implied.

**Recorded basis**  The host already decides network availability. The parity protocol requires testing it without widening permissions.

**Evidence**  [`docs/parity.md:47-48`](docs/parity.md#L47-L48) · [`src/plugin.ts:69-94`](src/plugin.ts#L69-L94) · [`src/science-lookup.ts:67-81`](src/science-lookup.ts#L67-L81) · [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) · [`U04`](#record-u04)

<a id="net-05"></a>

### NET-05 · Route cloud export through an authorized connector

`RULE` `I` The intended saved-version action is `Export to Cloud`. Use a configured authorized upload connector. Without one, point to Connectors. Keep credentials in the host and verify destination and access before any write. This is the target behavior. A successful external transfer is unverified.

**Inferred reason**  A local archive action cannot identify a remote account, write scope or destination.

**Evidence**  [`docs/parity.md:49`](docs/parity.md#L49)

<a id="net-06"></a>

### NET-06 · Run the server with its files and kernels

`RULE` `D` Run DSH on the designated execution host with the prepared project. Expose its loopback Web UI via an approved SSH connection. Reject mixed local-host and remote-provider execution for kernels and file capture until every path uses the same provider.

**Recorded basis**  A server-local path may exist with the same spelling as a remote path and yield unrelated bytes.

**Evidence**  [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`docs/parity.md:50`](docs/parity.md#L50) · [`src/kernel-tools.ts:17-27`](src/kernel-tools.ts#L17-L27) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`KER-03`](#ker-03)

<a id="net-07"></a>

### NET-07 · Separate host access from scheduled compute

`GAP` `D` The supported deployment description does not allocate nodes, submit jobs or guarantee resource limits. Treat Slurm, cloud job APIs, long-running work, cancellation and accounting as separate site-specific integrations.

**Recorded basis**  Access to the server establishes no authority to consume cluster resources or incur charges.

**Evidence**  [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`docs/parity.md:50-51`](docs/parity.md#L50-L51) · [`U27`](#record-u27)

<a id="net-08"></a>

### NET-08 · Keep cloud transfer out of local download claims

`GAP` `D` The checked card and preview menus expose local downloads, references and metadata. The expected Export to Cloud action and fallback to Connectors are absent there. No authenticated destination read, upload, byte comparison or settings change was performed in this audit.

**Recorded basis**  Host web fetch, public lookup, a local ZIP and an externally configured connector have different permissions. None alone establishes a user-facing cloud transfer.

**Evidence**  [`docs/parity.md:49`](docs/parity.md#L49) · [`docs/science-baseline.md:14`](docs/science-baseline.md#L14) · [`client/ArtifactLibrary.tsx:29-37`](client/ArtifactLibrary.tsx#L29-L37) · [`client/research.tsx:419-435`](client/research.tsx#L419-L435) · [`src/plugin.ts:94-121`](src/plugin.ts#L94-L121) · [`NET-05`](#net-05) · [`DEM-25`](#dem-25)

<a id="sec-gov"></a>

## 24. Engineering discipline and change review

[Contents](#coverage) · [中文版](decisions.zh.md#sec-gov)

<a id="gov-01"></a>

### GOV-01 · Justify the smallest sufficient change

`RULE` `D` Start with observable behavior, actual callers and data contracts. Reproduce the failure or record uncertainty. Prefer deletion, inlining, existing dependencies and native functionality. State the requirement served by each new abstraction, persisted field and compatibility branch.

**Recorded basis**  Line count alone can hide removed safety checks or unreadable code. Hypothetical consumers and passing mocks do not establish that a design is needed.

**Evidence**  [`AGENTS.md:1-6`](AGENTS.md#L1-L6) · [`.codex/agents/reviewer.toml:7-10`](.codex/agents/reviewer.toml#L7-L10) · [`d4ca5bd`](#git-d4ca5bd) · [`U25`](#record-u25)

<a id="gov-02"></a>

### GOV-02 · Own the boundary and the recovery

`RULE` `D` Validate at the input boundary. Propagate errors unless recovery is defined. Update callers with an interface change and check existing data. Preserve prior behavior by default. The explicit rejection of legacy session identifiers is a documented exception.

**Recorded basis**  Uncoordinated interface changes can strand existing data. Repeated validation and silent catches can obscure which error a caller can recover from.

**Evidence**  [`AGENTS.md:7-9`](AGENTS.md#L7-L9) · [`.codex/agents/reviewer.toml:12-13`](.codex/agents/reviewer.toml#L12-L13) · [`MIG-09`](#mig-09)

<a id="gov-03"></a>

### GOV-03 · Check whether the tests can fail correctly

`RULE` `D` Name the failure each test detects. Derive expected values independently. Exercise production code and substitute only a named external boundary. Try an unchanged test against a meaningful broken variant. Add a separate error case for a real contract, reproducible failure or specific data risk.

**Recorded basis**  A test that merely repeats the implementation can reward a wrong answer. A stub cannot demonstrate a live provider operation.

**Evidence**  [`AGENTS.md:8-9`](AGENTS.md#L8-L9) · [`docs/review.md:6-12`](docs/review.md#L6-L12) · [`U25`](#record-u25)

<a id="gov-04"></a>

### GOV-04 · Review tests and changes separately

`RULE` `D` Use one isolated reviewer implementation with two independent questions. Bind each review to an exact revision, requirements, diff and execution evidence. Withhold the implementer’s conclusions. For a requested precommit review specify the staged diff or comparison branch.

**Recorded basis**  The test review looks for an invalid oracle or fake boundary. The change review examines necessity, native alternatives and regressions.

**Evidence**  [`docs/review.md:1-12`](docs/review.md#L1-L12) · [`.codex/agents/reviewer.toml:1-10`](.codex/agents/reviewer.toml#L1-L10) · [`AGENTS.md:10`](AGENTS.md#L10) · [`U25`](#record-u25)

<a id="gov-05"></a>

### GOV-05 · Constrain the engineering reviewer

`RULE` `D` The repository reviewer profile specifies `gpt-6.3-astra`, read-only scope, directly related callers and contracts, no delegation, edits, staging or commits. Rank substantiated findings and give file, line, trigger, consequence, minimum fix and verification. Distinguish unverified concerns and state remaining gaps when no defects are confirmed.

**Recorded basis**  An independent reviewer must not change the code, the tests or the check that reports the verdict. Static analysis output alone adds no independent evidence.

**Evidence**  [`.codex/agents/reviewer.toml:1-17`](.codex/agents/reviewer.toml#L1-L17) · [`docs/review.md:14-18`](docs/review.md#L14-L18)

<a id="gov-06"></a>

### GOV-06 · Run independent review in parallel

`RULE` `D` Run credential-free checks in CI. Keep paid review separate from untrusted pull-request execution. Require the configured executor, explicit authorization and a cost ledger. Continue independent work if review is unavailable. Absence, denial or failure gives no approval. Recheck after a new commit.

**Recorded basis**  A missing review need not stall unrelated verification. It cannot certify a change or a later revision. This policy concerns engineering review, separate from the product’s Review tab.

**Evidence**  [`docs/review.md:14-18`](docs/review.md#L14-L18) · [`.github/workflows/test.yml`](.github/workflows/test.yml) · [`U25`](#record-u25)

<a id="gov-07"></a>

### GOV-07 · Report exactly what was checked

`RULE` `D` Inspect the diff, remove unrelated edits, run `pre-commit run --all-files` and relevant tests when applicable, and report skipped checks and unverified behavior. Never relax assertions, introduce ignores or skip a failing test just to pass.

**Recorded basis**  The reported result must remain interpretable for the exact working state and any checks withheld by the environment.

**Evidence**  [`AGENTS.md:8-10`](AGENTS.md#L8-L10) · [`.pre-commit-config.yaml`](.pre-commit-config.yaml) · [`docs/review.md:14-18`](docs/review.md#L14-L18)

<a id="sec-tst"></a>

## 25. Test design, fixtures and style checks

[Contents](#coverage) · [中文版](decisions.zh.md#sec-tst)

<a id="tst-01"></a>

### TST-01 · Compare plugin controls with a real host fixture

`RULE` `D` Run the style validator against one isolated, authenticated local DSH build with synthetic data, a fresh output directory, Python 3.11 or later and Playwright 1.51.0. Use HTTP(S) loopback and distinct native/plugin cases. Keep transient login contracts out of Git and avoid user profiles.

**Recorded basis**  Running both surfaces in one build removes version and theme differences. Saved URLs or personal profiles could leak session data.

**Evidence**  [`.agents/skills/style-validator/SKILL.md:1-10`](.agents/skills/style-validator/SKILL.md#L1-L10) · [`.agents/skills/style-validator/scripts/contract.md:5-11`](.agents/skills/style-validator/scripts/contract.md#L5-L11) · [`.agents/skills/style-validator/scripts/check.py:1-4`](.agents/skills/style-validator/scripts/check.py#L1-L4) · [`.agents/skills/style-validator/scripts/check.py:106-132`](.agents/skills/style-validator/scripts/check.py#L106-L132) · [`ecef21d`](#git-ecef21d)

<a id="tst-02"></a>

### TST-02 · Require actual native component use

`NOW` `I` For declared repository TS/TSX sources, identify named non-type imports from the DSH primitives package, allow aliases and require matching JSX uses. Require primary and secondary controls with complete control maps. Reject detected CSS imports, inline styles or style tags on the audited surface. This is a textual check with a limited source list.

**Inferred reason**  A visually similar local control can diverge when host variants change. An import alone does not prove the component renders.

**Evidence**  [`.agents/skills/style-validator/SKILL.md:6-16`](.agents/skills/style-validator/SKILL.md#L6-L16) · [`.agents/skills/style-validator/scripts/check.py:29-44`](.agents/skills/style-validator/scripts/check.py#L29-L44) · [`.agents/skills/style-validator/scripts/contract.md:6-9`](.agents/skills/style-validator/scripts/contract.md#L6-L9)

<a id="tst-03"></a>

### TST-03 · Use a fixed theme and viewport matrix

`NOW` `I` Open fresh Chromium contexts at 390×844, 768×900 and 1440×1000 in light and dark modes. Set browser preference and prove the actual app theme. Require unique visible controls, ready fonts, bounded dialog edges and no horizontal overflow within one pixel. Compare rounded heights and the named computed properties in normal and keyboard states.

**Inferred reason**  The CSS values include typography, color, padding, border, radius, outline and shadow. A theme preference alone cannot show what the app actually rendered.

**Evidence**  [`.agents/skills/style-validator/scripts/check.py:14-21`](.agents/skills/style-validator/scripts/check.py#L14-L21) · [`.agents/skills/style-validator/scripts/check.py:47-89`](.agents/skills/style-validator/scripts/check.py#L47-L89) · [`.agents/skills/style-validator/scripts/check.py:132-147`](.agents/skills/style-validator/scripts/check.py#L132-L147) · [`.agents/skills/style-validator/scripts/contract.md:8-11`](.agents/skills/style-validator/scripts/contract.md#L8-L11)

<a id="tst-04"></a>

### TST-04 · Treat a missing observation as a failure

`NOW` `D` Check initial focus, a complete Tab cycle, Shift+Tab, Escape dismissal and focus return to the final opener. Save screenshots and a JSON report with URL redaction in errors. Require exactly 20 passing checks, including both surfaces and their comparison for all six combinations, source use and matrix execution.

**Recorded basis**  A missing selector, failed side or missing theme can otherwise shrink the sample until it passes. Review paired screenshots separately for spacing and hierarchy.

**Evidence**  [`.agents/skills/style-validator/scripts/check.py:86-103`](.agents/skills/style-validator/scripts/check.py#L86-L103) · [`.agents/skills/style-validator/scripts/check.py:112-157`](.agents/skills/style-validator/scripts/check.py#L112-L157) · [`.agents/skills/style-validator/SKILL.md:10-19`](.agents/skills/style-validator/SKILL.md#L10-L19) · [`.agents/skills/style-validator/scripts/contract.md:9-11`](.agents/skills/style-validator/scripts/contract.md#L9-L11)

<a id="tst-05"></a>

### TST-05 · Keep style evidence scoped to the audited surface

`OPEN` `I` Passing one dialog contract establishes only the listed browser observations. Test Desktop integration, real import behavior and research operations separately. The general CI workflow has no explicit invocation of the browser matrix.

**Inferred reason**  A matching button can still send the wrong request or open the wrong artifact. A general CI pass does not certify every native interaction.

**Evidence**  [`.agents/skills/style-validator/SKILL.md:6-10`](.agents/skills/style-validator/SKILL.md#L6-L10) · [`.agents/skills/style-validator/scripts/contract.md:11`](.agents/skills/style-validator/scripts/contract.md#L11) · [`.github/workflows/test.yml:22-24`](.github/workflows/test.yml#L22-L24) · [`.pre-commit-config.yaml:26-33`](.pre-commit-config.yaml#L26-L33) · [`docs/parity.md:3-15`](docs/parity.md#L3-L15)

<a id="tst-06"></a>

### TST-06 · Test the unpacked consumer boundary

`NOW` `I` Pack with lifecycle scripts disabled and unpack into a disposable directory. Check the client source is absent and all declared exports, commands, Cordis patch, parser, bridge and notices are files. Expose only runtime and peer dependencies at the consumer root. Run export help and load the three Node import paths. This replaced the former module-based package test.

**Inferred reason**  A developer checkout could satisfy imports using files or development dependencies absent from the distributed archive.

**Evidence**  [`tests/package-contents.test.ts:8-39`](tests/package-contents.test.ts#L8-L39) · [`package.json:11-39`](package.json#L11-L39) · [`package.json:93-96`](package.json#L93-L96) · [`U52`](#record-u52) · [`32117b9`](#git-32117b9) · [`33958b1`](#git-33958b1)

<a id="tst-07"></a>

### TST-07 · Test exact ranges and required failures

`NOW` `I` Test saved Markdown, positive and negative text projections, formatting boundaries and Unicode offset conversion. In a repeated-line fixture supply a controlled Tinymist anchor on the second line. Verify one point lookup and independently expected columns. Reject generated text, changed word boundaries and altered join or direction controls.

**Inferred reason**  Returning a plausible match somewhere else can be worse than returning no range. The stub isolates projection and cannot measure real PDF selection.

**Evidence**  [`tests/source-mapping.test.ts:12-117`](tests/source-mapping.test.ts#L12-L117) · [`src/typst-quote.ts:83-151`](src/typst-quote.ts#L83-L151) · [`MAP-10`](#map-10) · [`MAP-17`](#map-17)

<a id="tst-08"></a>

### TST-08 · Distinguish real tools from renderer substitutes

`NOW` `I` Check image-call parsing without a compiler. If Tinymist is installed, also compile a paper with same-named red and blue SVGs in separate directories. Check both hits, a stale revision, a miss and a later text quote. The PDB tests instead substitute the 3Dmol viewer and inspect bytes, style, empty data and teardown.

**Inferred reason**  Only the integration test exercises actual point resolution. Viewer method calls cannot prove pixels, GPU behavior or gesture quality.

**Evidence**  [`tests/source-mapping.test.ts:119-173`](tests/source-mapping.test.ts#L119-L173) · [`tests/pdb-viewer.test.tsx:23-59`](tests/pdb-viewer.test.tsx#L23-L59) · [`client/pdb.tsx`](client/pdb.tsx) · [`src/typst-preview.ts:341-364`](src/typst-preview.ts#L341-L364) · [`U52`](#record-u52)

<a id="tst-09"></a>

### TST-09 · Use disposable imports and interrupted writes

`NOW` `I` Exercise local import with isolated copies of bundled examples and synthetic data, including duplicates, missing or changed bytes, complete seeds and end boundaries, refusal of incomplete records and interrupted attachment. Check independent image extraction and onboarding behavior through their respective boundaries. Keep a real production conversation out of the fixture.

**Inferred reason**  Replaying a user’s archive would expose private history and make failure reproduction depend on live state. A rendered notice alone cannot test a transaction.

**Evidence**  [`tests/claude-images.test.ts:7-24`](tests/claude-images.test.ts#L7-L24) · [`tests/conversation-import.test.ts:100-183`](tests/conversation-import.test.ts#L100-L183) · [`tests/desktop-import-notice.test.tsx:21-79`](tests/desktop-import-notice.test.tsx#L21-L79) · [`tools/export-claude-science.mjs:10-39`](tools/export-claude-science.mjs#L10-L39) · [`docs/parity.md:22`](docs/parity.md#L22) · [`ARC-12`](#arc-12) · [`MIG-13`](#mig-13) · [`tests/conversation-import.test.ts:436-496`](tests/conversation-import.test.ts#L436-L496)

<a id="tst-10"></a>

### TST-10 · Exercise native interpolation and navigation

`NOW` `D` Test the prompt through the host interpolation boundary as well as the figure metadata and annotation parsers. Include malformed references and supported captured variants. Test navigation against foreground, background and historical events and deduplicate repeated exact-version references.

**Recorded basis**  A literal token can survive string inspection and still fail at host interpolation. Historical events or duplicated outputs can open extra tabs or repeat images.

**Evidence**  [`tests/figure-annotation.test.ts:13-257`](tests/figure-annotation.test.ts#L13-L257) · [`tests/research-navigation.test.ts:1-49`](tests/research-navigation.test.ts#L1-L49) · [`client/research-navigation.ts:1-53`](client/research-navigation.ts#L1-L53) · [`src/artifact-reference.ts:44-216`](src/artifact-reference.ts#L44-L216) · [`410390a`](#git-410390a) · [`U25`](#record-u25)

<a id="tst-11"></a>

### TST-11 · Separate Notebook route, kernel and replay tests

`NOW` `I` Use the route tests for host trust, payload validation, busy state, cancellation propagation and dispatch. Use kernel fixtures for real Python or R when configured. Check reuse, isolation, replacement and a recorded figure revision. The optional `DSH_ARTIFACT_TEST_PROJECT` refers to a prepared synthetic locked project.

**Inferred reason**  A successful mocked dispatch can fail before a real interpreter starts. A live variable is different from an archived output and from a clean replay.

**Evidence**  [`tests/kernel-tools.test.ts:14-107`](tests/kernel-tools.test.ts#L14-L107) · [`tests/kernel-tools.test.ts:150-318`](tests/kernel-tools.test.ts#L150-L318) · [`tests/notebook.test.ts:9-71`](tests/notebook.test.ts#L9-L71) · [`tools/jupyter-bridge.py:52-157`](tools/jupyter-bridge.py#L52-L157) · [`docs/parity.md:20`](docs/parity.md#L20) · [`U17`](#record-u17) · [`NBK-04`](#nbk-04)

<a id="tst-12"></a>

### TST-12 · Verify identity with real bytes

`NOW` `I` Exercise actual temporary files and stores. Reopen, branch from an older parent, publish concurrently, check same-name outputs across scopes and read back exact bytes. Test project ownership, visibility, version-specific metadata, read limits and archive extraction separately.

**Inferred reason**  A test comparing only generated names could miss a crossed session, a mutable old path, stale export or an overwritten parent.

**Evidence**  [`tests/project-artifacts.test.ts:9-92`](tests/project-artifacts.test.ts#L9-L92) · [`tests/research.test.ts:10-73`](tests/research.test.ts#L10-L73) · [`tests/research.test.ts:251-346`](tests/research.test.ts#L251-L346) · [`ART-09`](#art-09) · [`EXP-10`](#exp-10)

<a id="tst-13"></a>

### TST-13 · Keep provider substitutes explicit

`NOW` `I` The numeric suite independently constructs the values and archives. Reviewer suites test the dialog, capability registry and a controlled child result including invented quotes, invented evidence, historical citations and comparisons. Lookup tests supply controlled HTTP responses including an incorrect origin. None of these tests requires paid inference.

**Inferred reason**  The substitutes expose specific rejection paths reproducibly. Their results cannot verify an external provider, live account or billing path.

**Evidence**  [`tests/claim-review.test.ts:16-116`](tests/claim-review.test.ts#L16-L116) · [`tests/reviewer-dialog.test.tsx:1-64`](tests/reviewer-dialog.test.tsx#L1-L64) · [`tests/reviewer-settings.test.ts:4-22`](tests/reviewer-settings.test.ts#L4-L22) · [`tests/reviewer.test.ts:1-72`](tests/reviewer.test.ts#L1-L72) · [`tests/science-lookup.test.ts:12-27`](tests/science-lookup.test.ts#L12-L27) · [`9a86b94`](#git-9a86b94) · [`REV-12`](#rev-12)

<a id="tst-14"></a>

### TST-14 · Report pass and skip counts per build

`RUN` `D` The welcome ordering change recorded 102 passes and the existing-install offer then recorded 107. The Desktop library pass reported 121 passed and 5 skipped. Later provenance work recorded 132 passes. The subsequent Review cleanup reported 126 passed and 6 skipped. The 33 external metering tests belong to a separate project. These are historical results for different working states.

**Recorded basis**  Adding the counts or transferring a green result to a later tree would conceal conditional integration coverage. Verify the enabled fixtures before comparing totals.

**Evidence**  [`U13`](#record-u13) · [`U18`](#record-u18) · [`U19`](#record-u19) · [`U29`](#record-u29) · [`U31`](#record-u31) · [`U41`](#record-u41) · [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) · [`tests/source-mapping.test.ts:133-173`](tests/source-mapping.test.ts#L133-L173)

<a id="tst-15"></a>

### TST-15 · Prove isolation with a deliberately different later run

`RUN` `D` The automated Python test fits 6 points, then 5 in a child version. Slopes are 4.000 and 2.000 respectively. A separate same-name plot sees a temporary `later-only` 7.5 package. A later cell prints `UNRELATED LATER CELL`. Reopening the child retains its own code, output, captured lock files, interpreter and packages, excluding the added package and later cell. This test passed in the audited tree.

**Recorded basis**  The distinct later inventory and output expose accidental reuse of current state. The Desktop label edit kept 6 points in both versions and used a different marker. Its historical evidence cannot be replaced with this test.

**Evidence**  [`tests/kernel-tools.test.ts:12-36`](tests/kernel-tools.test.ts#L12-L36) · [`tests/kernel-tools.test.ts:241-318`](tests/kernel-tools.test.ts#L241-L318) · [`U52`](#record-u52) · [`PRV-09`](#prv-09) · [`PRV-10`](#prv-10)

<a id="tst-16"></a>

### TST-16 · Track conditional fixtures by the behavior each covers

`OPEN` `I` For the audited 127 passes and 5 skips, `DSH_KERNEL_TEST_PROJECT` did not enable the separate Python and R state and policy cases or cancellation and reset. `DSH_CONDA_TEST_ROOT` and `DSH_CONDA_TEST_R` did not enable the named Python and IRkernel cases. The figure fixture enabled its own test independently. No additional environments were installed.

**Inferred reason**  A real plot test is narrower than full kernel coverage. Its sandbox adapter records decisions and delegates to a test subprocess. It does not certify live DSH confinement or provider behavior.

**Evidence**  [`tests/kernel-tools.test.ts:12-13`](tests/kernel-tools.test.ts#L12-L13) · [`tests/kernel-tools.test.ts:37-107`](tests/kernel-tools.test.ts#L37-L107) · [`tests/kernel-tools.test.ts:150-192`](tests/kernel-tools.test.ts#L150-L192) · [`tests/kernel-tools.test.ts:241-318`](tests/kernel-tools.test.ts#L241-L318) · [`U52`](#record-u52) · [`TST-11`](#tst-11)

<a id="sec-rel"></a>

## 26. Continuous integration and release gates

[Contents](#coverage) · [中文版](decisions.zh.md#sec-rel)

<a id="rel-01"></a>

### REL-01 · Publish the repository and the scoped package

`RULE` `D` Distribute the standalone project through a public GitHub repository and a public npm package. The first 0.1.0 publication and checksum comparison were reported before the tag workflow. The audited manifest still says 0.1.0. Later work in the tree does not establish the contents of that release.

**Recorded basis**  Consumers needed a separately maintained dependency with inspectable code. An unchanged manifest version cannot identify the current source snapshot as a published tarball.

**Evidence**  [`package.json:73-76`](package.json#L73-L76) · [`package.json:90-92`](package.json#L90-L92) · [`.github/workflows/publish.yml`](.github/workflows/publish.yml) · [`cd62d15`](#git-cd62d15) · [`U01`](#record-u01) · [`U37`](#record-u37)

<a id="rel-02"></a>

### REL-02 · Exercise pull requests and main on Linux

`NOW` `I` Run the test workflow for pull requests and pushes to `main` on Ubuntu latest. Grant read-only contents access, use checkout and setup-node v6, disable checkout credential persistence, select Node 24 with npm caching, then run `npm ci`, pinned pre-commit 4.7.0 on all files and `npm test`.

**Inferred reason**  One clean dependency path covers the package build and checks without provider credentials. A single runner cannot exercise every OS, Desktop or host release.

**Evidence**  [`.github/workflows/test.yml`](.github/workflows/test.yml) · [`package-lock.json:1-10`](package-lock.json#L1-L10) · [`package.json:40-45`](package.json#L40-L45) · [`410390a`](#git-410390a) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rel-03"></a>

### REL-03 · Pin repository hygiene checks

`NOW` `I` Pin pre-commit-hooks v6.0.0 for merge markers, case collisions, links, executable and shebang agreement, private-key detection, JSON, YAML, TOML and mixed line endings with no automatic fix. Pin isolated Ruff v0.17.7 with the listed additional rules and actionlint v1.7.12.

**Inferred reason**  Script packaging, platform-sensitive names and release workflows need checks outside the TypeScript compiler. Failing on mixed endings preserves the original input for diagnosis.

**Evidence**  [`.pre-commit-config.yaml:1-25`](.pre-commit-config.yaml#L1-L25) · [`d4ca5bd`](#git-d4ca5bd)

<a id="rel-04"></a>

### REL-04 · Run type-aware checks across the project

`NOW` `I` The local hook always runs `npm run check` without filenames. Its first TypeScript pass emits Node files and declarations. Its second checks the whole project without emitting. Oxlint checks client, server, tests, tools and Vite config with type information, denies warnings and reports unused disables.

**Inferred reason**  A change in one package surface can break another. Unused locals, bad promises, import cycles, hook violations and weak assertions can escape a build of only the runtime.

**Evidence**  [`.pre-commit-config.yaml:26-33`](.pre-commit-config.yaml#L26-L33) · [`package.json:40-45`](package.json#L40-L45) · [`tsconfig.check.json`](tsconfig.check.json) · [`tsconfig.json`](tsconfig.json) · [`.oxlintrc.json:1-28`](.oxlintrc.json#L1-L28)

<a id="rel-05"></a>

### REL-05 · Keep existing lint exceptions bounded

`NOW` `?` Overrides scope mock typing to tests, conditional assertions and throw messages to named suites, and React immutability, effect updates, refs, default imports, string conversion and control-character regexes to listed files. No blanket opt-out is declared for the application.

**Reason**  The original rationale for every file-specific override was not recorded. The separate change policy forbids adding ignores merely to pass.

**Evidence**  [`.oxlintrc.json:29-37`](.oxlintrc.json#L29-L37) · [`AGENTS.md:8-9`](AGENTS.md#L8-L9)

<a id="rel-06"></a>

### REL-06 · Require a stable tag matching the manifest

`NOW` `D` Trigger the release job on `v*` pushes. Compare the entire tag to `v` plus the manifest version and require exactly three dot-separated numeric components. Fail before installation on mismatch, extra suffixes or prerelease labels. A branch push alone cannot publish.

**Recorded basis**  The release request tied publication to a versioned tag. Without the second check a stale manifest or a prerelease could be published as a stable release.

**Evidence**  [`.github/workflows/publish.yml:1-30`](.github/workflows/publish.yml#L1-L30) · [`package.json:1-4`](package.json#L1-L4) · [`cd62d15`](#git-cd62d15) · [`U01`](#record-u01)

<a id="rel-07"></a>

### REL-07 · Separate manual inspection from publication

`NOW` `I` Both release paths install with `npm ci`, run the pinned hooks and execute the suite. Manual dispatch skips the push-only tag check and performs `npm pack --dry-run --ignore-scripts`. Only a valid tag push can reach `npm publish --access public --ignore-scripts`. Prepare built the package during installation.

**Inferred reason**  Maintainers can inspect the file list without publishing. Suppressing lifecycle scripts at the last step avoids rebuilding the already tested bundle.

**Evidence**  [`.github/workflows/publish.yml:12-39`](.github/workflows/publish.yml#L12-L39) · [`package.json:40-45`](package.json#L40-L45) · [`tests/package-contents.test.ts:8-25`](tests/package-contents.test.ts#L8-L25)

<a id="rel-08"></a>

### REL-08 · Keep registry authorization external

`OPEN` `D` The release workflow requests read access to contents and permission to issue an identity token. It sets the npm registry and disables persisted checkout credentials. Trusted Publishing requires the registry to trust this workflow. The local history has no tag proving that setup or a successful automated publication.

**Recorded basis**  The chosen publishing flow avoids placing a long-lived registry token in the repository. A workflow definition alone cannot prove the external binding.

**Evidence**  [`.github/workflows/publish.yml:8-22`](.github/workflows/publish.yml#L8-L22) · [`.github/workflows/publish.yml:31-39`](.github/workflows/publish.yml#L31-L39) · [`cd62d15`](#git-cd62d15) · [`U37`](#record-u37)

<a id="rel-09"></a>

### REL-09 · Keep the manifest, lock and release tag synchronized

`RULE` `D` Set the same stable version in `package.json` and `package-lock.json` and use the corresponding version tag for the release commit. The workflow explicitly compares the tag with the manifest. The documented lockfile update is a release responsibility, with no separate lock-versus-tag comparison in that step.

**Recorded basis**  Consumers need a release identifier consistent with the dependency snapshot. An automatic manifest check covers only part of that responsibility.

**Evidence**  [`README.md:161-178`](README.md#L161-L178) · [`package-lock.json:1-10`](package-lock.json#L1-L10) · [`package.json:1-9`](package.json#L1-L9) · [`.github/workflows/publish.yml:23-39`](.github/workflows/publish.yml#L23-L39) · [`U01`](#record-u01) · [`REL-06`](#rel-06)

<a id="sec-dem"></a>

## 27. Operation-by-operation acceptance and recordings

[Contents](#coverage) · [中文版](decisions.zh.md#sec-dem)

<a id="dem-01"></a>

### DEM-01 · Use a paired operating protocol

`RULE` `D` Use standalone Claude Science first, then an isolated DSH target. Record version and fingerprint, OS, package set, applicable provider and permission mode, each action, expected and observed results, command status, events, screenshots and byte hashes. Repeat persistence claims after a cold restart. Use synthetic or public data and exclude login details and private conversations.

**Recorded basis**  Matching end states alone can conceal skipped steps. Restarts distinguish saved evidence from UI or kernel memory.

**Evidence**  [`docs/parity.md:3-15`](docs/parity.md#L3-L15) · [`ecef21d`](#git-ecef21d) · [`U04`](#record-u04) · [`U27`](#record-u27)

<a id="dem-02"></a>

### DEM-02 · Preserve the original parity vocabulary

`RULE` `D` For each side record `pending`, `inspected`, `observed`, `blocked` or `failed`. For the pair use `pass`, `native`, `gap`, `blocked` or `pending`. Reserve `native` for a matched operation using DSH alone. The register’s badges describe individual decisions. DSH-specific import, interval scheduling and numeric checks have separate evidence.

**Recorded basis**  One side can work while the other is blocked. Mixing extensions with the common behavior would inflate the comparison.

**Evidence**  [`docs/parity.md:5-15`](docs/parity.md#L5-L15) · [`docs/parity.md:55-60`](docs/parity.md#L55-L60)

<a id="dem-03"></a>

### DEM-03 · Keep fixtures reproducible and separate

`RULE` `D` Start with UTF-8 `counts.csv` containing `group,n\na,9\nb,9\n`, then change b to 10 under the same name. Keep PNG and SVG or PDF outputs plus hashes. Use a separate 20-versus-18 report, a supported and unsupported citation pair and one corrected finding. Test migration on a synthetic store with same-name versions, an old pin, missing file and duplicate import. Compare source contents before and after.

**Recorded basis**  Each input isolates a different failure. The later scatterplot and the five-observation Reviewer example cannot fill in these cases.

**Evidence**  [`docs/parity.md:17-22`](docs/parity.md#L17-L22) · [`tests/claim-review.test.ts:16-36`](tests/claim-review.test.ts#L16-L36) · [`tests/conversation-import.test.ts:167-230`](tests/conversation-import.test.ts#L167-L230)

<a id="dem-04"></a>

### DEM-04 · P01 · Installed Desktop

`OPEN` `D` Start the installed application, create and reopen a project, change a native setting and preview a file beside chat. Isolated DSH Web startup and later Desktop preview and restart observations cover parts of this. The complete paired installation and settings path remains open.

**Recorded basis**  The host owns startup, accounts and settings. A successful plugin preview covers only one stage.

**Evidence**  [`docs/parity.md:28`](docs/parity.md#L28) · [`docs/parity.md:3-13`](docs/parity.md#L3-L13) · [`U18`](#record-u18) · [`U19`](#record-u19)

<a id="dem-05"></a>

### DEM-05 · P02 · Projects and conversations

`OPEN` `D` On both sides use two projects and two conversations. Send, follow up, stop, rename and reopen. The reference reopened alpha, beta and alpha and did not save an unsent draft as a conversation. Opening DSH sessions was observed separately. Persisted selection and isolation still need a paired run.

**Recorded basis**  A reopened conversation must retain its own history and artifacts when projects switch.

**Evidence**  [`docs/parity.md:29`](docs/parity.md#L29) · [`docs/parity.md:64`](docs/parity.md#L64) · [`SCP-02`](#scp-02)

<a id="dem-06"></a>

### DEM-06 · P03 · Plan revisions

`OPEN` `D` Test native planning first. Approve a plan, change a requirement, reject a step and proceed. Verify the version and permission state attached to the output. The paired workflow is pending.

**Recorded basis**  A plan label or prompt rule alone cannot establish which revision governed the action.

**Evidence**  [`docs/parity.md:30`](docs/parity.md#L30) · [`docs/parity.md:64`](docs/parity.md#L64) · [`MOD-05`](#mod-05)

<a id="dem-07"></a>

### DEM-07 · P04 · Delegation and cancellation

`OPEN` `D` Use the host delegation UI for two tracks. Inspect progress and permissions, cancel one, retain a file from the other, try the supported side-chat actions and inspect results after cleanup. No complete paired observation is recorded.

**Recorded basis**  Correct isolation requires the cancelled track to stop independently and only retained outputs to survive.

**Evidence**  [`docs/parity.md:31`](docs/parity.md#L31) · [`docs/parity.md:64`](docs/parity.md#L64) · [`MOD-04`](#mod-04)

<a id="dem-08"></a>

### DEM-08 · E01 · Persistent kernels and shell

`OPEN` `D` Set 21 then double it in Python and R. Check a fresh session lacks the variable. Exercise shell, working directory, deliberate error, output and cancellation during bounded sleep. DSH has real IPython and IRkernel evidence. Full reference replay remains open.

**Recorded basis**  A saved cell is durable evidence while a variable depends on a live kernel. Both failure and cancellation need observable outcomes.

**Evidence**  [`docs/parity.md:20`](docs/parity.md#L20) · [`docs/parity.md:32`](docs/parity.md#L32) · [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) · [`U16`](#record-u16) · [`U17`](#record-u17) · [`KER-10`](#ker-10)

<a id="dem-09"></a>

### DEM-09 · E02 · Managed environment lifecycle

`GAP` `D` Compare starter packages, create a task environment with a harmless library, reuse it from a second session and inspect installed versions and locks. The standalone inventory was observed. Named micromamba fixtures exercised Python 3.12.16/IPython and R 4.5.3/IRkernel in DSH. Provisioning and the paired management UI remain missing.

**Recorded basis**  Selecting an existing prefix does not test installer behavior or isolation of transient additions.

**Evidence**  [`docs/parity.md:33`](docs/parity.md#L33) · [`docs/parity.md:65`](docs/parity.md#L65) · [`ENV-05`](#env-05) · [`ENV-10`](#env-10) · [`ENV-11`](#env-11)

<a id="dem-10"></a>

### DEM-10 · E03 · Installation admission

`OPEN` `D` Compare a Python wheel, a Conda dependency, CRAN and Bioconductor packages, rejection of an unsupported install and an authorized uv project. Check external folders remain unchanged. Internal mirrors and GPU scenarios require appropriate fixtures. Managed and session-local lifetimes still require shutdown tests.

**Recorded basis**  An ordinary local package import cannot prove mirror policy, device access or how long a package survives.

**Evidence**  [`docs/parity.md:34`](docs/parity.md#L34) · [`docs/parity.md:65`](docs/parity.md#L65) · [`ENV-11`](#env-11)

<a id="dem-11"></a>

### DEM-11 · E04 · Human-to-agent Notebook handoff

`OPEN` `D` Manually run two cells, let the agent read and change the variable, reopen and inspect the export. The reference exposed export and disabled it without recorded executions. DSH has seeded bilingual exports and separate live manual tests. An autonomous handoff on both sides remains unverified.

**Recorded basis**  A ZIP with plausible cells could have been seeded. Only an observed handoff tests live variable sharing.

**Evidence**  [`docs/parity.md:35`](docs/parity.md#L35) · [`docs/parity.md:20`](docs/parity.md#L20) · [`tests/notebook.test.ts`](tests/notebook.test.ts) · [`U19`](#record-u19) · [`NBK-08`](#nbk-08)

<a id="dem-12"></a>

### DEM-12 · A01 · Uploaded, working and saved files

`GAP` `D` Attach a synthetic input, generate PNG and CSV files, inspect the library before and after deliberate saving, change working bytes and reopen. Archive behavior and recorded kernel figures have evidence. Separate upload presentation and the complete cleanup comparison remain open.

**Recorded basis**  Automatic kernel output, a user upload and a mutable workspace file have different retention expectations.

**Evidence**  [`docs/parity.md:36`](docs/parity.md#L36) · [`docs/parity.md:55-60`](docs/parity.md#L55-L60) · [`ART-03`](#art-03) · [`U20`](#record-u20)

<a id="dem-13"></a>

### DEM-13 · A02 · File operations and context

`OPEN` `D` Both isolated interfaces renamed the PNG to `Parity figure.png` and retained its bytes. DSH Web also demonstrated filename search. They starred, hid, showed hidden, unhid and unstarred the series. Record opening from chat, zoom, full screen, search, copy link and return to context as separate assertions. No complete paired sequence covers them all.

**Recorded basis**  A name or visibility change must preserve old citations and the identity of the selected version.

**Evidence**  [`docs/parity.md:37`](docs/parity.md#L37) · [`tests/research.test.ts:251-298`](tests/research.test.ts#L251-L298) · [`U18`](#record-u18) · [`U39`](#record-u39)

<a id="dem-14"></a>

### DEM-14 · A03 · Restore without rewriting the past

`OPEN` `D` Both UIs navigated a preloaded v2 → v1 → v2 pair. All 6 downloads matched their fixture bytes. DSH Web restored a CSV v1 as v3 with the same bytes and v1 as parent. DSH later created real successive versions and reopened them. Test publication, comparison, an old chat citation, restore as a new version and restart in the same paired scenario.

**Recorded basis**  Restoring from v1 after v2 must preserve both originals. Navigation through preloaded files cannot test that write path.

**Evidence**  [`docs/parity.md:38`](docs/parity.md#L38) · [`tests/research.test.ts:321-346`](tests/research.test.ts#L321-L346) · [`ART-09`](#art-09) · [`ART-12`](#art-12) · [`U19`](#record-u19) · [`U39`](#record-u39)

<a id="dem-15"></a>

### DEM-15 · A04 · Pin, send and reopen

`OPEN` `D` Mark a point on the archived chart, inspect the draft and outgoing attachment, send, revise the source, redraw and open the old pin after v2. Individual reference captures and the DSH redraw exist. Exact attachment equivalence and the complete same-input reference loop remain unverified.

**Recorded basis**  A clean original, an overlay and a rendered preview can look alike while differing in bytes or identity. A version-switch clip omits the edit.

**Evidence**  [`docs/parity.md:39`](docs/parity.md#L39) · [`U07`](#record-u07) · [`U08`](#record-u08) · [`U10`](#record-u10) · [`U19`](#record-u19) · [`U27`](#record-u27) · [`REF-04`](#ref-04)

<a id="dem-16"></a>

### DEM-16 · A05 · Five provenance views

`OPEN` `D` Open Code, Execution Log, Messages, Environment and Review for a specific version. Compare downloads with the producing cells and distinguish reconstructed source from recorded execution. Both products’ five pages were actually opened on different synthetic examples. The matched same-input run, complete operation history and paired live Reviewer remain open.

**Recorded basis**  A reference screenshot and a target screenshot prove which pages were inspected. They cannot establish that the two systems processed identical evidence.

**Evidence**  [`docs/parity.md:40`](docs/parity.md#L40) · [`U19`](#record-u19) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U31`](#record-u31) · [`ART-11`](#art-11)

<a id="dem-17"></a>

### DEM-17 · A06 · Original bytes and bulk boundaries

`OPEN` `D` For a matched 85,195-byte PNG the SHA-256 was `652d66a8bcf6630499cf97d37eb2029d6f15f3f160158aac8e9917891043d0e5`. The DSH copy was preloaded. Both UIs defaulted hidden files off. A selected hidden latest PNG was observed in the DSH session ZIP. The project ZIP has an archive fixture but still needs a paired UI run. Keep older-version download, metadata, session JSON, removal and retention as distinct checks.

**Recorded basis**  A correct file hash verifies one file. It cannot certify a whole project, all history or cleanup after deletion.

**Evidence**  [`docs/parity.md:41`](docs/parity.md#L41) · [`tests/project-artifacts.test.ts:36-92`](tests/project-artifacts.test.ts#L36-L92) · [`docs/parity.md:71-73`](docs/parity.md#L71-L73) · [`U18`](#record-u18) · [`U19`](#record-u19) · [`U39`](#record-u39)

<a id="dem-18"></a>

### DEM-18 · V01 · Viewer-by-viewer comparisons

`OPEN` `D` Use sandbox fixtures for Markdown, HTML, PDF, CSV, TSV, Notebook, structure, alignment and track files. For each, record the actual renderer, navigation, zoom, read-only behavior and offered exports. DSH has partial format coverage. Manual comparison by type is pending.

**Recorded basis**  A recognized extension may show plain text, a preview or an interactive renderer. Each has a different acceptance test.

**Evidence**  [`docs/parity.md:42`](docs/parity.md#L42) · [`client/scientific-files.tsx`](client/scientific-files.tsx) · [`tests/pdb-viewer.test.tsx`](tests/pdb-viewer.test.tsx) · [`FIL-09`](#fil-09)

<a id="dem-19"></a>

### DEM-19 · V02 · Sketcher versus viewer

`GAP` `D` The reference inventory includes a Ketcher MCP App for KET, SMI, MOL, SDF and RXN. If implemented, reuse upstream Ketcher and avoid redistributing reference binaries. A paired benign draw, resize, save and reopen exercise is still outstanding.

**Recorded basis**  Rendering a structure proves no ability to edit and round-trip a sketch.

**Evidence**  [`docs/parity.md:43`](docs/parity.md#L43) · [`FIL-01`](#fil-01)

<a id="dem-20"></a>

### DEM-20 · R01 · Manual Reviewer

`OPEN` `D` With explicit approval, request an independent review and inspect the child, context, status, quotes and evidence for correct and incorrect claims. A subsequent ledgered DSH script run updates the old unverified entry. The direct Desktop-button route and paired live Claude Science request remain open.

**Recorded basis**  Opening Review, checking local numbers or calling a simulated upstream does not exercise independent inference on both sides.

**Evidence**  [`docs/parity.md:44`](docs/parity.md#L44) · [`U28`](#record-u28) · [`U29`](#record-u29) · [`U30`](#record-u30) · [`U31`](#record-u31)

<a id="dem-21"></a>

### DEM-21 · R02 · Explicit and task-driven review

`RULE` `D` The DSH-specific turn interval is retired. Ordinary turns do not automatically start a Review Session. An explicit request or task-based native delegation can run a review. Test that the explicit route uses one in-flight activation and that legacy settings do not re-enable scheduling.

**Recorded basis**  The user chose an explicit trigger rather than the reference runtime’s checkpoint cadence.

**Evidence**  [`docs/parity.md:45`](docs/parity.md#L45) · [`docs/parity.md:59`](docs/parity.md#L59) · [`src/reviewer-settings.ts:3-12`](src/reviewer-settings.ts#L3-L12) · [`tests/reviewer-settings.test.ts:18-22`](tests/reviewer-settings.test.ts#L18-L22)

<a id="dem-22"></a>

### DEM-22 · R03 · Corrections and unresolved findings

`GAP` `D` Inject a contradiction, fix one claim, leave another open and change the artifact version. Test interruption, budget and provider errors. DSH tests protect version binding. End-to-end agent feedback, repeated correction and disposition of prior findings remain incomplete.

**Recorded basis**  An older finding must neither certify a revised result nor disappear simply because the conversation continued.

**Evidence**  [`docs/parity.md:21`](docs/parity.md#L21) · [`docs/parity.md:46`](docs/parity.md#L46) · [`tests/reviewer.test.ts:8-72`](tests/reviewer.test.ts#L8-L72) · [`9a86b94`](#git-9a86b94) · [`U40`](#record-u40)

<a id="dem-23"></a>

### DEM-23 · S01 · Permission cases

`OPEN` `D` On synthetic paths, test allow, deny and ask for file, network, edit, rerun and delegated operations. Use native DSH permissions and record each decision. Keep the test profile isolated without broadening permissions. Per-operation comparison is pending.

**Recorded basis**  A successful operation under full access cannot prove behavior under an interactive or denied policy.

**Evidence**  [`docs/parity.md:47`](docs/parity.md#L47) · [`tests/kernel-tools.test.ts:22-31`](tests/kernel-tools.test.ts#L22-L31) · [`tests/kernel-tools.test.ts:123-135`](tests/kernel-tools.test.ts#L123-L135) · [`KER-03`](#ker-03)

<a id="dem-24"></a>

### DEM-24 · I01 · Connectors and skills

`OPEN` `D` The checklist records real DSH DOI, PMID and CID smoke checks. Exercise the reference connector list, scoped skill enable/disable, provider errors and add, edit and remove on a disposable MCP fixture. Credentials and the featured roster remain separate gaps.

**Recorded basis**  Public metadata lookups are a limited path. They exercise neither an organization’s connectors nor account authorization.

**Evidence**  [`docs/parity.md:48`](docs/parity.md#L48) · [`src/science-lookup.ts`](src/science-lookup.ts) · [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) · [`NET-01`](#net-01)

<a id="dem-25"></a>

### DEM-25 · I02 · Cloud import and export

`BLOCK` `D` Use a disposable authorized provider. Read or import, verify the destination before writing, then compare URI and bytes at both ends. A real transfer requires a designated test destination. No private research input is part of this test.

**Recorded basis**  Local download or a connector settings link cannot verify upload permissions or the object received.

**Evidence**  [`docs/parity.md:49`](docs/parity.md#L49) · [`NET-05`](#net-05)

<a id="dem-26"></a>

### DEM-26 · X01 · Remote host reconnect

`OPEN` `D` On an isolated host attach an authenticated browser or Desktop, share live Notebook state, disconnect and reconnect. Check that server-side state and saved bytes remain accessible with no fallback to local paths. The deployment route is documented. A complete remote run remains pending.

**Recorded basis**  An app reconnect and a kernel restart affect different parts of the session.

**Evidence**  [`docs/parity.md:50`](docs/parity.md#L50) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`NET-06`](#net-06)

<a id="dem-27"></a>

### DEM-27 · X02 · Remote compute jobs

`BLOCK` `D` On authorized Slurm and cloud fixtures submit harmless work, observe progress, retrieve outputs, cancel and inspect environment and accounting. Dedicated fixtures and cost approval are prerequisites. No scheduler round trip is established.

**Recorded basis**  A remote Web connection cannot show that a job was allocated, executed, billed or cancelled correctly.

**Evidence**  [`docs/parity.md:51`](docs/parity.md#L51) · [`docs/science-baseline.md:54-56`](docs/science-baseline.md#L54-L56) · [`NET-07`](#net-07) · [`U27`](#record-u27)

<a id="dem-28"></a>

### DEM-28 · O01 · Operational controls

`OPEN` `D` Record native version, startup, status, shutdown, data location, default configuration and failure paths. Isolated DSH startup was observed. Full path-by-path comparison is open. Keep the native updater and installer and omit a separate Science administration CLI.

**Recorded basis**  Matching a reference command name would add maintenance without testing the user’s actual operational need.

**Evidence**  [`docs/parity.md:52`](docs/parity.md#L52) · [`README.md:141-160`](README.md#L141-L160) · [`HST-01`](#hst-01)

<a id="dem-29"></a>

### DEM-29 · O02 · Service-backed settings

`BLOCK` `D` Inventory access, devices, network, usage, storage, organizational policy, licensing and migration. Identify a host equivalent or an external dependency per item. Reference documentation is available. Enterprise and account-service behavior requires authorized deployments.

**Recorded basis**  Local preferences cannot enforce or verify organization-wide policy.

**Evidence**  [`docs/parity.md:53`](docs/parity.md#L53) · [`SCP-02`](#scp-02)

<a id="dem-30"></a>

### DEM-30 · Reject the archive-only demo

`OLD` `D` Two early takes showed rename, version switching and download on the reference and DSH Web. A later 21-second Web clip used existing versions. A 17-second reference excerpt showed in-tab version switching and download. The Desktop comparison of two existing plots was also rejected as evidence of editing.

**Recorded basis**  These clips establish specific controls and bytes. None demonstrates how a researcher comments on a plot and obtains a changed result.

**Successors**  [`DEM-31`](#dem-31)

**Evidence**  [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`U51`](#record-u51)

<a id="dem-31"></a>

### DEM-31 · Record the same operations in both native products

`RULE` `D` Make two real recordings in the same checklist order, with matching synthetic inputs. Show a point comment, explicit send, source edit, recorded redraw, same-series comparison and the actual execution evidence. Prefer native DSH presentation. Pointer and keystroke emphasis, cuts and zoom may clarify the footage. Mark blockers and omissions explicitly.

**Recorded basis**  The reference defines the operation. DSH defines the interaction. Camera treatment cannot compensate for a missing operation or substitute a test panel for Desktop.

**Evidence**  [`docs/parity.md:9-15`](docs/parity.md#L9-L15) · [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`U51`](#record-u51)

<a id="dem-32"></a>

### DEM-32 · Keep recording acceptance open

`OPEN` `D` Separate the existing Files, provenance, native import, matched single download and Web recordings from a full pair. The prior Desktop screenshot set and replay package document individual steps. Do not mark the complete two-recording deliverable accepted on that evidence.

**Recorded basis**  Screenshots can confirm a state. Continuous footage of the same workflow is required to inspect transitions and spot missing actions.

**Evidence**  [`docs/parity.md:75-77`](docs/parity.md#L75-L77) · [`U19`](#record-u19) · [`U26`](#record-u26) · [`U27`](#record-u27) · [`U39`](#record-u39) · [`DEM-31`](#dem-31)

<a id="history"></a>

## Git history

Dates below use the commit dates in the repository. Resolve an abbreviated hash locally with `git show`. The removed package test is available as `32117b9:tests/package-contents.test.mjs`.

<a id="git-2373b3c"></a>

- [`2373b3c`](https://github.com/tcztzy/dsh-science/commit/2373b3c10d5a0a115e231eb40d0c33d1047fa796) · 2026-12-09 · Extract Typst PDF preview, source mapping, contracts, attribution and parser from the original integration.

  [`SCP-01`](#scp-01) · [`SCP-06`](#scp-06) · [`HST-09`](#hst-09) · [`PKG-01`](#pkg-01) · [`PKG-02`](#pkg-02) · [`DOC-12`](#doc-12)

<a id="git-32117b9"></a>

- [`32117b9`](https://github.com/tcztzy/dsh-science/commit/32117b959025874b9c1192a65fd2090ea7632ef7) · 2026-12-09 · Add mapping and package tests, including the former `tests/package-contents.test.mjs`.

  [`PKG-02`](#pkg-02) · [`TST-06`](#tst-06)

<a id="git-6cd871e"></a>

- [`6cd871e`](https://github.com/tcztzy/dsh-science/commit/6cd871e9f7ffb08c17d86fbf4d8fa9bdfc5cab1c) · 2026-12-09 · Introduce the standalone host plugin, Cordis patch, runtime subpath, process adapter and browser bundle.

  [`SCP-06`](#scp-06) · [`HST-01`](#hst-01) · [`HST-04`](#hst-04) · [`HST-09`](#hst-09) · [`HST-10`](#hst-10) · [`PKG-02`](#pkg-02) · [`PKG-04`](#pkg-04)

<a id="git-0c7675e"></a>

- [`0c7675e`](https://github.com/tcztzy/dsh-science/commit/0c7675ecf01a75c3c6626d85cde5a0d75e4a4f1f) · 2026-12-09 · Correct the deployment base used for Typst requests.

  [`HST-04`](#hst-04) · [`HST-11`](#hst-11)

<a id="git-cd62d15"></a>

- [`cd62d15`](https://github.com/tcztzy/dsh-science/commit/cd62d15a9bbbabe29a46fab639982a5d0b71ee63) · 2026-12-09 · Gate public npm publication on a matching release tag.

  [`REL-01`](#rel-01) · [`REL-06`](#rel-06) · [`REL-08`](#rel-08)

<a id="git-27beddc"></a>

- [`27beddc`](https://github.com/tcztzy/dsh-science/commit/27beddc4c4b829e570386709cc7bd4661480c548) · 2026-12-14 · Expand into Science Mode, kernels, artifacts, imports, previews, local checks, Reviewer and lookup.

  [`SCP-01`](#scp-01) · [`PKG-01`](#pkg-01) · [`DOC-07`](#doc-07) · [`DOC-09`](#doc-09) · [`DOC-11`](#doc-11) · [`DOC-12`](#doc-12) · [`REF-01`](#ref-01) · [`MIG-09`](#mig-09) · [`MIG-16`](#mig-16) · [`MIG-17`](#mig-17) · [`ARC-13`](#arc-13) · [`KER-05`](#ker-05) · [`ART-01`](#art-01) · [`ART-08`](#art-08) · [`ART-16`](#art-16) · [`ART-19`](#art-19)

<a id="git-ecef21d"></a>

- [`ecef21d`](https://github.com/tcztzy/dsh-science/commit/ecef21d45ca3b97893d9e38cadff3cc6ea8505ab) · 2026-12-14 · Separate parity evidence from native style validation and add the local visual audit contract.

  [`TST-01`](#tst-01) · [`DEM-01`](#dem-01)

<a id="git-410390a"></a>

- [`410390a`](https://github.com/tcztzy/dsh-science/commit/410390adda7299f5b780aaa0a61205f3f6abe19d) · 2026-12-14 · Exercise native prompt interpolation and Reviewer evidence in CI.

  [`MOD-08`](#mod-08) · [`REV-08`](#rev-08) · [`REV-09`](#rev-09) · [`REV-10`](#rev-10) · [`REV-11`](#rev-11) · [`TST-10`](#tst-10) · [`REL-02`](#rel-02)

<a id="git-9a86b94"></a>

- [`9a86b94`](https://github.com/tcztzy/dsh-science/commit/9a86b945ff6be190eeeccda68ad22e7829480584) · 2026-12-14 · Reject findings tied to another version. This is the tip of the local Reviewer tracking branch.

  [`REV-10`](#rev-10) · [`REV-11`](#rev-11) · [`REV-12`](#rev-12) · [`TST-13`](#tst-13) · [`DEM-22`](#dem-22)

<a id="git-e554840"></a>

- [`e554840`](https://github.com/tcztzy/dsh-science/commit/e554840423aab9ba4eda911ac8d892d844dfaab0) · 2026-12-15 · Adopt the new build toolchain and adapt PDF.js cleanup and Shiki theme selection.

  [`PKG-05`](#pkg-05) · [`MAP-06`](#map-06) · [`MAP-19`](#map-19)

<a id="git-745303b"></a>

- [`745303b`](https://github.com/tcztzy/dsh-science/commit/745303b5e715c4b888791b387f5a92aad2c5dcc4) · 2026-12-15 · Remove legacy GeePilot names and keep saved Typst quotes readable.

  [`SCP-06`](#scp-06) · [`HST-10`](#hst-10) · [`MAP-12`](#map-12)

<a id="git-33958b1"></a>

- [`33958b1`](https://github.com/tcztzy/dsh-science/commit/33958b186fe532d86ee88cbbaa6a044f31f7f3c4) · 2026-12-15 · Remove source-client exports. Move package checks from the old module to the TypeScript consumer test.

  [`PKG-02`](#pkg-02) · [`TST-06`](#tst-06)

<a id="git-d4ca5bd"></a>

- [`d4ca5bd`](https://github.com/tcztzy/dsh-science/commit/d4ca5bdcc8ee581a23c71fc832909193616823b4) · 2026-12-17 · Use UUIDs and the science root, add resumable imports, keep kernels for session lifetime, tighten references and engineering checks.

  [`REF-01`](#ref-01) · [`REF-10`](#ref-10) · [`MIG-01`](#mig-01) · [`MIG-09`](#mig-09) · [`MIG-16`](#mig-16) · [`MIG-17`](#mig-17) · [`ARC-12`](#arc-12) · [`ARC-13`](#arc-13) · [`KER-05`](#ker-05) · [`NBK-01`](#nbk-01) · [`ART-01`](#art-01) · [`ART-02`](#art-02) · [`ART-08`](#art-08) · [`ART-13`](#art-13) · [`ART-15`](#art-15) · [`ART-19`](#art-19) · [`ART-21`](#art-21) · [`ART-23`](#art-23) · [`LIB-01`](#lib-01) · [`EXP-01`](#exp-01) · [`EXP-06`](#exp-06) · [`EXP-10`](#exp-10) · [`EXP-11`](#exp-11) · [`PRV-01`](#prv-01) · [`REV-06`](#rev-06) · [`REV-07`](#rev-07) · [`REV-08`](#rev-08) · [`REV-09`](#rev-09) · [`CHK-08`](#chk-08) · [`CHK-09`](#chk-09) · [`GOV-01`](#gov-01) · [`REL-02`](#rel-02) · [`REL-03`](#rel-03)

<a id="task-records"></a>

## Dated task evidence

These dates distinguish requirements, run reports and local tree inspections. Times are UTC. A tree inspection date records when the object was read. It does not date the design or establish a release. To inspect a retained local object, use `git show <tree>:<path>`. Only technical conclusions are included. Private transcripts, local machine paths and personal details are excluded. Earlier acceptance applies only to the build exercised.

<a id="record-u01"></a>

- `U01` · 2026-12-09 · User instruction · Extract Typst as `@tcztzy/dsh-science`, let the consuming bundle declare it, publish the repository publicly and automate npm on tags.

<a id="record-u02"></a>

- `U02` · 2026-12-09 · User instruction · Use the native viewer model for PDB via 3Dmol. Keep programmatic Typst writes distinct from HTTP.

<a id="record-u03"></a>

- `U03` · 2026-12-13 · User instruction · Keep a minimum DSH version without a ceiling. Drop the separate plot tool and study Python and R in the reference.

<a id="record-u04"></a>

- `U04` · 2026-12-13 · User instruction · Aim for operational parity with standalone Claude Science via cscience, minimize changes to native DSH and prioritize a usable base over legacy assumptions.

<a id="record-u05"></a>

- `U05` · 2026-12-10 · Instruction and follow-up · Keep Typst coloring and copy in native DSH without host edits. An isolated window reportedly showed color with unchanged copied text. Keep the plugin independently visible.

<a id="record-u06"></a>

- `U06` · 2026-12-10 · Instruction and follow-up · Prioritize point comments and trace figures to scripts or originals. Inject provenance instructions in the plugin. The recorded scope excludes DVC and a separate insertion tool.

<a id="record-u07"></a>

- `U07` · 2026-12-10–11 · Instruction and follow-up · An early Annotate → Quote This and two marked variants reached an isolated DSH draft. Separate reference captures showed an `annotated_` overlay and changing first-attachment pixels under one version.

<a id="record-u08"></a>

- `U08` · 2026-12-11 · Acceptance report · Native Desktop 0.2.2-rc.5 Quote accepted selected text. Subsequent DSH tests used direct clicks in the sidebar and enlarged chat, and finally one clean image with separate coordinates. DSH Web reported byte-identical PNG and clean SVG conversion.

<a id="record-u09"></a>

- `U09` · 2026-12-11 · Instruction and follow-up · Compare an extra click with immediate comments. DSH Web reportedly passed repeated-text and cross-page Word selection. After the focus change the interactive retest was interrupted.

<a id="record-u10"></a>

- `U10` · 2026-12-13 · Instruction and follow-up · Recognize migrated references with exact versions and pins. Three reference captures and DSH Web rc.1 were reported checked. The first labeled original failed the saved hash and the next two matched.

<a id="record-u11"></a>

- `U11` · 2026-12-17 · User instruction · Remove the DSH-specific `dshv_` prefix from Claude-compatible version identifiers.

<a id="record-u12"></a>

- `U12` · 2026-12-18 · Instruction and follow-up · Switching existing versions was rejected as a substitute for sending a pin, editing code and generating a revision. Keep DSH's clickable chat thumbnail and remove the extra Open figure action.

<a id="record-u13"></a>

- `U13` · 2026-12-18 · Instruction and follow-up · Keep native welcome first. Existing installations should get an optional one-time offer only with visible unimported conversations. The ordering change had 102 passing tests. After the offer was added, 107 passed. Desktop was not restarted to observe the toast.

<a id="record-u14"></a>

- `U14` · 2026-12-17 · Instruction and follow-up · The session-prefix investigation first proposed compatibility readers. The user then requested bare UUIDs, `$DSH_HOME/science` and no legacy reads. A one-off fixture conversion was reported separately from the shipped code.

<a id="record-u15"></a>

- `U15` · 2026-12-17 · User instruction · Use an existing UUID implementation and general naming. Keep one-off scripts out of the repository. The Science Mode conversation rejected a new Notebook button below the composer.

<a id="record-u16"></a>

- `U16` · 2026-12-13 · Acceptance report · An early proposal used Pixi as the default for mixed projects. The recorded Web rc.1 implementation then used installed uv or Pixi Python and an exact uvr R, with native images and state in both languages.

<a id="record-u17"></a>

- `U17` · 2026-12-15–17 · Acceptance report · A five-minute idle restart lost Python variables. The later session-lifetime fix addressed a separate review finding about the 16-kernel limit and session disposal.

<a id="record-u18"></a>

- `U18` · 2026-12-18 04:54–05:13 · Acceptance report · Desktop inspection caught PNGs saved with .bin, manual Notebook rejection and blank Reviewer entry points. The follow-up observed two exact PNGs, project library, comparison, accessible settings and passage of the initial Desktop request check. Locked execution was still pending at that stage.

<a id="record-u19"></a>

- `U19` · 2026-12-18 · Acceptance report · The Desktop annotation and redraw report included 28 screenshots, a later Notebook marker, clean replay with a separate synthetic CSV and 132 passing tests. The subsequent five-page comparison delivered 48 original screenshots in `Provenance-evidence.zip` with `Claude-Science-and-DSH.pdf` and `DSH-before-and-details.pdf`. These predate the Review cleanup.

<a id="record-u20"></a>

- `U20` · 2026-12-18 04:37–04:44 · Instruction and follow-up · Review of the standalone Files footage superseded a proposal to collapse the session list into one row per series opening the latest version. The requested scope is a project library grouped by source, alongside distinct uploads and retention requirements.

<a id="record-u21"></a>

- `U21` · 2026-12-09 10:50–12-10 06:49 · Instruction and follow-up · The installation requirement evolved from a dependency started inside GeePilot to two enabled Desktop listings and one Science runtime. Desktop showed both plugins. The subsequent removal of duplicate consumer code was reported separately without a further Desktop restart.

<a id="record-u22"></a>

- `U22` · 2026-12-09 04:52–06:51 · Acceptance report · DSH recognized line fragments. A comma-delimited range in the fragment opened only the file. The PDF viewer exposed no public selection callback, worker or PDF.js instance in that host.

<a id="record-u23"></a>

- `U23` · 2026-12-10 06:49 · Acceptance report · The consumer’s earlier selection suite recorded 15 exact passes, 1 known limitation and 11 failures in 27 cases. Failures included right-to-left text and combining accents. This predates the current source tests.

<a id="record-u24"></a>

- `U24` · 2026-12-13 23:49 · Acceptance report · DSH Web 0.3.0-rc.1 delivered a review evidence archive that was downloaded and unpacked. Equal figures and F1 values came from two different logged thresholds. Checking a log could establish the recorded value only.

<a id="record-u25"></a>

- `U25` · 2026-12-14 08:21–14:40 · User instruction · Test the actual host path before review. Independently examine changes and the credibility of their tests. Prefer native delegation where available. Review should run in parallel with continued verification.

<a id="record-u26"></a>

- `U26` · 2026-12-17 10:50–12-18 01:52 · Instruction and follow-up · A 21-second Web sample used existing versions, source retrieval and a byte comparison. A 17-second excerpt of standalone Claude Science showed in-tab switching and download only. The requirement shifted the comparison to the actual operation inside the native product.

<a id="record-u27"></a>

- `U27` · 2026-12-18 06:29–07:14 · Instruction and follow-up · An initial comparison showed two existing versions and code in Desktop. It was rejected as annotation evidence. Match the reference action on real Desktop, remove the extra open button and require an actual remote round trip before recording a compute example.

<a id="record-u28"></a>

- `U28` · 2026-12-19 00:43–00:50 · Instruction and follow-up · The reference empty page said `No checks run yet.` An intermediate copy proposal gave way to `No reviews`, seen in DSH Desktop with a separate expandable local section. The first model attempt stopped before dispatch.

<a id="record-u29"></a>

- `U29` · 2026-12-19 02:04–02:09 · Acceptance report · The local checks heading and expander were removed from Review. The backend stayed. Build and 126 tests passed with 6 skipped. The daily Desktop was not restarted for that verification.

<a id="record-u30"></a>

- `U30` · 2026-12-19 02:26 · Acceptance report · One metered DSH review used the designated script. On the selected synthetic v2 the reviewer found five observations against a claim of seven and accepted slope 4.000. The ledger recorded USD 0.00062145. The Desktop button was not exercised by this request.

<a id="record-u31"></a>

- `U31` · 2026-12-19 02:45–03:03 · Instruction and follow-up · The external metering adapter accepted native Claude Science requests against a simulated upstream. Its 33 reported tests are outside this package. The paired live review on the same figure was still outstanding.

<a id="record-u32"></a>

- `U32` · 2026-12-09 05:37–05:54 · Instruction and follow-up · Match the visible plain text regardless of formatting, spacing or invisible controls. In an early PDF.js trial 17 of 24 selections mapped precisely, including the repeated word and reverse drag. The other 7 returned no range and retained the comment.

<a id="record-u33"></a>

- `U33` · 2026-12-09 06:33–06:56 · Acceptance report · The integration removed special right-to-left reordering and coordinate adjustments. The upstream rendering issue remained visible to the original tests. The dependency version and tests were left in place for that fix.

<a id="record-u34"></a>

- `U34` · 2026-12-09 07:36–07:54 · Acceptance report · The predecessor’s source pane highlighted the second repeated word and cleared that highlight on an ordinary line jump. A later check recorded default PDF Preview, the native Code view with source-only copy and removal of custom column highlighting.

<a id="record-u35"></a>

- `U35` · 2026-12-11 06:21–06:33 · Acceptance report · For Typst, selecting text directly opened the optional comment with focus left on the text for ⌘C. The report covered Escape and right-click dismissal. A real PDF trial moved a comment between repeated phrases and identified the second occurrence. Ordinary chat retained native Quote.

<a id="record-u36"></a>

- `U36` · 2026-12-11 11:47 · Acceptance report · A later proposal considered matching focus and image behavior in Word and Typst. It required a reliable image source before enabling the gesture. It also proposed using only the existing file for an early artifact instead of a separate store.

<a id="record-u37"></a>

- `U37` · 2026-12-09 10:41–11:43 · Instruction and follow-up · A proposed `dsh-ai4s` rename was dropped. The original scoped package was reported published at 0.1.0 with a matching checksum. Public repository visibility and a tag-triggered workflow followed. The last setup record still required registry-side publisher authorization.

<a id="record-u38"></a>

- `U38` · 2026-11-16 01:48–11-19 01:47 · Acceptance report · GeePilot reported a stale overwrite in a shared Notebook and a subsequent expected-content guard. Its integration was still incomplete. No source or tests from that separate project are counted as Science evidence.

<a id="record-u39"></a>

- `U39` · 2026-12-14 23:31–12-15 02:07 · Acceptance report · A pair of recordings used the same files and order for rename, version switching and byte-checked download. The DSH take used Web. The record reserves final acceptance for the complete same-operation Desktop pair and calls for pointer and key highlighting.

<a id="record-u40"></a>

- `U40` · 2026-12-14 08:42–14:40 · Acceptance report · An isolated Web host and adapter loaded, but the initial usage ledger could not account for that adapter. No model request was made in that trial. The separate same-series evidence fix was tested on the Reviewer branch.

<a id="record-u41"></a>

- `U41` · 2026-12-18 04:44–05:13 · Acceptance report · A reference Files recording showed uploads, a project library grouped by source and one card for two versions. The first DSH screen was a per-session version list. Later Desktop captures showed a project library, separate preview, comparison and correct PNG bytes. The gate reported 121 passes and 5 skips.

<a id="record-u42"></a>

- `U42` · 2026-12-18 08:11–09:01 · Acceptance report · In isolated Desktop 0.3.0-rc.4 an interactive local relay used the actual edit tool and recorded Python kernel. Synthetic scatterplot runs at 08:11:16 and 08:14:47 shared six observations. The later independent Notebook marker was `LATER_ONLY_6_POINTS_314`. This was a controlled workflow test.

<a id="record-u43"></a>

- `U43` · 2026-12-18 09:01–12:08 · Acceptance report · The five-page comparison opened standalone build `0.1.15-dev.20260701.t220242.shaaa553de` on a synthetic two-circle PNG and DSH Desktop on the separate scatterplot. The 0.1.76 walkthrough belongs to a different pass. Full and split views were captured. The reference displayed Python 3.11.18 with 115 packages and Operations. DSH showed Python 3.14.7 with 38 packages.

<a id="record-u44"></a>

- `U44` · 2026-12-18 · Instruction and follow-up · An earlier terminal-generated v3 lacked a producing log and environment. The acceptance requirement forbids reconstructing those as observed history. In a later controlled run, supplying the separate synthetic CSV allowed byte-identical replay of both scatterplot PNGs.

<a id="record-u45"></a>

- `U45` · 2026-12-09 00:12–02:00 · Acceptance report · An alternative live preview used a Tinymist web view with an SVG rendering and a browser text layer. Investigation reported different end coordinates for the same visually selected word. The intended workflow required precise selection-to-source mapping in a PDF.

<a id="record-u46"></a>

- `U46` · 2026-12-11 03:08–03:09 · Instruction and follow-up · Use the DSH sidebar to inspect documents and send feedback. Keep direct manuscript editing and accepting or rejecting revisions out of the Science viewer. Extra editor and sidebar dependencies were declined.

<a id="record-u47"></a>

- `U47` · 2026-12-11 04:39–04:41 · Acceptance report · A standalone `jubarte-docx` trial read comments and changes from a sample Word document. The input hash was unchanged. It was considered for a read-only view. No integration was reported.

<a id="record-u48"></a>

- `U48` · 2026-12-13 05:35–08:30 · Instruction and follow-up · The product discussion asked who owns research judgments. The proposed scope put traceability and version-specific comments first, with checkable discrepancies and independent objections available to the reader.

<a id="record-u49"></a>

- `U49` · 2026-12-13 04:13 · Acceptance report · An early kernel proposal kept language calls and in-chat figures, excluded an embedded JupyterLab and left shared manual state out of its acceptance criteria. Later requirements added a manual handoff.

<a id="record-u50"></a>

- `U50` · 2026-12-18 03:43–04:26 · User instruction · A second Desktop installation and apparently missing earlier conversations were questioned. The report alone establishes neither deletion nor a specific cause.

<a id="record-u51"></a>

- `U51` · 2026-12-18 01:48–01:52 · Instruction and follow-up · An early recording was rejected despite successful controls. The agreed division uses Claude Science for the operation, DSH for the interface and the camera reference only for presentation.

<a id="record-u52"></a>

- `U52` · 2026-12-19 06:58–07:00 · Acceptance report · Vitest 5.1.2 on Node 26.15.0 ran all 17 test files in the audited tree with a prepared synthetic `DSH_ARTIFACT_TEST_PROJECT`. Two runs each produced 127 passes and 5 conditional skips out of 132 cases. The verbose run confirmed the Python rerun and compiled Tinymist image lookup. No live product or paid model was used in this audit.

<a id="record-u53"></a>

- `U53` · 2026-12-19 · Local Git tree inspection · Tree `7ec2352416c7` includes a prospective executable in `package.json:38,93` and an offline conversion contract in `docs/science-baseline.md:35-50`. See `tools/migrate-archive.mjs:9-112` and `tests/migrate-archive.test.ts:31-91`. The tests cover restored references, mixed paths and failure before switching. Neither path occurs in the reachable commits. The converter was not run for this audit.

<a id="record-u54"></a>

- `U54` · 2026-12-19 · Local Git tree inspection · Compare `7ec2352416c7` at `src/artifact-reference.ts:40-58` with `f320ea9c0edf` at `src/artifact-reference.ts:41-70` and `tests/figure-annotation.test.ts:150-157`. The two trees show a hand-written pattern and Zod validation with a regression case for invalid variants.

<a id="record-u55"></a>

- `U55` · 2026-12-19 · Local Git tree inspection · Tree `1bab7d910612` at `src/notebook.ts:18-21` and `tests/notebook.test.ts:9-41` shows the mandatory same-origin browser header and the original cross-site, live-agent and busy-agent fixtures. The trusted Desktop forwarding case is in the current tests.

<a id="record-u56"></a>

- `U56` · 2026-12-19 · Local Git tree inspection · Tree `1bab7d910612` at `client/research.tsx:73-80,187-225,462-472` includes short identifiers in transcript links and chat buttons, an archive token fallback for Messages and a Review panel containing local checks. `src/research.ts:488-497` reads only the last 20 session review runs.

<a id="files"></a>

## File register

The file state is relative to the baseline commit. `=` means unchanged, `M` modified and `+` untracked. The fingerprint is the first 12 hexadecimal digits of the file SHA-256 at audit time. Each row links to the first direct decision in every chapter that cites the file. Additional decisions can be found by searching for the path.

| Path | State | SHA-256 | Decisions by chapter |
| --- | :---: | --- | --- |
| [`.agents/skills/style-validator/SKILL.md`](.agents/skills/style-validator/SKILL.md) | `=` | `f40d453809d1` | [`TST-01`](#tst-01) |
| [`.agents/skills/style-validator/scripts/check.py`](.agents/skills/style-validator/scripts/check.py) | `=` | `84a4df564695` | [`TST-01`](#tst-01) |
| [`.agents/skills/style-validator/scripts/contract.md`](.agents/skills/style-validator/scripts/contract.md) | `=` | `4f7e35af19e4` | [`TST-01`](#tst-01) |
| [`.codex/agents/reviewer.toml`](.codex/agents/reviewer.toml) | `=` | `21d05dc48889` | [`GOV-01`](#gov-01) |
| [`.github/workflows/publish.yml`](.github/workflows/publish.yml) | `=` | `ad6d7be6cc6f` | [`REL-01`](#rel-01) |
| [`.github/workflows/test.yml`](.github/workflows/test.yml) | `=` | `f7f49e7c2b8c` | [`GOV-06`](#gov-06) · [`TST-05`](#tst-05) · [`REL-02`](#rel-02) |
| [`.gitignore`](.gitignore) | `=` | `09e90a4b77f6` | [`PKG-03`](#pkg-03) |
| [`.oxlintrc.json`](.oxlintrc.json) | `=` | `a285109f601e` | [`REL-04`](#rel-04) |
| [`.pre-commit-config.yaml`](.pre-commit-config.yaml) | `=` | `63b7d21e86d6` | [`GOV-07`](#gov-07) · [`TST-05`](#tst-05) · [`REL-03`](#rel-03) |
| [`AGENTS.md`](AGENTS.md) | `=` | `1b370bfb1d8d` | [`SCP-05`](#scp-05) · [`GOV-01`](#gov-01) · [`REL-05`](#rel-05) |
| [`LICENSE-3Dmol`](LICENSE-3Dmol) | `=` | `830af40a578c` | [`PKG-08`](#pkg-08) |
| [`LICENSE-MIT`](LICENSE-MIT) | `=` | `19cd105f03b9` | [`PKG-08`](#pkg-08) |
| [`NOTICE`](NOTICE) | `=` | `8aa58d38c99f` | [`SCP-06`](#scp-06) · [`PKG-08`](#pkg-08) |
| [`README.md`](README.md) | `M` | `82f6f27fecc4` | [`SCP-01`](#scp-01) · [`HST-01`](#hst-01) · [`MOD-01`](#mod-01) · [`PKG-01`](#pkg-01) · [`FIL-01`](#fil-01) · [`TYP-08`](#typ-08) · [`MAP-01`](#map-01) · [`DOC-01`](#doc-01) · [`FIG-01`](#fig-01) · [`PIN-01`](#pin-01) · [`REF-04`](#ref-04) · [`MIG-04`](#mig-04) · [`ENV-01`](#env-01) · [`KER-01`](#ker-01) · [`NBK-01`](#nbk-01) · [`ART-03`](#art-03) · [`EXP-08`](#exp-08) · [`PRV-03`](#prv-03) · [`REV-14`](#rev-14) · [`REL-09`](#rel-09) · [`DEM-28`](#dem-28) |
| [`client/ArtifactLibrary.tsx`](client/ArtifactLibrary.tsx) | `+` | `b0d10d599bcd` | [`LIB-01`](#lib-01) · [`EXP-14`](#exp-14) · [`NET-08`](#net-08) |
| [`client/Import.tsx`](client/Import.tsx) | `M` | `76109c6a09c1` | [`MIG-01`](#mig-01) · [`LIB-17`](#lib-17) |
| [`client/Notebook.tsx`](client/Notebook.tsx) | `+` | `7c7ab44d8748` | [`FIL-08`](#fil-08) · [`NBK-03`](#nbk-03) |
| [`client/PdbFilePane.tsx`](client/PdbFilePane.tsx) | `=` | `9790a1e69820` | [`FIL-01`](#fil-01) |
| [`client/QuoteComment.tsx`](client/QuoteComment.tsx) | `=` | `718423a1ad45` | [`DOC-01`](#doc-01) |
| [`client/Reviewer.tsx`](client/Reviewer.tsx) | `M` | `a01906b2789b` | [`REV-03`](#rev-03) |
| [`client/TypstFilePane.tsx`](client/TypstFilePane.tsx) | `=` | `4696f073bc49` | [`PKG-05`](#pkg-05) · [`TYP-19`](#typ-19) · [`MAP-05`](#map-05) · [`DOC-01`](#doc-01) |
| [`client/artifact-open.ts`](client/artifact-open.ts) | `=` | `4b39df570f35` | [`PIN-05`](#pin-05) · [`REF-06`](#ref-06) |
| [`client/image-quote.ts`](client/image-quote.ts) | `M` | `6c6ea85e7b8e` | [`PIN-01`](#pin-01) · [`REF-02`](#ref-02) |
| [`client/image.tsx`](client/image.tsx) | `M` | `a20bdeb61394` | [`FIG-05`](#fig-05) · [`PIN-02`](#pin-02) · [`REF-05`](#ref-05) · [`LIB-14`](#lib-14) |
| [`client/index.tsx`](client/index.tsx) | `=` | `d832556ff119` | [`HST-03`](#hst-03) · [`MAP-01`](#map-01) · [`DOC-05`](#doc-05) |
| [`client/pdb.tsx`](client/pdb.tsx) | `=` | `28c088730b5d` | [`FIL-01`](#fil-01) · [`TST-08`](#tst-08) |
| [`client/plugin.ts`](client/plugin.ts) | `=` | `c6c3b60cb67c` | [`SCP-02`](#scp-02) · [`HST-03`](#hst-03) |
| [`client/research-navigation.ts`](client/research-navigation.ts) | `+` | `f64ed5548e0d` | [`REF-08`](#ref-08) · [`NBK-02`](#nbk-02) · [`TST-10`](#tst-10) |
| [`client/research.css`](client/research.css) | `M` | `95406cccf55f` | [`FIL-06`](#fil-06) · [`NBK-03`](#nbk-03) · [`LIB-05`](#lib-05) · [`PRV-13`](#prv-13) · [`REV-14`](#rev-14) |
| [`client/research.tsx`](client/research.tsx) | `M` | `cc978c410941` | [`REF-07`](#ref-07) · [`MIG-15`](#mig-15) · [`ARC-01`](#arc-01) · [`KER-12`](#ker-12) · [`NBK-01`](#nbk-01) · [`LIB-01`](#lib-01) · [`EXP-04`](#exp-04) · [`PRV-01`](#prv-01) · [`REV-05`](#rev-05) · [`NET-08`](#net-08) |
| [`client/scientific-files.tsx`](client/scientific-files.tsx) | `=` | `3f7d43b4d4a5` | [`FIL-04`](#fil-04) · [`DEM-18`](#dem-18) |
| [`client/typst-highlight.ts`](client/typst-highlight.ts) | `=` | `d84513694553` | [`PKG-05`](#pkg-05) · [`MAP-03`](#map-03) |
| [`client/typst-quote-link.ts`](client/typst-quote-link.ts) | `=` | `1e7d6c30f0b7` | [`MAP-12`](#map-12) |
| [`client/document-preview.css`](client/document-preview.css) | `=` | `70864a9e536a` | [`MAP-01`](#map-01) · [`DOC-01`](#doc-01) · [`PIN-03`](#pin-03) |
| [`client/word-quote.tsx`](client/word-quote.tsx) | `=` | `e6a9a651a8d0` | [`DOC-01`](#doc-01) |
| [`cordis.patch.yml`](cordis.patch.yml) | `M` | `21b40184ffd0` | [`SCP-02`](#scp-02) · [`HST-01`](#hst-01) · [`MOD-01`](#mod-01) |
| [`docs/decisions/typst-highlighting.md`](docs/decisions/typst-highlighting.md) | `=` | `f18127d65bca` | [`MAP-01`](#map-01) |
| [`docs/parity.md`](docs/parity.md) | `M` | `47b7972eb4c9` | [`SCP-03`](#scp-03) · [`HST-13`](#hst-13) · [`MOD-01`](#mod-01) · [`FIL-09`](#fil-09) · [`MIG-18`](#mig-18) · [`ENV-01`](#env-01) · [`NBK-06`](#nbk-06) · [`ART-03`](#art-03) · [`LIB-02`](#lib-02) · [`EXP-05`](#exp-05) · [`PRV-01`](#prv-01) · [`REV-01`](#rev-01) · [`CHK-11`](#chk-11) · [`NET-04`](#net-04) · [`TST-05`](#tst-05) · [`DEM-01`](#dem-01) |
| [`docs/review.md`](docs/review.md) | `=` | `132fba6d45c7` | [`REV-01`](#rev-01) · [`GOV-03`](#gov-03) |
| [`docs/science-baseline.md`](docs/science-baseline.md) | `M` | `9f18d933ea8f` | [`SCP-01`](#scp-01) · [`MOD-02`](#mod-02) · [`FIL-04`](#fil-04) · [`MIG-01`](#mig-01) · [`ARC-01`](#arc-01) · [`KER-03`](#ker-03) · [`ART-12`](#art-12) · [`EXP-08`](#exp-08) · [`CHK-01`](#chk-01) · [`NET-06`](#net-06) · [`DEM-26`](#dem-26) |
| [`package-lock.json`](package-lock.json) | `=` | `b8482a6f4cb9` | [`PKG-01`](#pkg-01) · [`REL-02`](#rel-02) |
| [`package.json`](package.json) | `=` | `7612c27c559a` | [`HST-01`](#hst-01) · [`PKG-01`](#pkg-01) · [`MAP-14`](#map-14) · [`DOC-13`](#doc-13) · [`FIG-04`](#fig-04) · [`ART-21`](#art-21) · [`TST-06`](#tst-06) · [`REL-01`](#rel-01) |
| [`src/artifact-reference.ts`](src/artifact-reference.ts) | `M` | `6a58c5cb56f1` | [`REF-01`](#ref-01) · [`MIG-09`](#mig-09) · [`ARC-12`](#arc-12) · [`ART-02`](#art-02) · [`LIB-09`](#lib-09) · [`EXP-05`](#exp-05) · [`TST-10`](#tst-10) |
| [`src/capsule.ts`](src/capsule.ts) | `=` | `88c36e17fbfb` | [`EXP-08`](#exp-08) · [`CHK-06`](#chk-06) |
| [`src/claim-review.ts`](src/claim-review.ts) | `=` | `7d4d78245ca8` | [`SCP-07`](#scp-07) · [`REF-10`](#ref-10) · [`CHK-01`](#chk-01) |
| [`src/claude-images.ts`](src/claude-images.ts) | `+` | `234e56cb36f2` | [`ARC-06`](#arc-06) |
| [`src/claude-import.ts`](src/claude-import.ts) | `M` | `0345e095facb` | [`MIG-06`](#mig-06) · [`ARC-01`](#arc-01) |
| [`src/contracts.ts`](src/contracts.ts) | `=` | `ae31d2f2e72a` | [`HST-08`](#hst-08) · [`TYP-01`](#typ-01) |
| [`src/conversation-import.ts`](src/conversation-import.ts) | `M` | `aa7a2a3897bd` | [`HST-12`](#hst-12) · [`REF-10`](#ref-10) · [`MIG-03`](#mig-03) · [`ARC-03`](#arc-03) · [`ART-23`](#art-23) |
| [`src/delimited.ts`](src/delimited.ts) | `=` | `6c1ea5545b2f` | [`FIL-05`](#fil-05) · [`CHK-04`](#chk-04) |
| [`src/errors.ts`](src/errors.ts) | `=` | `a3f31d6ea636` | [`TYP-02`](#typ-02) |
| [`src/figure-source.ts`](src/figure-source.ts) | `=` | `17aac8bdde50` | [`FIG-02`](#fig-02) |
| [`src/http.ts`](src/http.ts) | `=` | `99fe7dd474e6` | [`HST-06`](#hst-06) · [`TYP-02`](#typ-02) · [`MAP-05`](#map-05) |
| [`src/index.ts`](src/index.ts) | `=` | `7ab8259a669b` | [`HST-08`](#hst-08) · [`TYP-03`](#typ-03) |
| [`src/kernel-tools.ts`](src/kernel-tools.ts) | `M` | `ff2a4ec1ad2f` | [`REF-08`](#ref-08) · [`ENV-01`](#env-01) · [`KER-02`](#ker-02) · [`NBK-05`](#nbk-05) · [`ART-03`](#art-03) · [`PRV-06`](#prv-06) · [`NET-06`](#net-06) |
| [`src/notebook.ts`](src/notebook.ts) | `+` | `0bd6ec3f8b20` | [`NBK-04`](#nbk-04) |
| [`src/plugin.ts`](src/plugin.ts) | `M` | `1e381876851b` | [`HST-02`](#hst-02) · [`MOD-07`](#mod-07) · [`TYP-01`](#typ-01) · [`FIG-01`](#fig-01) · [`REF-09`](#ref-09) · [`MIG-07`](#mig-07) · [`NBK-04`](#nbk-04) · [`ART-18`](#art-18) · [`LIB-03`](#lib-03) · [`EXP-14`](#exp-14) · [`PRV-15`](#prv-15) · [`REV-02`](#rev-02) · [`NET-04`](#net-04) |
| [`src/process-runner.ts`](src/process-runner.ts) | `=` | `9c2fad5ee5e3` | [`TYP-04`](#typ-04) |
| [`src/project-artifacts.ts`](src/project-artifacts.ts) | `+` | `1100041e8ba8` | [`ART-18`](#art-18) · [`LIB-03`](#lib-03) · [`EXP-10`](#exp-10) |
| [`src/research-tools.ts`](src/research-tools.ts) | `M` | `1fbcc2647da3` | [`MOD-09`](#mod-09) · [`FIG-05`](#fig-05) · [`REF-08`](#ref-08) · [`ARC-11`](#arc-11) · [`ART-03`](#art-03) · [`REV-14`](#rev-14) · [`CHK-07`](#chk-07) |
| [`src/research.ts`](src/research.ts) | `M` | `64dc725ac6d3` | [`MIG-12`](#mig-12) · [`ARC-05`](#arc-05) · [`ENV-05`](#env-05) · [`KER-11`](#ker-11) · [`NBK-07`](#nbk-07) · [`ART-01`](#art-01) · [`LIB-14`](#lib-14) · [`EXP-01`](#exp-01) · [`PRV-02`](#prv-02) · [`REV-02`](#rev-02) · [`CHK-07`](#chk-07) |
| [`src/reviewer-settings.ts`](src/reviewer-settings.ts) | `=` | `753df2b2183d` | [`REV-01`](#rev-01) · [`DEM-21`](#dem-21) |
| [`src/reviewer.ts`](src/reviewer.ts) | `M` | `6bb228ba868a` | [`MOD-04`](#mod-04) · [`PRV-05`](#prv-05) · [`REV-06`](#rev-06) |
| [`src/science-lookup.ts`](src/science-lookup.ts) | `=` | `5381ff42fdfd` | [`NET-01`](#net-01) · [`DEM-24`](#dem-24) |
| [`src/subprocess.ts`](src/subprocess.ts) | `=` | `92a64a935440` | [`TYP-04`](#typ-04) |
| [`src/tinymist-preview.ts`](src/tinymist-preview.ts) | `=` | `63c768d7b954` | [`TYP-05`](#typ-05) · [`MAP-09`](#map-09) |
| [`src/typst-preview.ts`](src/typst-preview.ts) | `=` | `7ebf1356cac3` | [`TYP-01`](#typ-01) · [`MAP-09`](#map-09) · [`TST-08`](#tst-08) |
| [`src/typst-quote.ts`](src/typst-quote.ts) | `=` | `47852494c31c` | [`MAP-09`](#map-09) · [`TST-07`](#tst-07) |
| [`tests/claim-review.test.ts`](tests/claim-review.test.ts) | `=` | `46189f6b8dd3` | [`FIL-05`](#fil-05) · [`EXP-04`](#exp-04) · [`CHK-01`](#chk-01) · [`TST-13`](#tst-13) · [`DEM-03`](#dem-03) |
| [`tests/claude-images.test.ts`](tests/claude-images.test.ts) | `+` | `06d00f470f5a` | [`ARC-06`](#arc-06) · [`TST-09`](#tst-09) |
| [`tests/conversation-import.test.ts`](tests/conversation-import.test.ts) | `M` | `df42d08e8fde` | [`MIG-03`](#mig-03) · [`ARC-02`](#arc-02) · [`ART-05`](#art-05) · [`TST-09`](#tst-09) · [`DEM-03`](#dem-03) |
| [`tests/desktop-import-notice.test.tsx`](tests/desktop-import-notice.test.tsx) | `+` | `0afebd900f00` | [`MIG-02`](#mig-02) · [`TST-09`](#tst-09) |
| [`tests/figure-annotation.test.ts`](tests/figure-annotation.test.ts) | `M` | `6d550b896a9b` | [`HST-07`](#hst-07) · [`MOD-07`](#mod-07) · [`FIG-01`](#fig-01) · [`PIN-03`](#pin-03) · [`REF-01`](#ref-01) · [`TST-10`](#tst-10) |
| [`tests/kernel-tools.test.ts`](tests/kernel-tools.test.ts) | `M` | `874fafd906c1` | [`ENV-02`](#env-02) · [`KER-02`](#ker-02) · [`NBK-08`](#nbk-08) · [`ART-06`](#art-06) · [`EXP-05`](#exp-05) · [`PRV-03`](#prv-03) · [`NET-06`](#net-06) · [`TST-11`](#tst-11) · [`DEM-08`](#dem-08) |
| [`tests/notebook.test.ts`](tests/notebook.test.ts) | `+` | `dbefb28fc663` | [`NBK-04`](#nbk-04) · [`TST-11`](#tst-11) · [`DEM-11`](#dem-11) |
| [`tests/package-contents.test.ts`](tests/package-contents.test.ts) | `=` | `d753c67e303a` | [`PKG-02`](#pkg-02) · [`ARC-09`](#arc-09) · [`TST-06`](#tst-06) · [`REL-07`](#rel-07) |
| [`tests/pdb-viewer.test.tsx`](tests/pdb-viewer.test.tsx) | `=` | `32c8978c38c5` | [`FIL-02`](#fil-02) · [`TST-08`](#tst-08) · [`DEM-18`](#dem-18) |
| [`tests/project-artifacts.test.ts`](tests/project-artifacts.test.ts) | `+` | `4789146dacec` | [`ART-07`](#art-07) · [`LIB-03`](#lib-03) · [`EXP-01`](#exp-01) · [`TST-12`](#tst-12) · [`DEM-17`](#dem-17) |
| [`tests/research-navigation.test.ts`](tests/research-navigation.test.ts) | `+` | `b3f7bb7df5d7` | [`REF-08`](#ref-08) · [`NBK-02`](#nbk-02) · [`TST-10`](#tst-10) |
| [`tests/research.test.ts`](tests/research.test.ts) | `M` | `f4b2fa52e624` | [`ARC-10`](#arc-10) · [`ART-02`](#art-02) · [`EXP-01`](#exp-01) · [`PRV-02`](#prv-02) · [`REV-21`](#rev-21) · [`CHK-07`](#chk-07) · [`TST-12`](#tst-12) · [`DEM-13`](#dem-13) |
| [`tests/reviewer-dialog.test.tsx`](tests/reviewer-dialog.test.tsx) | `+` | `7c2e485310f4` | [`REV-05`](#rev-05) · [`TST-13`](#tst-13) |
| [`tests/reviewer-settings.test.ts`](tests/reviewer-settings.test.ts) | `=` | `22ec0de73c27` | [`REV-02`](#rev-02) · [`TST-13`](#tst-13) · [`DEM-21`](#dem-21) |
| [`tests/reviewer.test.ts`](tests/reviewer.test.ts) | `M` | `aa80097ce6a4` | [`PRV-07`](#prv-07) · [`REV-06`](#rev-06) · [`TST-13`](#tst-13) · [`DEM-22`](#dem-22) |
| [`tests/science-lookup.test.ts`](tests/science-lookup.test.ts) | `=` | `3e2000793709` | [`NET-01`](#net-01) · [`TST-13`](#tst-13) · [`DEM-24`](#dem-24) |
| [`tests/source-mapping.test.ts`](tests/source-mapping.test.ts) | `=` | `99bc58df5386` | [`TYP-10`](#typ-10) · [`MAP-09`](#map-09) · [`TST-07`](#tst-07) |
| [`tools/export-claude-science.mjs`](tools/export-claude-science.mjs) | `=` | `bb21a675e421` | [`PKG-07`](#pkg-07) · [`ARC-09`](#arc-09) · [`TST-09`](#tst-09) |
| [`tools/figure-source.mjs`](tools/figure-source.mjs) | `=` | `872ca566a3af` | [`PKG-07`](#pkg-07) · [`FIG-04`](#fig-04) |
| [`tools/jupyter-bridge.py`](tools/jupyter-bridge.py) | `M` | `8c8b36d4b9d9` | [`PKG-07`](#pkg-07) · [`ENV-03`](#env-03) · [`KER-01`](#ker-01) · [`PRV-06`](#prv-06) · [`TST-11`](#tst-11) |
| [`tsconfig.check.json`](tsconfig.check.json) | `=` | `82a0f2834e93` | [`PKG-03`](#pkg-03) · [`REL-04`](#rel-04) |
| [`tsconfig.json`](tsconfig.json) | `=` | `7c6df04892b9` | [`PKG-03`](#pkg-03) · [`REL-04`](#rel-04) |
| [`vendor/typst-syntax/LICENSE-LibrePaper`](vendor/typst-syntax/LICENSE-LibrePaper) | `=` | `24e8fce6a0af` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/LICENSE-Typst`](vendor/typst-syntax/LICENSE-Typst) | `=` | `62c7a1e35f56` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/NOTICE-Typst`](vendor/typst-syntax/NOTICE-Typst) | `=` | `177824477754` | [`PKG-09`](#pkg-09) |
| [`vendor/typst-syntax/README.md`](vendor/typst-syntax/README.md) | `=` | `106b964fbce7` | [`PKG-09`](#pkg-09) · [`MAP-09`](#map-09) |
| [`vendor/typst-syntax/typst-syntax.wasm`](vendor/typst-syntax/typst-syntax.wasm) | `=` | `e38318d48a8d` | [`PKG-09`](#pkg-09) |
| [`vite.config.ts`](vite.config.ts) | `=` | `e032b1fb4959` | [`PKG-04`](#pkg-04) |
