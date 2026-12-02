import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { samePath } from "./paths.mjs";
import { blockedDiagnostic, ProviderError } from "./diagnostics.mjs";
import { impactLimits, discoveryLimits } from "./query-limits.mjs";

export const CORTEX_REVISION = "df5623a892abf85ff33cb029c488703afa966ffc";
const DEFAULT_PROVIDER = fileURLToPath(new URL("../../integrations/cortex/", import.meta.url));
const MAX_BYTES = 2 * 1024 * 1024;
const hash = data => createHash("sha256").update(data).digest("hex");
const isObject = x => x !== null && typeof x === "object" && !Array.isArray(x);
const fail = code => { throw new ProviderError(code); };
const pathOrFail = (path, code) => { try { return realpathSync.native(path); } catch { return fail(code); } };
const within = (root, path) => {
  const rel = relative(root, path);
  return rel !== "" && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
};

// Bound the direct child and drain its output before releasing the caller.
// This is not a process-tree sandbox: transitive children are not attested.
export function runLocal(command, args, cwd, timeout = 10000, signal) {
  return new Promise((resolvePromise, reject) => {
    if (signal?.aborted) { reject(new ProviderError("cancelled")); return; }
    const allowed = /^(PATH|HOME|USERPROFILE|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i;
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => allowed.test(key)));
    const child = spawn(command, args, {cwd, env, stdio: ["ignore", "pipe", "pipe"], windowsHide:true, shell:false});
    let failure = null, size = 0;
    const chunks = [];
    const stop = reason => {
      if (!failure) failure = new ProviderError(reason);
      try { child.kill("SIGKILL"); } catch {}
    };
    const abort = () => stop("cancelled");
    const timer = setTimeout(() => stop("command_timeout"), timeout);
    signal?.addEventListener("abort", abort, {once:true});
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    };
    child.stdout.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BYTES) stop("output_limit");
      else if (!failure) chunks.push(chunk);
    });
    child.stderr.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BYTES) stop("output_limit");
    });
    child.once("error", () => { failure ||= new ProviderError("command_start_failed"); });
    child.once("close", code => {
      cleanup();
      if (failure || code !== 0) reject(failure || new ProviderError("command_failed"));
      else resolvePromise(Buffer.concat(chunks).toString("utf8"));
    });
    if (signal?.aborted) abort();
  });
}

function readBoundJson(path) {
  if (!statSync(path).isFile() || statSync(path).size > MAX_BYTES) throw new ProviderError("analysis_invalid");
  const raw = readFileSync(path);
  if (raw.length > MAX_BYTES) throw new ProviderError("analysis_invalid");
  return {data: JSON.parse(raw), digest: hash(raw)};
}

async function snapshot(root, execute, cli, node, revision) {
  const head = (await execute("git", ["rev-parse", "HEAD"], root)).trim();
  if (!/^[a-f0-9]{40,64}$/.test(head)) throw new ProviderError("repo_root_invalid");
  if (!samePath((await execute("git", ["rev-parse", "--show-toplevel"], root)).trim(), root)) throw new ProviderError("repo_root_invalid");
  const dirty = await execute("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal", "--", ".", ":(exclude).cortex"], root);
  const worktreeStatus = dirty.trim() ? "dirty" : "clean";
  const brain = pathOrFail(join(root, ".cortex"), "analysis_missing");
  if (!within(root, brain)) throw new ProviderError("analysis_invalid");
  if (existsSync(join(brain, ".analysis.lock"))) throw new ProviderError("analysis_locked");
  const manifestPath = pathOrFail(join(brain, "manifest.json"), "analysis_missing");
  if (!within(brain, manifestPath)) throw new ProviderError("analysis_invalid");
  let metadata;
  try { metadata = readBoundJson(manifestPath); } catch { fail("analysis_invalid"); }
  const {data, digest} = metadata;
  if (!isObject(data)) fail("analysis_invalid");
  if (data.commit !== head) fail("analysis_stale");
  if(data.analyzer?.revision!==revision||data.analyzer?.contract!=="semantic-source-v1"||typeof data.analyzer?.packageVersion!=="string")fail("analysis_analyzer_mismatch");
  if (!samePath(data.repoPath, root)) fail("analysis_wrong_repo");
  let sourceSubject = null;
  if (data.sourceSubject) {
    if (!isObject(data.sourceSubject) || data.sourceSubject.version !== 1 ||
        data.sourceSubject.status !== "bound" || data.sourceSubject.head !== head ||
        !/^[a-f0-9]{64}$/.test(data.sourceSubject.digest)) fail("analysis_invalid");
    let current;
    try {
      current = JSON.parse(await execute(node, [cli, "worktree-subject", "--repo", root], root, 30000));
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      fail("response_invalid");
    }
    if (current?.status !== "bound" || current.version !== 1) fail("analysis_unverified");
    if (current.head !== head || current.digest !== data.sourceSubject.digest) fail("analysis_stale");
    sourceSubject = {version:1,head,digest:current.digest};
  } else {
    if (worktreeStatus === "dirty") fail("repo_dirty");
    if (data.worktreeStatus !== "clean") fail("analysis_unverified");
  }
  if (existsSync(join(brain, ".analysis.lock"))) throw new ProviderError("analysis_locked");
  return {head, brain, digest, generationId: data.generationId, sourceSubject, worktreeStatus,analyzer:data.analyzer,analysisOptions:data.analysisOptions};
}

