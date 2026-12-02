# Capability gaps
Static assessment at pinned baseline; absence of a general capability is a hypothesis, not exhaustive proof.

| Capability | Existing evidence | Proposed delta | Decision |
|---|---|---|---|
| Risk profiles | writing-plans proportionality, inline vs subagent choice | explicit risk policy and escalation | extend |
| Architecture | writing-plans interfaces and review focus | executable project-defined fitness checks | extend |
| Verification | task-done exit status, verification skill | required check registry, subject freshness, evidence validation | wrap/reuse |
| Planning | task contracts, parallel dispatch, preflight | dependency graph only if existing plan is insufficient | defer |
| Review | fresh task/final reviewer, review-package | blinded claim challenge, independent acceptance oracle | extend later |
| Memory | progress.md, diagnostics, plan outcomes | durable scoped observations, provenance and expiry | extend later |
| Context | isolated subagents, bootstrap caching/compaction | measured token budgets and retrieval | extend later |
| Learning | writing-skills evaluations | reviewed proposals, eval regression gate, rollback | extend later |

References are mapped in architecture.md. External inspiration (not audited dependencies): ECC instincts, Hindsight experiential memory, OpenViking context hierarchy, Beads dependency state, OpenSpec change contracts, Context Mode tool-output reduction. Candidate tools: ArchUnitNET, Stryker.NET, FsCheck, OPA, Promptfoo, OpenTelemetry. Adopt patterns first; verify license, data flow and benchmark utility before integration.
