# Pragmatic minimalism

Use as little code as possible while meeting the stated requirements and preserving existing behavior and readability. Apply the same principle to tests, configuration, and dependencies. Never cut lines by cramming code together, removing necessary checks, or weakening tests.

- Every implementation must map to a decision in `decisions.md` and `decisions.zh.md`. Present proposed new or changed decision entries to the user for approval before recording them or implementing the change. If existing code has no corresponding decision, propose removal or a decision for user approval; do not delete it or retroactively justify it without approval.
- Before making changes, check actual callers, data formats, and observable behavior. Reproduce bugs before fixing them. If you cannot reproduce a bug, describe the evidence and what remains uncertain.
- First look for code you can delete, inline, or reuse. Prefer the standard library and existing dependencies. Explain the specific problem that justifies each new abstraction, dependency, compatibility branch, or piece of persistent state.
- Validate input once at the boundary. Let errors propagate. Catch them only when the recovery behavior is defined. When changing an interface, update its callers in the same change and verify that existing data remains readable.
- Be able to name the failure each test would catch. Use real inputs and determine expected results independently of the code under test. Add a dedicated error-path test only for an explicit interface contract, a reproducible failure, or a concrete risk to data safety. Avoid computing expected values with the function under test.
- Before handing off, review the diff and remove unrelated changes. Run `pre-commit run --all-files` and the relevant tests. Report skipped checks and unverified behavior. Never weaken assertions, add ignore rules, or skip tests just to make checks pass.
- When you need a review before committing, explicitly ask `reviewer` to inspect the staged diff or the diff against a specified branch. Verify each finding and fix only issues supported by evidence.
