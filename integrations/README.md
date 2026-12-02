# Optional integrations

Cortex is a public Git submodule pinned to a5bb225561d88cad1d34b3919dfdaf072d5e43af, an experimental hardening commit based on v0.1.7. Initialize with `git submodule update --init integrations/cortex`. No automatic checkout, installation or activation. See extensions/superpowers-next for the isolated opt-in companion. The source is public and the owner authorized publication, but formal redistribution license verification remains open. M0.2 baseline and full runtime integration tests are pending.

Cortex 115/115 test and package build: https://github.com/henrikroschmann/Cortex/actions/runs/46831859040. Native OpenCode V2 integration is opt-in; see the Next installation guide.

The new pinned worktree-snapshot revision is experimental; its CI is separate from the previous 115-test baseline.

Operational intelligence candidate: bounded impact, next_find lexical graph search, request queue and corrected manifest accounting. See the OpenCode guide and current CI.
