# Optional project intelligence provider
Cortex v0.1.6 advertises repository analysis, graph impact, tiered context, capability-gated packs, proposal verification, review packets and approved memory. Its README explicitly excludes full tool enforcement, signed review identity and production merge gates. These are source/documentation observations, not runtime certification.
Ownership: Superpowers owns methodology and task ledger; Cortex owns its graph, context and memory; Next owns risk policy, evidence validation and trusted completion. No second graph, memory database or scheduler.
Proposed adapter operations (Next names, not claims about existing Cortex API):
- describe(): version, supported operations and trust level
- context(request): scoped references, subject digest, token estimate, provenance, omissions
- impact(request): affected resources, edges, confidence/coverage, unknowns
- verification(request): check artifacts and producer identity; never equate provider success with trusted PASS
- proposeObservation(request): candidate only, no automatic approval
Each request carries repository scope, subject identity, authorized capability and budget. Responses must be schema-validated, bounded and treated as untrusted data. No automatic provider discovery, downloads, shell commands or network egress. User configures an installed local provider explicitly. Missing optional provider degrades to vanilla workflow; missing mandatory evidence blocks completion.
First spike: read-only context and impact for planning in disposable synthetic repo; compare to vanilla. Then map proposal verification artifacts to ADR-0003, checking freshness, check identity and trust. Use local CLI or MCP only after actual interface tests. No production hooks changed.
Cortex archive package manifest identifies v0.1.6; root license not established. Do not copy code or publish private metadata. Obtain explicit distribution permission before any vendoring. Inspect dependencies and prevent automatic RepoMix download; test offline mode separately.
