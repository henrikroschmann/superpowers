import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { samePath } from "./paths.mjs";

export const CORTEX_REVISION = "b54336a1d2c9e6d869fc17efe58fe6b983ee5685";
const DEFAULT_PROVIDER = fileURLToPath(new URL("../../integrations/cortex/", import.meta.url));
const MAX_BYTES = 2 * 1024 * 1024;
const hash = data => createHash("sha256").update(data).digest("hex");
const isObject = x => x !== null && typeof x === "object" && !Array.isArray(x);
const blocked = reason => ({schemaVersion: 1, provider: "cortex", trust: "advisory", status: "blocked", reason});
const within = (root, path) => {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
};

// Bound the direct child and drain its output before releasing the caller.
// This is not a process-tree sandbox: transitive children are not attested.
export function runLocal(command, args, cwd, timeout = 10000, signal) {
  return new Promise((resolvePromise, reject) => {
    if (signal?.aborted) { reject(Error("operation cancelled")); return; }
    const allowed = /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
    const child = spawn(command, args, {cwd, env, stdio: ["ignore", "pipe", "pipe"], windowsHide:true, shell:false});
    let failure = null, size = 0;
    const chunks = [];
    const stop = reason => {
      if (!failure) failure = Error(reason);
      try { child.kill("SIGKILL"); } catch {}
    };
    const abort = () => stop("operation cancelled");
    const timer = setTimeout(() => stop("local command timed out"), timeout);
    signal?.addEventListener("abort", abort, {once:true});
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BYTES) stop("provider output exceeds limit");
      else if (!failure) chunks.push(chunk);
    });
    child.stderr.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BYTES) stop("provider output exceeds limit");
    });
    child.once("error", () => { failure ||= Error("local command could not start"); });
    child.once("close", code => {
      cleanup();
      if (failure || code !== 0) reject(failure || Error("local command failed; initialize the pinned provider and inspect it locally"));
      else resolvePromise(Buffer.concat(chunks).toString("utf8"));
    });
    if (signal?.aborted) abort();
  });
}

function readBoundJson(path) {
  if (!statSync(path).isFile() || statSync(path).size > MAX_BYTES) throw Error("manifest exceeds limit or is not a file");
  const raw = readFileSync(path);
  if (raw.length > MAX_BYTES) throw Error("manifest exceeds limit");
  return {data: JSON.parse(raw), digest: hash(raw)};
}

async function snapshot(root, execute) {
  const head = (await execute("git", ["rev-parse", "HEAD"], root)).trim();
  if (!/^[a-f0-9]{40,64}$/.test(head)) throw Error("invalid repository HEAD");
  if (!samePath((await execute("git", ["rev-parse", "--show-toplevel"], root)).trim(), root)) throw Error("use repository root");
  const dirty = await execute("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal", "--", ".", ":(exclude).cortex"], root);
  if (dirty.trim()) throw Error("repository worktree is dirty");
  const brain = realpathSync.native(join(root, ".cortex"));
  if (!within(root, brain)) throw Error("analysis directory outside repository");
  if (existsSync(join(brain, ".analysis.lock"))) throw Error("analysis publication in progress");
  const manifestPath = realpathSync.native(join(brain, "manifest.json"));
  if (!within(brain, manifestPath)) throw Error("manifest outside analysis directory");
  const {data, digest} = readBoundJson(manifestPath);
  if (data.commit !== head || data.worktreeStatus !== "clean" || typeof data.repoPath !== "string" ||
      !samePath(data.repoPath, root)) throw Error("analysis is stale, unverified or belongs to another repository");
  if (existsSync(join(brain, ".analysis.lock"))) throw Error("analysis publication in progress");
  return {head, brain, digest, generationId: data.generationId};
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
    const path = realpathSync.native(item.path);
    if (!within(state.brain, path) || !statSync(path).isFile()) throw Error("artifact outside analysis directory or not a file");
    return {key: item.key, path: relative(state.brain, path).split(sep).join("/"), estimatedTokens: item.estimatedTokens};
  });
  const total = artifacts.reduce((n, item) => n + item.estimatedTokens, 0);
  if (total !== plan.estimatedTokens || total > budget) throw Error("inconsistent context token estimate");
  return {requestedTier: data.requestedTier, strategy: plan.strategy, estimatedTokens: total, artifacts,
    warnings: Array.isArray(plan.warnings) ? plan.warnings : []};
}

export async function cortexRequest({repo, operation, task, symbol, budget = 8192, profile = "local-32k"},
  {execute, providerRoot = DEFAULT_PROVIDER, revision = CORTEX_REVISION, node = process.execPath, signal} = {}) {
  const invoke = (command, args, cwd, timeout) => (execute || runLocal)(command, args, cwd, timeout, signal);
  try {
    if (signal?.aborted) throw Error("operation cancelled");
    if (!["context", "impact"].includes(operation)) throw Error("unsupported operation");
    if (typeof repo !== "string" || !repo.trim()) throw Error("repository required");
    if (operation === "context" && (typeof task !== "string" || !task.trim() || task.length > 4000 ||
      !Number.isSafeInteger(budget) || budget < 1 || budget > 200000 || !["local-32k", "local-96k", "local-175k", "cloud-200k"].includes(profile))) throw Error("invalid context request");
    if (operation === "impact" && (typeof symbol !== "string" || !symbol.trim() || symbol.length > 500)) throw Error("invalid impact request");
    const root = realpathSync.native(resolve(repo));
    const cortex = realpathSync.native(providerRoot);
    if (!samePath((await invoke("git", ["rev-parse", "--show-toplevel"], cortex)).trim(), cortex) ||
      (await invoke("git", ["rev-parse", "HEAD"], cortex)).trim() !== revision ||
      (await invoke("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal"], cortex)).trim()) throw Error("Cortex checkout does not match the clean pinned revision");
    const cli = realpathSync.native(join(cortex, "cli", "index.js"));
    if (!within(cortex, cli)) throw Error("provider CLI outside checkout");
    const before = await snapshot(root, invoke);
    let args;
    let graphDigest = null;
    if (operation === "context") {
      args = ["context", "select", "--repo", root, "--brain", ".cortex", "--profile", profile, "--budget", String(budget), "--", task];
    } else {
      const graphPath = realpathSync.native(join(before.brain, "graph", "manifest.json"));
      if (!within(before.brain, graphPath)) throw Error("graph manifest outside analysis directory");
      const graph = readBoundJson(graphPath);
      if (graph.data.commit !== before.head || graph.data.dirty === true || (before.generationId && graph.data.generationId !== before.generationId)) throw Error("graph is stale or dirty");
      graphDigest = graph.digest;
      args = ["trace-impact", "--graph", join(before.brain, "graph"), "--strict", "--direction", "both", "--", symbol];
    }
    const raw = await invoke(node, [cli, ...args], root, 30000);
    if (Buffer.byteLength(raw) > MAX_BYTES) throw Error("provider response exceeds limit");
    const data = JSON.parse(raw);
    const after = await snapshot(root, invoke);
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
    if (signal?.aborted) throw Error("operation cancelled");
    return {schemaVersion: 1, provider: "cortex", providerRevision: revision, status: "ok", trust: "advisory",
      subject: before.head, analysisDigest: before.digest, operation, payload,
      limitation: "Metadata only; estimated budget and HEAD freshness are not authorization, source attestation or completion evidence."};
  } catch (error) {
    return blocked(error instanceof Error ? error.message : "provider request failed");
  }
}
