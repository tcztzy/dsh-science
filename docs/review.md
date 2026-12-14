# Review
Use one isolated Reviewer implementation, with separate test and change reviews.
Each review is read-only and bound to the exact commit, original requirements,
diff, and execution evidence. Do not give it the implementer's conclusions.

- **Tests:** Is each expected result independent of the implementation? Does the
  unmodified test fail against a meaningful broken variant for the right reason?
  Execute production code; replace only the external edge needed to control the
  scenario. Name the boundary and do not count a stubbed provider as a live run.
- **Change:** Does it meet the original requirements? What is the smallest
  sufficient change using native DSH? Cite the available native API and explain
  unnecessary changes or effects on existing behavior.

Run deterministic checks in GitHub Actions without provider credentials.
Model reviews must use the configured external review executor and cost ledger;
an absent, denied, or failed review is not an approval. The reviewer must not
modify code, tests, or the check reporting its conclusion. A later commit
requires fresh checks. Keep paid review separate from untrusted PR execution.
