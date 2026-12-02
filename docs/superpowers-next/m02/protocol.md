# Reproducible baseline protocol
## Source and execution
Use a disposable Linux VM/container without personal mounts, credentials or production access. Pin Superpowers to 22f0b463e7a5e579904dd6211a520321035526f7; pin evaluation repository and dependencies separately. Record git rev-parse HEAD, git status --porcelain, OS, Bash/Git/Node/Bun versions, exact commands, exit codes, wall-time and log digests. Save raw logs outside public git. Disable inherited telemetry with SUPERPOWERS_DISABLE_TELEMETRY=1 and verify egress separately.
From a clean pinned checkout, run each command independently, recording failure rather than stopping the entire campaign:
- bash tests/claude-code/test-executing-plans-scripts.sh
- bash tests/claude-code/test-sdd-workspace.sh
- bash tests/opencode/run-tests.sh
- node --test tests/pi/test-pi-extension.mjs (Node version must support its TS import)
- bash tests/claude-code/run-skill-tests.sh (live CLI, separate approved environment)
- bash tests/opencode/run-tests.sh --integration (live OpenCode, separate approved environment)
Use the research branch copy of fixtures/completion-probe.sh with the absolute pinned checkout path. Fixture uses only disposable Git repositories and harmless commands. Expected observations are hypotheses until reproduced.
## Evaluation infrastructure
Pinned Superpowers README calls external harness drill; current https://github.com/prime-radiant-inc/superpowers-evals README calls it Quorum. Resolve version mismatch by pinning a compatible eval commit before execution. Current documented static commands: bun install; bun run check; bun run quorum check. Review lockfile/dependencies before install. Live example: SUPERPOWERS_ROOT=/absolute/pinned/checkout bun run quorum run scenarios/triggering-writing-plans --coding-agent claude. Do not run live evaluation in public CI; broad agent permissions, API costs, and raw transcript sensitivity require separate authorization. No live eval was executed here.
## Experiment structure
A: pinned vanilla Superpowers; B: identical setup with one candidate extension. Pair by task/model/host/seed where supported; randomize order; five initial repeats per scenario, report all attempts including failures. Pin grader separately, use hidden deterministic acceptance tests and separate workflow grade from outcome grade. Record model/host versions and settings, tokens including grader separately, elapsed time, cost, required tests, defects, unsupported completion, human corrections and unnecessary changes. Report missing values as missing. Pilot informs pre-registered overhead limits; holdout determines promotion.
## Exit criteria
All deterministic baseline commands executed or explicitly blocked with reason; fixture results captured against pinned source; at least one approved live scenario per first target host; documented hook capability and bypass boundary; owner approves M1. Never silently replace an unavailable test with a mock and count it as upstream pass.
