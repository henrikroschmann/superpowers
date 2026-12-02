# M0.2 results — 2026-12-02
## Executed
Attempted git clone --no-checkout https://github.com/henrikroschmann/superpowers.git /tmp/spnext-m02: exit 128, Could not resolve host: github.com. No genuine checkout available.
Exploratory isolated component run on Linux, Git 2.47.3, Bash 5.2.37: manually reconstructed task-done from connector-visible text; sdd-repo and sdd-workspace replaced with minimal stubs. Local script blob 254ef711cb4f185bf9ac3d451d00eeaefdb2207a differs from connector-reported d6400b40f4404586ab7557747ae64be83cd02998. Not source-verified.
Observed: false returned 1 and no ledger; true returned 0 and appended Task 2 complete with (no output); adding untracked.txt and running true returned 0 and appended Task 3 complete with same BASE..HEAD. These are exploratory observations only. No regression suite or real host ran. The committed fixture is a separate full-checkout reproduction artifact; it has not been run against the pinned source.
## Static evidence
README identifies external eval harness; current public eval repository README describes Quorum. Upstream tests/claude-code/test-executing-plans-scripts.sh explicitly expects true/no output to be accepted. task-done source exits on nonzero before writing progress.md; no check registry or clean-tree guard visible. These are intentional bookkeeping semantics, not an upstream security vulnerability claim.
## Pending
Full fixture, deterministic test suites, real host seam tests, Quorum live/static checks, timing/token pilot, dependency/egress audit. No pass rates or comparative performance claims.
