import { statSync, readFileSync } from "node:fs";
import { canonicalPath as canonical, samePath } from "./paths.mjs";
import { fileURLToPath } from "node:url";
import { cortexRequest } from "./provider.mjs";
import { blockedDiagnostic, ProviderError } from "./diagnostics.mjs";
import { createRequestQueue } from "./request-queue.mjs";
import { impactLimits, discoveryLimits } from "./query-limits.mjs";
import { createInstinctCandidate } from "./learning.mjs";

const MAX_RESULT_BYTES = 48 * 1024;
const skillPath = fileURLToPath(new URL("./skills/project-intelligence/SKILL.md", import.meta.url));
const disabled = { enabled: false, async eligible() { return false; }, dispose() {} };
const profiles = ["local-32k","local-96k","local-175k","cloud-200k"];
const isObject = value => value && typeof value === "object" && !Array.isArray(value);
const bounded = (value, n) => typeof value === "string" && value.trim().length > 0 && value.length <= n;
const result = value => {
  const content = JSON.stringify(value);
  return {content: Buffer.byteLength(content) <= MAX_RESULT_BYTES ? content :
    JSON.stringify({status:"blocked",reason:"Result exceeds native tool output budget; narrow the query or use ordinary source inspection."})};
};
const unavailable = reason => result({status:"blocked",reason});
const objectSchema = (properties, required) => ({type:"object",properties,required,additionalProperties:false});
const str = maxLength => ({type:"string",minLength:1,maxLength});

export const NEXT_HINT = "\n\n**Optional project intelligence:** For nontrivial changes or debugging across modules, use the next-project-intelligence skill when it is available. The next_context, next_find and next_impact tools provide advisory repository metadata only. If unavailable, stale, denied or incomplete, continue with ordinary Superpowers investigation; do not retry permissions, auto-install, or bypass verification. Keep learning candidates local to the current session unless the human explicitly requests durable storage.";

