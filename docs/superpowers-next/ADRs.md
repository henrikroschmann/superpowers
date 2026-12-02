# Proposed architecture decisions
All decisions are proposals pending owner review.
## ADR-0001 — Upstream strategy
Context: existing fork and mature host adapters. Decision: keep main upstream-compatible; isolate research and later extension code. Prefer composition, minimal patch if required, never upstream fork-specific PR. Alternatives: permanent core rewrite or separate plugin immediately. Consequence: sync conflicts still possible; validate extension seam in spike. Revisit if no reliable seam exists.
## ADR-0002 — Policy and risk
Decision: versioned project policy, explicit precedence (trusted organization/repository policy above task preferences), deny weakening mandatory checks by model. Four profiles; escalate for uncertainty or new risk, downgrade only with authorization. Alternatives: prompt-only or mandatory universal process; rejected for weak enforcement or overhead. Schema/parser and trust-root choice deferred. Validate against malformed policy and unauthorized override.
## ADR-0003 — Evidence contract
Decision: machine-readable records with schema version, run ID, task ID, repository identity, base and subject digest, policy digest, check ID, exact argv, environment fingerprint, exit status, timestamps, artifact digest/reference and producer. State PASS/FAIL/BLOCKED/STALE; verify all required checks, reject missing or stale records. Trusted runner/CI needed for adversarial trust; git SHA alone insufficient for dirty trees. Alternative: reuse plain ledger as full evidence; insufficient for policy verification. Reuse ledger as execution state and link evidence, do not overwrite its semantics.
## ADR-0004 — Memory boundaries
Decision: local structured append-only observations first; scope by repo, evidence and applicability, confidence as metadata not proof. Retention/redaction and human promotion; no automatic ingestion of secrets or governing-rule edits. Provider abstraction only after use cases validated. Alternative: mandatory vector database or external provider rejected for M1.
## ADR-0005 — Enforceability tiers
Decision: advisory host adapter vs enforced trusted completion/CI gate must be explicitly distinguished. No claim of universal interception. Test bypass routes before describing enforcement. Revisit after host capability experiments.
