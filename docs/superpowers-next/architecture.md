# Architecture baseline and target (arc42-inspired)
## Context and scope
Developer and host coding agent remain responsible for intent and execution. Next is a proposed policy/assurance layer, not a sandbox or replacement agent. Baseline sources are relative to commit 22f0b463e7a5e579904dd6211a520321035526f7; links resolve to pinned source via the repository commit view.
## Observed building blocks (static inspection)
- [package.json](../../package.json): version 7.0.2; OpenCode entry point and Pi extension/skills declaration.
- [hooks/session-start](../../hooks/session-start) and [using-superpowers](../../skills/using-superpowers/SKILL.md): session bootstrap and skill selection instructions.
- [OpenCode adapter](../../.opencode/plugins/superpowers.js): V1 named SuperpowersPlugin and V2 setup, distinct V1_MAPPING/V2_MAPPING, cached bootstrap; context/compaction integration documented in source.
- [Pi adapter](../../.pi/extensions/superpowers.ts): superpowersPiExtension, session_start/session_compact/context handlers and bootstrap deduplication.
- [Hermes adapter](../../.hermes-plugin/__init__.py): register(ctx), _build_bootstrap, pre_llm_call; do not assume post-compaction parity.
- [writing-plans](../../skills/writing-plans/SKILL.md): interface contracts, review focus, proportionality and execution-method selection.
- [executing-plans](../../skills/executing-plans/SKILL.md) and [subagent-driven-development](../../skills/subagent-driven-development/SKILL.md): shared workspace, ledger, inline vs isolated execution, plan rulings and final review.
- [sdd-workspace](../../skills/subagent-driven-development/scripts/sdd-workspace): plan-path marker, collision handling, ignored .superpowers/sdd workspace; completion workflow may remove workspace.
- [task-start](../../skills/executing-plans/scripts/task-start): task brief and BASE commit. [task-done](../../skills/executing-plans/scripts/task-done): executes supplied argv, stores log, appends completion to progress.md only on exit zero; does not itself establish that the chosen command satisfies project policy.
- [review-package](../../skills/subagent-driven-development/scripts/review-package): verifies BASE/HEAD, ancestry and nonempty commit range; emits log/diff/stat.
- [verification-before-completion](../../skills/verification-before-completion/SKILL.md): fresh verification instruction, not a universal technical barrier.
- [writing-skills](../../skills/writing-skills/SKILL.md): pressure scenarios and behavioral evaluations. tests/ includes host adapters, execution helpers, workspace and bootstrap tests. README describes external drill eval harness; runner availability unverified.
## Proposed building blocks
Policy resolver -> risk classifier -> existing Superpowers plan/execution -> evidence runner -> completion decision -> retrospective. Adapter translates host capabilities; project memory is optional. No second task ledger. Keep durable assurance evidence separate from disposable plan workspace; reference plan/task identity and base/subject commits.
## Runtime contract
Resolve authorized policy version and required checks; classify task with rationale; get approval where required; execute existing workflow; collect command evidence; validate subject and policy digests; return PASS/FAIL/BLOCKED/STALE; only PASS satisfies completion gate. Changes to source, policy or relevant environment invalidate evidence. Explicit approved exceptions are separate auditable records, never fabricated PASS.
## Deployment and quality
Initially local CLI/adapter experiment, implementation language undecided. Host without enforceable transition must label result advisory, with CI required for protected delivery. No claim of tamper resistance against an agent with unrestricted filesystem/process access. Test Windows/Linux and selected hosts before expanding. Quality goals: correctness, traceability, low overhead, compatibility, privacy.
## Open research
Actual interception hooks per host, worktree/dirty-tree identity, evidence retention, concurrent writers, policy trust roots, platform parity, and upstream sync must be tested. No runtime tests executed in M0.