// Only an operator's launch environment can authorize a whole repository's
// analysis metadata. A repository config or a model tool argument cannot opt in.
// Never load source or run a command during plugin initialization.
export async function setupNextV2(ctx, {
  env = process.env, request = cortexRequest, warn = () => console.error("[superpowers-next] optional registration unavailable; base Superpowers remains active"), debug = code => { if(env.SUPERPOWERS_NEXT_DEBUG==="1") console.error("[superpowers-next] "+code); }
} = {}) {
  const repo = canonical(env.SUPERPOWERS_NEXT_REPO);
  const node = canonical(env.SUPERPOWERS_NEXT_NODE);
  const disable = code => { debug(code); return {...disabled, reason:code}; };
  if (!env.SUPERPOWERS_NEXT_REPO) return disable("missing_repo_environment");
  if (!env.SUPERPOWERS_NEXT_NODE) return disable("missing_node_environment");
  if (!repo) return disable("invalid_repo_path");
  if (!node) return disable("invalid_node_path");
  if (!samePath(ctx?.location?.directory,repo)) return disable("host_location_mismatch");
  if (typeof ctx?.session?.get !== "function" || typeof ctx?.permission?.assert !== "function" ||
      typeof ctx?.tool?.transform !== "function" || typeof ctx?.skill?.transform !== "function") return disable("host_api_incompatible");
  try {
    if (!statSync(repo).isDirectory() || !statSync(node).isFile()) return disable("invalid_path_type");
  } catch { return disable("path_stat_failed"); }
  const workspace = ctx.location.workspaceID ?? null;
  let disposed = false;
  const queue = createRequestQueue(6);
  const controller = new AbortController();
  const registrations = [];
  const eligible = async sessionID => {
    if (disposed || !bounded(sessionID, 300)) return false;
    try {
      const session = await ctx.session.get({sessionID});
      return !disposed && session?.id === sessionID &&
        samePath(session.location?.directory,repo) &&
        (session.location?.workspaceID ?? null) === workspace &&
        samePath(env.SUPERPOWERS_NEXT_REPO,repo) &&
        samePath(env.SUPERPOWERS_NEXT_NODE,node);
    } catch { return false; }
  };
  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    controller.abort();
    for (const registration of registrations.reverse()) {
      try { await registration?.dispose?.(); } catch {}
    }
  };

  const execute = operation => async (input, call) => {
    // Require real tool context and cooperative cancellation, not caller-provided repo paths.
    if (!call?.signal || typeof call.signal.addEventListener !== "function" || call.signal.aborted ||
        !bounded(call.messageID,300) || !bounded(call.id,300) || !(await eligible(call.sessionID))) return unavailable("Cortex is not enabled for this session or the call was cancelled");
    if (!isObject(input)) return unavailable("Invalid tool input");
    if (operation === "context" && (!bounded(input.task,4000) ||
        Object.keys(input).some(k => !["task","budget","profile"].includes(k)) ||
        (input.budget !== undefined && (!Number.isSafeInteger(input.budget) || input.budget < 1 || input.budget > 200000)) ||
        (input.profile !== undefined && !profiles.includes(input.profile)))) return unavailable("Invalid context request");
    if (operation === "impact" && (!bounded(input.symbol,500) || !impactLimits(input) || Object.keys(input).some(k => !["symbol","direction","maxDepth","maxResults","budget","includeEvidence"].includes(k)))) return unavailable("Invalid impact request");
    if (operation === "discover" && (!bounded(input.task,4000) || !discoveryLimits(input) || Object.keys(input).some(k => !["task","maxResults","budget"].includes(k)))) return unavailable("Invalid discovery request");
    if (operation === "candidate" && Object.keys(input).some(k => !["trigger","action","evidence"].includes(k))) return unavailable("Invalid learning candidate request");

    // Host permission rejection must propagate. This is explicit whole-repo
    // metadata permission, NOT an assertion that individual file ACLs were checked.
    await ctx.permission.assert({sessionID:call.sessionID,agent:call.agent,
      source:{type:"tool",messageID:call.messageID,id:call.id},
      action:operation === "candidate" ? "next_learning_candidate" : "next_cortex_read",
      resources:[repo], save:[], metadata:{scope:"whole-repository metadata; may include internal names and relationships; no artifact content or mutation"}});
    if (call.signal.aborted || !(await eligible(call.sessionID))) return unavailable("Session changed or call cancelled");
    if (operation === "candidate") {
      try { return result(createInstinctCandidate({...input,project:repo})); }
      catch { return unavailable("Candidate requires a bounded trigger, action and evidence references"); }
    }
    const signal = AbortSignal.any([controller.signal,call.signal,AbortSignal.timeout(60000)]);
    let release;
    try {
      release = await queue.acquire(signal);
      // Recheck scope after waiting: permissions may have been granted to a
      // previous location; never start a queued operation in a changed scope.
      if(signal.aborted||!(await eligible(call.sessionID)))return unavailable("Session changed or call cancelled while queued");
      const value = await request({repo,operation,...input},{node,signal});
      if (signal.aborted || !(await eligible(call.sessionID))) return unavailable("Session changed or call cancelled");
      // Do not leak absolute installation paths or raw exceptions via blocked native results.
      return value.status === "ok" ? result(value) : result(blockedDiagnostic(value.code));
    } catch(error) { return result(blockedDiagnostic(error instanceof ProviderError?error.code:"provider_failure")); }
    finally { release?.(); }
  };
  const tools = [
    {name:"next_context",description:"Select bounded advisory context metadata for the approved repository. Use for nontrivial planning or debugging. Requires existing fresh Cortex analysis and explicit repository permission.",input:objectSchema({task:str(4000),budget:{type:"integer",minimum:1,maximum:200000},profile:{type:"string",enum:profiles}},["task"]),execute:execute("context")},
    {name:"next_find",description:"Find ranked repository files and exact graph IDs using concrete failure terms, test names, routes or symbols. Lexical matches are leads, not proof.",input:objectSchema({task:str(4000),maxResults:{type:"integer",minimum:1,maximum:30},budget:{type:"integer",minimum:256,maximum:2000}},["task"]),execute:execute("discover")},
    {name:"next_impact",description:"Bounded ranked dependency impact from an exact graph ID (use next_find first). Prefer one direction and depth 1–2. Check truncation and verify against source.",input:objectSchema({symbol:str(500),direction:{type:"string",enum:["forward","reverse","both"]},maxDepth:{type:"integer",minimum:1,maximum:4},maxResults:{type:"integer",minimum:1,maximum:100},budget:{type:"integer",minimum:256,maximum:4000},includeEvidence:{type:"boolean"}},["symbol"]),execute:execute("impact")},
    {name:"next_learning_candidate",description:"Construct an advisory project-scoped observation from curated evidence and counterevidence. Does not read transcripts, write memory, approve or promote anything.",input:objectSchema({trigger:str(500),action:str(1000),evidence:{type:"array",minItems:1,maxItems:50,items:objectSchema({ref:str(500),subject:str(200),direction:{type:"string",enum:["supports","contradicts"]},observation:str(1000)},["ref","subject","direction","observation"])}},["trigger","action","evidence"]),execute:execute("candidate")}
  ].map(tool => ({...tool,options:{codemode:false}}));
  try {
    const content = readFileSync(skillPath,"utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/,"");
    registrations.push(await ctx.tool.transform(editor => {
      // Transform callbacks are replayable. Never replace another plugin's tools.
      for (const tool of tools) {
        try {
          if (editor.get?.(tool.name)) continue;
          editor.add(tool);
        } catch { warn(); }
      }
    }));
    registrations.push(await ctx.skill.transform(editor => {
      try {
        if (editor.get?.("next-project-intelligence")) return;
        editor.add({id:"next-project-intelligence",name:"next-project-intelligence",
          description:"Use when nontrivial changes cross modules, debugging needs dependency evidence, or reviewing engineering lessons.",
          path:skillPath,content});
      } catch { warn(); }
    }));
    debug("registration_configured");
    return {enabled:true,eligible,dispose};
  } catch {
    await dispose();
    warn();
    return disable("registration_failed");
  }
}