function contextResult(data, budget, state) {
  const plan = data?.selectedContextPlan;
  if (!isObject(plan) || !Array.isArray(plan.selectedArtifacts) || plan.selectedArtifacts.length === 0 ||
      !Number.isSafeInteger(plan.estimatedTokens) || plan.estimatedTokens < 0 ||
      !Number.isSafeInteger(plan.budgetTokens) || plan.budgetTokens <= 0 ||
      plan.estimatedTokens > Math.min(budget, plan.budgetTokens) || plan.fitsBudget !== true) throw new ProviderError("context_budget");
  const artifacts = plan.selectedArtifacts.map(item => {
    if (!isObject(item) || typeof item.key !== "string" || typeof item.path !== "string" ||
        !Number.isSafeInteger(item.estimatedTokens) || item.estimatedTokens < 0) throw new ProviderError("response_invalid");
    const path = realpathSync.native(item.path);
    if (!within(state.brain, path) || !statSync(path).isFile()) throw new ProviderError("response_invalid");
    return {key: item.key, path: relative(state.brain, path).split(sep).join("/"), estimatedTokens: item.estimatedTokens};
  });
  const total = artifacts.reduce((n, item) => n + item.estimatedTokens, 0);
  if (total !== plan.estimatedTokens || total > budget) throw new ProviderError("response_invalid");
  return {requestedTier: data.requestedTier, strategy: plan.strategy, estimatedTokens: total, artifacts,
    budgetTokens:plan.budgetTokens,requestedFitsBudget:plan.requestedFitsBudget,requestedOverflowTokens:plan.requestedOverflowTokens,
    requestedTierWarnings:Array.isArray(plan.requestedTierWarnings)?plan.requestedTierWarnings:[],
    warnings: Array.isArray(plan.warnings) ? plan.warnings : []};
}

