# OpenCode V2 replacement candidate

Status: release candidate under evaluation, not a certified production release. The fork uses the same plugin ID, root entrypoint, Superpowers skills and bootstrap as upstream 7.0.2. Do not install upstream and this fork simultaneously. V1 continues to use upstream behavior only. Native Next targets OpenCode 2.3.2 (source-verified API, live host test required). The optional integration is disabled unless an operator explicitly enables one exact repository and a trusted absolute Node executable. No automatic analysis, dependency installation, remote fetch, background observer, raw transcript recording, or model calls are added. Cortex is pinned as a Git submodule.

## Installation (candidate)

Close OpenCode and stop its service; keep a copy of the active config and original plugin spec. Review the fork, Cortex license/dependencies and local security policies. Clone the research branch recursively to a trusted location outside the project. Pin the exact tested commit before production use.

```powershell
git clone --recurse-submodules -b research/harness-architecture https://github.com/henrikroschmann/superpowers.git "$HOME/superpowers-next"
npm ci --prefix "$HOME/superpowers-next/integrations/cortex"
```

In the active V2 config replace ONLY the original Superpowers entry with the absolute cloned directory (not the JS file, not a git package spec). Preserve all other plugins, providers and permissions. Example: `{"plugins":["C:/Users/you/superpowers-next"]}` is the relevant fragment, not a complete replacement config. Disable legacy duplicate symlinks if present. A git package install may not include the submodule. No global installation script edits config automatically.

With Next disabled, verify normal Superpowers behavior. For an approved synthetic or personal repo, prepare analysis explicitly with:
```powershell
$env:SUPERPOWERS_NEXT_REPO = (Get-Location).Path
$env:SUPERPOWERS_NEXT_NODE = (Get-Command node).Source
& $env:SUPERPOWERS_NEXT_NODE "$HOME/superpowers-next/integrations/cortex/cli/index.js" analyze $env:SUPERPOWERS_NEXT_REPO --out (Join-Path $env:SUPERPOWERS_NEXT_REPO ".cortex") --no-install
opencode
```

Use a dedicated local server/process whose environment contains these variables; restarting an unrelated existing background service may not inherit them. Run from the exact approved Git root, not a nested directory or another worktree. Dirty worktree support requires a fresh content-bound analysis. Ensure `.cortex` is excluded from Git. Native tools appear only when the V2 host provides the required permission, skill, tool and session APIs. The scope is the whole approved repository's metadata, not per-file ACLs. Explicit host permission actions are `next_cortex_read` and `next_learning_candidate`; configure deny/ask as appropriate. Never enable on code whose full graph metadata is not approved for the active model/provider.

Tools: next_context, next_impact, next_learning_candidate. The first two only use fresh existing metadata; candidates are returned to the current session, not written to durable memory. All are advisory. Context output can reach the model via normal OpenCode tool results; local Cortex processing does not make a remote model local. Tool calls use bounded asynchronous direct subprocesses, a 60-second overall budget and cancellation, not a process-tree sandbox. If Cortex fails, continue ordinary Superpowers; do not retry permissions or bypass them via CLI.

## Verification and rollback

Run upstream compatibility tests and native/companion tests, then the real Cortex fixture (`NEXT_CORTEX_LIVE=1` on POSIX, set env separately on Windows). Check real host plugin list, native tool list, permission rejection, context and impact, child sessions, compaction, cancellation, and no duplicate bootstrap. In a clean host session, verify "Let's make a react todo list" triggers brainstorming before code. Run independent paired task evals and review dependency/egress boundaries before declaring production-ready. No paid model calls in CI.

For rollback, stop the service, restore the original config entry or backup, remove the opt-in environment variables and restart. Keep Cortex data separate; uninstalling the fork does not delete project artifacts. Do not use a floating branch for production.

API sources: https://github.com/anomalyco/opencode/tree/v2.3.2/packages/plugin/src/promise and https://github.com/anomalyco/opencode/blob/v2.3.2/packages/schema/src/session.ts. Documentation: https://opencode.ai/docs/build/plugins/server. Native tool support is not guaranteed on older V2 versions.

