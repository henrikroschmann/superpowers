# Threat model (initial)
Assets: source, credentials, project policy, evidence, session transcripts, memory, approval records. Actors: untrusted repository content, malicious dependency/tool output, compromised agent, accidental disclosure, concurrent workers. Boundaries: host model/tool execution, local filesystem/process, trusted CI, optional external providers.
| Threat | Proposed mitigation | Residual risk |
|---|---|---|
| Prompt injection in repo/logs/memory | treat as data; allowlisted structured fields; no auto-execution | model may still follow malicious text |
| Agent fabricates PASS | trusted runner, subject/policy binding, negative tests | unrestricted local agent can bypass or tamper |
| Unsafe command policy | authorized argv registry, no implicit shell, sandbox/least privilege | allowed commands can still execute project code |
| Stale evidence | subject/tree and policy digests, environment identity | external dependency changes |
| Secret or IP disclosure | local-first, redaction, retention, no default new egress | host/model/OS may transmit independently |
| Memory poisoning | evidence provenance, scope, expiry and human promotion | plausible but wrong observations |
| Supply chain | pin dependencies, inspect updates, maintain license notices | compromised upstream |
| State races | atomic writes, unique run IDs, conflict detection | cross-host concurrency untested |
Inherited network behavior: upstream README documents optional visual companion logo telemetry and SUPERPOWERS_DISABLE_TELEMETRY; server.cjs contains telemetry disable handling. Disable in evaluation and verify actual egress under controlled conditions. Not a complete egress audit. Never install on employer systems without authorization.
Security exit criteria: enumerate host privileges and egress, exercise malicious inputs/forged evidence, document advisory vs enforced boundaries. No security certification from static inspection.
