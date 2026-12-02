import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const CORTEX_REVISION = "68e47d03dd525cd672c9232bb860524595ff346f";
const DEFAULT_PROVIDER = fileURLToPath(new URL("../../integrations/cortex/", import.meta.url));
const MAX_BYTES = 2 * 1024 * 1024;
const hash = data => createHash("sha256").update(data).digest("hex");
const isObject = x => x !== null && typeof x === "object" && !Array.isArray(x);
const blocked = reason => ({schemaVersion: 1, provider: "cortex", trust: "advisory", status: "blocked", reason});
const within = (root, path) => {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
};

function run(command, args, cwd, timeout = 10000) {
  // Do not forward API keys or agent session variables to the provider.
  const allowed = /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
  const result = spawnSync(command, args, {cwd, env, encoding: "utf8", timeout, maxBuffer: MAX_BYTES, windowsHide: true});
  if (result.error || result.status !== 0) throw Error("local command failed or exceeded its limit");
  return result.stdout;
}

function readBoundJson(path) {
  if (!statSync(path).isFile() || statSync(path).size > MAX_BYTES) throw Error("manifest exceeds limit or is not a file");
  const raw = readFileSync(path);
  if (raw.length > MAX_BYTES) throw Error("manifest exceeds limit");
  return {data: JSON.parse(raw), digest: hash(raw)};
}

function snapshot(root, execute) {
  const head = execute("git", ["rev-parse", "HEAD"], root).trim();
  if (!/^[a-f0-9]{40,64}$/.test(head)) throw Error("invalid repository HEAD");
  if (realpathSync(execute("git", ["rev-parse", "--show-toplevel"], root).trim()) !== root) throw Error("use repository root");
  const dirty = execute("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal", "--", ".", ":(exclude).cortex"], root);
  if (dirty.trim()) throw Error("repository worktree is dirty");
  const brain = realpathSync(join(root, ".cortex"));
  if (!within(root, brain)) throw Error("analysis directory outside repository");
  const manifestPath = realpathSync(join(brain, "manifest.json"));
  if (!within(brain, manifestPath)) throw Error("manifest outside analysis directory");
  const {data, digest} = readBoundJson(manifestPath);
  if (data.commit !== head || data.worktreeStatus !== "clean" || typeof data.repoPath !== "string" ||
      realpathSync(data.repoPath) !== root) throw Error("analysis is stale, unverified or belongs to another repository");
  return {head, brain, digest};
}

function contextResult(data, budget, state) {
  const plan = data?.selectedContextPlan;
  if (!isObject(plan) || !Array.isArray(plan.selectedArtifacts) || plan.selectedArtifacts.length === 0 ||
      !Number.isSafeInteger(plan.estimatedTokens) || plan.estimatedTokens < 0 ||
      !Number.isSafeInteger(plan.budgetTokens) || plan.budgetTokens <= 0 ||
      plan.estimatedTokens > Math.min(budget, plan.budgetTokens) || plan.fitsBudget !== true) throw Error("context plan is empty, malformed or exceeds requested budget");
  const artifacts = plan.selectedArtifacts.map(item => {
    if (!isObject(item) || typeof item.key !== "string" || typeof item.path !== "string" ||
        !Number.isSafeInteger(item.estimatedTokens) || item.estimatedTokens < 0) throw Error("invalid artifact metadata");
    const path = realpathSync(item.path);
    if (!within(state.brain, path) || !statSync(path).isFile()) throw Error("artifact outside analysis directory or not a file");
    return {key: item.key, path: relative(state.brain, path).split(sep).join("/"), estimatedTokens: item.estimatedTokens};
  });
  const total = artifacts.reduce((n, item) => n + item.estimatedTokens, 0);
  if (total !== plan.estimatedTokens || total > budget) throw Error("inconsistent context token estimate");
  return {requestedTier: data.requestedTier, strategy: plan.strategy, estimatedTokens: total, artifacts,
    warnings: Array.isArray(plan.warnings) ? plan.warnings : []};
}

export function cortexRequest({repo, operation, task, symbol, budget = 8192, profile = "local-32k"},
  {execute = run, providerRoot = DEFAULT_PROVIDER, revision = CORTEX_REVISION} = {}) {
  try {
    if (!["context", "impact"].includes(operation)) throw Error("unsupported operation");
    if (typeof repo !== "string" || !repo.trim()) throw Error("repository required");
    if (operation === "context" && (typeof task !== "string" || !task.trim() || task.length > 4000 ||
      !Number.isSafeInteger(budget) || budget < 1 || budget > 200000 || !["local-32k", "local-96k", "local-175k", "cloud-200k"].includes(profile))) throw Error("invalid context request");
    if (operation === "impact" && (typeof symbol !== "string" || !symbol.trim() || symbol.length > 500)) throw Error("invalid impact request");
    const root = realpathSync(resolve(repo));
    const cortex = realpathSync(providerRoot);
    if (realpathSync(execute("git", ["rev-parse", "--show-toplevel"], cortex).trim()) !== cortex ||
      execute("git", ["rev-parse", "HEAD"], cortex).trim() !== revision ||
      execute("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal"], cortex).trim()) throw Error("Cortex checkout does not match the clean pinned revision");
    const cli = realpathSync(join(cortex, "cli", "index.js"));
    if (!within(cortex, cli)) throw Error("provider CLI outside checkout");
    const before = snapshot(root, execute);
    let args;
    let graphDigest = null;
    if (operation === "context") {
      args = ["context", "select", "--repo", root, "--brain", ".cortex", "--profile", profile, "--budget", String(budget), "--", task];
    } else {
      const graphPath = realpathSync(join(before.brain, "graph", "manifest.json"));
      if (!within(before.brain, graphPath)) throw Error("graph manifest outside analysis directory");
      const graph = readBoundJson(graphPath);
      if (graph.data.commit !== before.head || graph.data.dirty === true) throw Error("graph is stale or dirty");
      graphDigest = graph.digest;
      args = ["trace-impact", "--graph", join(before.brain, "graph"), "--strict", "--direction", "both", "--", symbol];
    }
    const raw = execute(process.execPath, [cli, ...args], root, 30000);
    if (Buffer.byteLength(raw) > MAX_BYTES) throw Error("provider response exceeds limit");
    const data = JSON.parse(raw);
    const after = snapshot(root, execute);
    if (after.head !== before.head || after.digest !== before.digest) throw Error("analysis changed during request");
    let payload;
    if (operation === "context") {
      payload = contextResult(data, budget, before);
    } else {
      const graphAfter = readBoundJson(join(before.brain, "graph", "manifest.json"));
      if (graphAfter.digest !== graphDigest) throw Error("graph manifest changed during request");
      if (!isObject(data) || !Array.isArray(data.errors) || data.errors.length ||
          !Array.isArray(data.directImpact) || !Array.isArray(data.indirectImpact) || !Array.isArray(data.warnings)) throw Error("invalid or failed impact response");
      payload = {directImpact: data.directImpact, indirectImpact: data.indirectImpact, warnings: data.warnings,
        confidence: data.confidence, riskLevel: data.riskLevel};
    }
    return {schemaVersion: 1, provider: "cortex", providerRevision: revision, status: "ok", trust: "advisory",
      subject: before.head, analysisDigest: before.digest, operation, payload,
      limitation: "Metadata only; estimated budget and HEAD freshness are not authorization, source attestation or completion evidence."};
  } catch (error) {
    return blocked(error instanceof Error ? error.message : "provider request failed");
  }
}