The `next-opencode-host.yml` CI workflow downloads the exact official OpenCode 2.3.2 Linux x64 binary, verifies its published SHA-256, and checks active plugin identity and skill registration on opted-in and non-opted-in synthetic repositories. It does not exercise model-driven tool calls, full compaction or paid evaluations. Native adapter contract tests exercise permission and cancellation with a mock host; real CLI fixture exercises pinned Cortex separately. The `next-opencode.yml` workflow runs both adapter and actual Cortex fixture on Linux and Windows x64.

## Diagnose missing Next skill or tools

From the Git root, set `SUPERPOWERS_NEXT_REPO`, `SUPERPOWERS_NEXT_NODE` and `SUPERPOWERS_NEXT_DEBUG=1` in the same terminal that launches `opencode --standalone`. Inspect the active plugin source via `opencode plugin list --standalone`. Diagnostic codes contain no repository paths or source. `missing_repo_environment` / `missing_node_environment`: server did not inherit opt-in; `invalid_repo_path` / `invalid_node_path`: path cannot resolve; `host_location_mismatch`: use the exact approved Git root and not a nested workspace; `host_api_incompatible`: upgrade to the tested V2 host; `registration_failed`: optional transform setup failed; `registration_configured`: transforms configured, verify actual skill/tool catalog. If no diagnostic appears even with debug set, verify the plugin source and host log capture. Windows real CLI previously failed root equality; native path resolution and filesystem identity comparison are now used. Windows CI must verify the fix. Do not weaken permissions or snapshot freshness requirements.

Provider failures now return a fixed diagnostic `code` and sanitized `reason` in both native tools and companion CLI. For `analysis_missing`/`analysis_stale`, explicitly rebuild analysis; for `provider_missing`/`provider_revision_mismatch`, initialize the pinned submodule; for `repo_dirty`, rebuild the analysis with the pinned provider; for `provider_dirty`, inspect changes without discarding them. `analysis_unverified` means a clean provenance claim was not established. `command_failed` requires local CLI inspection. Do not copy raw internal output to external services. Windows mock fixtures use native canonical paths; the real Windows integration still requires successful CI.

## Active development snapshots (experimental)
Cortex pin 3bd9d9e16bbb841748aab77eff5240839501ff15 adds bounded source-content fingerprints for dirty worktrees. Run the same explicit analyze command from the approved root; no commits or stashes are needed. A matching snapshot enables advisory context and strict graph traversal; later edits invalidate it. If binding cannot be computed (e.g. 256 MiB content cap, submodules, unreadable input), the adapter remains blocked. Only tracked and nonignored untracked file bytes are bound; ignored dependencies, external inputs and symlink targets are not attested. No automatic refresh is implemented. CI validation of this new pin is required before production use.

## Operational intelligence (P0)
Use next_find for lexical discovery of exact graph IDs, next_impact for bounded directional tracing, and next_context for artifact orientation. Compact impact defaults: depth 2, both directions, 20 results, 3000 examined edges, 2000 estimated payload tokens (4 bytes/token heuristic). Explicit coverage/truncation is not graph completeness. Provider queue: one active, six waiting, cancellation and 60-second end-to-end budget including waiting. Queue overflow is explicit. No network or automatic analysis refresh is introduced. Existing permissions and fresh snapshot checks remain. The next_find result is a ranked lexical lead, not a causal diagnosis. New Cortex pin df5623a892abf85ff33cb029c488703afa966ffc; validate both repositories before deployment. No company fixtures are included.

Graph-quality follow-up: next_find now returns one best graph target per file, acronym-aware matching, rare-term weighting and matchedFiles. Compact impact reports grouped warning counts and unknown risk when no paths are discovered. C# calls are still local syntactic heuristics, not semantic dispatch; see pinned Cortex docs/graph-quality.md. Rebuild analysis after changing the extractor revision.

## Semantic intelligence candidate
The pinned adapter requires both manifests to identify the exact Cortex revision and semantic-source-v1 extraction contract. Upgrade snapshots explicitly. The optional `analyze . --out .cortex --no-install --semantic-csharp` uses source-only Roslyn compilation, not MSBuildWorkspace. No target project evaluation, generator execution or runtime dispatch proof is provided. If a native analyzer predates this option, rebuild the trusted Cortex analyzer. TypeScript declaration analysis now includes supported class methods and callable properties. Use precise method IDs for impact; class-level reverse aggregation is not implemented. See the pinned Cortex semantic-intelligence guide. Full project-aware semantic resolution remains outstanding.
