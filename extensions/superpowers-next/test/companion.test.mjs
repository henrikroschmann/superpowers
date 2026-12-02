import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cortexRequest, CORTEX_REVISION } from "../provider.mjs";
import { createInstinctCandidate } from "../learning.mjs";
import { stocktake } from "../stocktake.mjs";

function fixture(t) {
  const tmp = mkdtempSync(join(tmpdir(), "sp-next-"));
  t.after(() => rmSync(tmp,{recursive:true,force:true}));
  const repo = realpathSync.native(tmp);
  const providerRoot = join(repo,"provider");
  mkdirSync(join(providerRoot,"cli"),{recursive:true});
  writeFileSync(join(providerRoot,"cli","index.js"),"// fake");
  const brain = join(repo,".cortex");
  mkdirSync(join(brain,"graph"),{recursive:true});
  const head = "a".repeat(40);
  const manifest = join(brain,"manifest.json");
  const analyzer={revision:CORTEX_REVISION,contract:"semantic-source-v1",packageVersion:"0.1.7"};
  const setManifest = (override={}) => writeFileSync(manifest, JSON.stringify({commit:head,worktreeStatus:"clean",repoPath:repo,analyzer,...override}));
  setManifest();
  writeFileSync(join(brain,"graph","manifest.json"), JSON.stringify({commit:head,dirty:false,analyzer}));
  let dirty = false, calls = 0, response = {requestedTier:"tier-2-navigate",selectedContextPlan:{strategy:"static-tier",estimatedTokens:2,budgetTokens:10,fitsBudget:true,selectedArtifacts:[{key:"manifest",path:manifest,estimatedTokens:2}]}};
  let subject = null;
  const execute = (command,args,cwd) => {
    if(args.includes("worktree-subject"))return JSON.stringify(subject);
    if (command === "git") {
      if (args.includes("--show-toplevel")) return cwd;
      if (args.includes("HEAD")) return cwd === providerRoot ? CORTEX_REVISION : head;
      if (args.includes("status")) return cwd === repo && dirty ? " M a.js" : "";
    }
    calls++;
    assert.equal(command,process.execPath);
    assert.equal(args.includes("--"),true);
    return JSON.stringify(response);
  };
  return {repo,providerRoot,execute,setManifest,setDirty:()=>dirty=true,setSubject:s=>subject=s,setResponse:r=>response=r,calls:()=>calls};
}
test("read-only context maps real CLI response shape to bounded metadata",async t=>{
  const f=fixture(t);
  const result=await cortexRequest({repo:f.repo,operation:"context",task:"--untrusted task",budget:10},f);
  assert.equal(result.status,"ok",result.reason);
  assert.equal(result.trust,"advisory");
  assert.equal(result.payload.artifacts[0].path,"manifest.json");
  assert.equal(f.calls(),1);
});
test("stale and dirty input are blocked before invoking provider",async t=>{
  const f=fixture(t);
  f.setManifest({commit:"b".repeat(40)});
  assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan"},f)).code,"analysis_stale");
  f.setManifest();
  f.setDirty();
  assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan"},f)).code,"repo_dirty");
  assert.equal(f.calls(),0);
});
test("oversized/malformed responses block",async t=>{
  const f=fixture(t);
  f.setResponse({selectedContextPlan:{estimatedTokens:100,selectedArtifacts:[],fitsBudget:true}});
  assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan",budget:10},f)).status,"blocked");
});
test("impact consumes direct/indirect impact arrays, never claims enforcement",async t=>{
  const f=fixture(t);
  f.setResponse({directImpact:[],indirectImpact:[],warnings:["incomplete graph"],errors:[],riskLevel:"low",coverage:{truncated:false},estimatedTokens:100});
  const result=await cortexRequest({repo:f.repo,operation:"impact",symbol:"symbol:test"},f);
  assert.equal(result.status,"ok",result.reason);
  assert.deepEqual(result.payload.warnings,["incomplete graph"]);
});
test("ECC-inspired candidate keeps counterevidence and cannot self-promote",()=>{
  const result=createInstinctCandidate({project:"fixture",trigger:"consumer change",action:"check retries",
    evidence:[{ref:"test",subject:"revision",direction:"contradicts",observation:"test failed"}],status:"approved",authority:"policy"});
  assert.equal(result.status,"candidate");
  assert.equal(result.authority,"advisory");
  assert.equal(result.review.contradictory,true);
  assert.equal(result.evidenceVerified,false);
  assert.throws(()=>createInstinctCandidate({project:"fixture",trigger:"x",action:"y",evidence:[]}));
});
test("stocktake reports duplicate names without changing skills",async t=>{
  const f=fixture(t);
  const roots=["a","b"].map(x=>join(f.repo,x));
  for (const root of roots) {
    mkdirSync(join(root,"skill"),{recursive:true});
    writeFileSync(join(root,"skill","SKILL.md"),"---\nname: duplicate\ndescription: test\n---\n");
  }
  const result=stocktake(roots);
  assert.equal(result.inventory.length,2);
  assert.equal(result.findings[0].kind,"duplicate-name");
});

test("dirty worktree may use only an exact bound source fingerprint",async t=>{
  const f=fixture(t);
  const subject={version:1,status:"bound",head:"a".repeat(40),digest:"c".repeat(64),files:1,bytes:5};
  f.setDirty();f.setManifest({worktreeStatus:"dirty",sourceSubject:subject});f.setSubject(subject);
  const result=await cortexRequest({repo:f.repo,operation:"context",task:"plan",budget:10},f);
  assert.equal(result.status,"ok",result.reason);
  assert.equal(result.freshness.binding,"content-fingerprint");
  assert.equal(result.freshness.worktreeStatus,"dirty");
  f.setSubject({...subject,digest:"d".repeat(64)});
  const stale=await cortexRequest({repo:f.repo,operation:"context",task:"plan",budget:10},f);
  assert.equal(stale.code,"analysis_stale");
  f.setSubject({version:1,status:"unbound"});
  assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan",budget:10},f)).code,"analysis_unverified");
});

test("discovery is bounded and returns exact graph IDs",async t=>{
  const f=fixture(t);
  f.setResponse({method:"lexical-graph-v1",targets:[{nodeId:"symbol:sample",file:"sample.ts"}],estimatedTokens:100,truncated:false});
  const result=await cortexRequest({repo:f.repo,operation:"discover",task:"sample"},f);
  assert.equal(result.status,"ok",result.reason);
  assert.equal(result.payload.targets[0].nodeId,"symbol:sample");
  assert.equal((await cortexRequest({repo:f.repo,operation:"impact",symbol:"x",maxDepth:100},f)).code,"invalid_request");
});

test("old analyzer snapshot is rejected even at identical repository HEAD",async t=>{
 const f=fixture(t);
 f.setManifest({analyzer:undefined});
 assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan"},f)).code,"analysis_analyzer_mismatch");
 f.setManifest({analyzer:{revision:"b".repeat(40),contract:"semantic-source-v1",packageVersion:"0.1.7"}});
 assert.equal((await cortexRequest({repo:f.repo,operation:"context",task:"plan"},f)).code,"analysis_analyzer_mismatch");
 assert.equal(f.calls(),0);
});
