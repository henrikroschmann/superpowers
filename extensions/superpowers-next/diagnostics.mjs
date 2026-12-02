// Fixed messages only: never forward provider stderr, exception text or paths.
const messages = Object.freeze({
  invalid_request:"Invalid Cortex request.",
  cancelled:"Operation cancelled.",
  provider_missing:"Pinned Cortex checkout or CLI is missing. Initialize the submodule.",
  provider_revision_mismatch:"Cortex revision does not match the pinned revision. Update the submodule.",
  provider_dirty:"Cortex checkout has local changes. Inspect them; do not discard automatically.",
  provider_root_invalid:"Cortex checkout is not its own Git root.",
  repo_missing:"Repository path cannot be resolved.",
  repo_root_invalid:"Use the exact Git repository root.",
  repo_dirty:"Repository has tracked or nonignored untracked changes. Preserve them; use a clean checkout for this evaluation.",
  analysis_missing:"Cortex analysis directory or manifest is missing. Run analysis explicitly.",
  analysis_locked:"Cortex analysis is in progress or interrupted. Inspect the writer before recovery.",
  analysis_stale:"Analysis HEAD does not match the repository HEAD. Refresh analysis.",
  analysis_unverified:"Analysis was not generated from a verified clean worktree.",
  analysis_wrong_repo:"Analysis belongs to a different repository.",
  analysis_invalid:"Analysis metadata is malformed, inaccessible or exceeds the size limit.",
  graph_invalid:"Graph metadata is missing, dirty, stale or inconsistent.",
  analysis_changed:"Analysis or repository changed during the request.",
  command_failed:"Local Git or Cortex command failed. Inspect the companion CLI locally.",
  command_start_failed:"Local Git or Node process could not start.",
  command_timeout:"Local command exceeded its time limit.",
  output_limit:"Provider output exceeds the size limit.",
  response_invalid:"Provider returned malformed metadata.",
  context_budget:"No valid context selection fits the requested budget. Try a larger supported budget or inspect locally.",
  provider_failure:"Unexpected provider failure. Inspect local diagnostics."
});
export function blockedDiagnostic(code) {
  const safe = Object.hasOwn(messages,code) ? code : "provider_failure";
  return {schemaVersion:1,provider:"cortex",trust:"advisory",status:"blocked",code:safe,reason:messages[safe]};
}
export class ProviderError extends Error {
  constructor(code){super(blockedDiagnostic(code).reason);this.code=code;}
}
