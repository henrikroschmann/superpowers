# Host extension seams
Source observations at control SHA; no real host executed.
- OpenCode .opencode/plugins/superpowers.js: V1 SuperpowersPlugin config/message transform; V2 setup(ctx), ctx.skill.transform and ctx.session.hook for context/compaction/generate. tests/opencode/test-hook-registration.mjs mocks registration and verifies shared handler; tests/opencode/run-tests.sh separates default tests from --integration. Bootstrap hook catches errors, so it is not fail-closed assurance.
- Pi .pi/extensions/superpowers.ts: session_start/session_compact/context; tests/pi/test-pi-extension.mjs uses fake host event handlers. No completion interception proven.
- Claude hooks/hooks.json: SessionStart startup|clear|compact; CLI behavior tests under tests/claude-code. Existing hook is not a completion barrier.
- Codex .codex-plugin/plugin.json: hooks is empty. Do not infer native gating capability from packaging.
- Hermes .hermes-plugin/__init__.py: pre_llm_call bootstrap. No gate demonstrated.
Proposed spike: OpenCode V2 first, given source-visible adapter seams. Discover host-supported tool/finish interception from pinned host docs/source, test actual callback ordering and cancellation, exceptions, subagents, compaction, direct shell and alternate execution routes. Until proven, host integration is advisory. Trusted external CLI/CI controls protected delivery; unrestricted local agent is outside tamper-resistance boundary.
## Proposed bypass cases
Command succeeds but unrelated; missing required check; dirty/untracked subject; stale evidence after a new commit; altered policy; forged ledger/log; duplicate completion; wrong task/base; concurrent writes. task-done checks exit code, not policy satisfaction. Source path is skills/executing-plans/scripts/task-done (not a universal gate). Preserve upstream behavior; candidate gate must reject invalid evidence independently. Fixture covers first three cases plus duplicate; remaining cases planned.
