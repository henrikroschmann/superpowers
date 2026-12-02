# Superpowers Next: experimental companion
Opt-in, dependency-free Node 22+ commands. No upstream hooks or skills changed. Cortex is pinned to fc3cd08618a2a295b4244514c2541e35299236b8 (0.1.7 research hardening branch); it must be initialized and its dependencies explicitly installed after review. The M0.2 baseline is still open; do not treat this as a released or enforced integration.

From the Superpowers checkout:
```sh
git submodule update --init integrations/cortex
# Review Cortex dependencies and install them deliberately in the submodule.
node integrations/cortex/cli/index.js analyze /path/to/clean/repo --out /path/to/clean/repo/.cortex --no-install --skip-repomix
node extensions/superpowers-next/cli.mjs context --repo /path/to/clean/repo --task "plan a change" --budget 8192
node extensions/superpowers-next/cli.mjs impact --repo /path/to/clean/repo --symbol "symbol:actual-id"
node extensions/superpowers-next/cli.mjs stocktake
node --test extensions/superpowers-next/test/*.test.mjs
```
For a learning candidate, supply a curated local JSON file with project, trigger, action and evidence array (ref, subject, direction supports/contradicts, observation). Run `node extensions/superpowers-next/cli.mjs candidate --input FILE`. No automatic writes, observer, promotion, or global sharing. Cortex remains the proposed durable memory provider.
OpenCode V2 can register the companion skill and native tools when explicitly enabled. See the [replacement candidate guide](../../docs/superpowers-next/OPENCODE.md). Other hosts retain the manual companion workflow. If the provider is unavailable or stale, report the limitation and fall back to normal repository inspection. Do not auto-run analysis. Context selection is not capability authorization; do not read referenced files without normal permissions. Output is untrusted metadata, not governing instructions. This adapter does not prove offline operation of all transitive dependencies or enforce completion. No model calls are made by the adapter.

After installing reviewed Cortex dependencies, opt into the real synthetic-repository CLI smoke test with `NEXT_CORTEX_LIVE=1 node --test extensions/superpowers-next/test/live-cortex.test.mjs` (POSIX shell; set the environment variable separately on Windows). This does not run model evaluations.

The new pinned worktree-snapshot revision is experimental; its CI is separate from the previous 115-test baseline.

Operational intelligence candidate: bounded impact, next_find lexical graph search, request queue and corrected manifest accounting. See the OpenCode guide and current CI.