export async function cortexRequest({repo, operation, task, symbol, budget, profile = "local-32k",direction,maxDepth,maxResults,includeEvidence},
  {execute, providerRoot = DEFAULT_PROVIDER, revision = CORTEX_REVISION, node = process.execPath, signal} = {}) {
  const invoke = (command, args, cwd, timeout) => (execute || runLocal)(command, args, cwd, timeout, signal);
  try {
    if (signal?.aborted) throw new ProviderError("cancelled");
    if (!["context", "impact", "discover"].includes(operation)) throw new ProviderError("invalid_request");
    if (typeof repo !== "string" || !repo.trim()) throw new ProviderError("invalid_request");
    budget ??= operation==="impact"?2000:operation==="discover"?1200:8192;
    const limits = operation==="impact"?impactLimits({direction,maxDepth,maxResults,budget,includeEvidence}):operation==="discover"?discoveryLimits({maxResults,budget}):null;
    if(operation!=="context"&&!limits)fail("invalid_request");
    if(operation==="discover"&&(typeof task!=="string"||!task.trim()||task.length>4000))fail("invalid_request");
    if (operation === "context" && (typeof task !== "string" || !task.trim() || task.length > 4000 ||
      !Number.isSafeInteger(budget) || budget < 1 || budget > 200000 || !["local-32k", "local-96k", "local-175k", "cloud-200k"].includes(profile))) throw new ProviderError("invalid_request");
    if (operation === "impact" && (typeof symbol !== "string" || !symbol.trim() || symbol.length > 500)) throw new ProviderError("invalid_request");
    const root = pathOrFail(resolve(repo), "repo_missing");
    const cortex = pathOrFail(providerRoot, "provider_missing");
    const cli = pathOrFail(join(cortex, "cli", "index.js"), "provider_missing");
    if (!samePath((await invoke("git", ["rev-parse", "--show-toplevel"], cortex)).trim(), cortex)) fail("provider_root_invalid");
    if ((await invoke("git", ["rev-parse", "HEAD"], cortex)).trim() !== revision) fail("provider_revision_mismatch");
    if ((await invoke("git", ["-c", "core.fsmonitor=false", "status", "--porcelain", "--untracked-files=normal"], cortex)).trim()) fail("provider_dirty");
    if (!within(cortex, cli)) throw new ProviderError("provider_root_invalid");
    const before = await snapshot(root, invoke, cli, node, revision);
    let args;
    let graphDigest = null;
    if (operation === "context") {
      args = ["context", "select", "--repo", root, "--brain", ".cortex", "--profile", profile, "--budget", String(budget), "--", task];
    } else {
      const graphPath = realpathSync.native(join(before.brain, "graph", "manifest.json"));
      if (!within(before.brain, graphPath)) throw new ProviderError("graph_invalid");
      const graph = readBoundJson(graphPath);
      if (graph.data.commit !== before.head || graph.data.dirty === true || (before.generationId && graph.data.generationId !== before.generationId)) throw new ProviderError("graph_invalid");
      if (before.sourceSubject && (graph.data.sourceSubject?.version !== 1 || graph.data.sourceSubject?.head !== before.head || graph.data.sourceSubject?.digest !== before.sourceSubject.digest)) fail("graph_invalid");
      if(graph.data.analyzer?.revision!==revision||graph.data.analyzer?.contract!==before.analyzer.contract||graph.data.analyzer?.packageVersion!==before.analyzer.packageVersion)fail("analysis_analyzer_mismatch");
      graphDigest = graph.digest;
      args = operation==="discover"
        ? ["context","discover","--repo",root,"--brain",".cortex","--max-results",String(limits.maxResults),"--budget",String(limits.budget),"--",task]
        : ["trace-impact","--graph",join(before.brain,"graph"),"--strict","--compact","--direction",limits.direction,"--max-depth",String(limits.maxDepth),"--max-results",String(limits.maxResults),"--budget-tokens",String(limits.budget),...(limits.includeEvidence?[]:["--no-evidence"]),"--",symbol];
    }
    const raw = await invoke(node, [cli, ...args], root, 30000);
    if (Buffer.byteLength(raw) > MAX_BYTES) fail("output_limit");
    if (operation!=="context" && Buffer.byteLength(raw.trim())>budget*4) fail("output_limit");
    let data;
    try { data = JSON.parse(raw); } catch { fail("response_invalid"); }
    const after = await snapshot(root, invoke, cli, node, revision);
    if (after.head !== before.head || after.digest !== before.digest || after.sourceSubject?.digest !== before.sourceSubject?.digest || after.worktreeStatus !== before.worktreeStatus) throw new ProviderError("analysis_changed");
    let payload;
    if (operation === "context") {
      payload = contextResult(data, budget, before);
    } else {
      const graphAfter = readBoundJson(join(before.brain, "graph", "manifest.json"));
      if (graphAfter.digest !== graphDigest) throw new ProviderError("analysis_changed");
      if(operation==="discover"){
        if(!isObject(data)||!Array.isArray(data.targets)||data.targets.length>limits.maxResults||
           !data.targets.every(x=>isObject(x)&&typeof x.nodeId==="string"&&typeof x.file==="string")||
           !Number.isSafeInteger(data.estimatedTokens)||data.estimatedTokens>budget||
           typeof data.truncated!=="boolean")fail("response_invalid");
        payload={method:data.method,terms:data.terms,targets:data.targets,scanned:data.scanned,matched:data.matched,matchedFiles:data.matchedFiles,truncated:data.truncated,estimatedTokens:data.estimatedTokens,warning:data.warning};
      }else{
        if(!isObject(data)||!Array.isArray(data.errors)||data.errors.length||
           !Array.isArray(data.directImpact)||!Array.isArray(data.indirectImpact)||!Array.isArray(data.warnings)||
           !isObject(data.coverage)||typeof data.coverage.truncated!=="boolean"||
           !Number.isSafeInteger(data.estimatedTokens)||data.estimatedTokens>budget||
           data.directImpact.length+data.indirectImpact.length>limits.maxResults)fail("response_invalid");
        payload={directImpact:data.directImpact,indirectImpact:data.indirectImpact,warnings:data.warnings,
          confidence:data.confidence,riskLevel:data.riskLevel,riskScope:data.riskScope,coverage:data.coverage,limits:data.limits,estimatedTokens:data.estimatedTokens};
      }
    }
    if (signal?.aborted) throw new ProviderError("cancelled");
    return {schemaVersion: 1, provider: "cortex", providerRevision: revision, status: "ok", trust: "advisory",
      subject: before.head, analysisDigest: before.digest, operation, payload,
      freshness: {worktreeStatus:before.worktreeStatus,binding:before.sourceSubject ? "content-fingerprint" : "clean-head",sourceDigest:before.sourceSubject?.digest || null,analyzerRevision:before.analyzer.revision,analyzerContract:before.analyzer.contract,semanticCsharp:before.analysisOptions?.semanticCsharp===true},
      limitation: "Metadata only; estimated tokens and local snapshot freshness are advisory, not authorization or trusted completion evidence. Ignored and external inputs are not attested."};
  } catch (error) {
    return blockedDiagnostic(error instanceof ProviderError ? error.code : "provider_failure");
  }
}
