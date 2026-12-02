import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cortexRequest } from "../provider.mjs";

test("opt-in pinned Cortex CLI on a disposable Git fixture", {skip: process.env.NEXT_CORTEX_LIVE !== "1", timeout: 120000}, t => {
  const repo = mkdtempSync(join(tmpdir(), "next-live-"));
  t.after(() => rmSync(repo,{recursive:true,force:true}));
  const cli = fileURLToPath(new URL("../../../integrations/cortex/cli/index.js",import.meta.url));
  const run = (command,args) => {
    const result = spawnSync(command,args,{cwd:repo,encoding:"utf8",timeout:60000,maxBuffer:2*1024*1024});
    assert.equal(result.status,0,result.stderr || result.error?.message);
    return result.stdout;
  };
  run("git",["init","-q"]);
  writeFileSync(join(repo,"service.ts"),"export function add(a:number,b:number){return a+b;}\nexport function sum(){return add(1,2);}\n");
  run("git",["add","service.ts"]);
  run("git",["-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm","fixture"]);
  run(process.execPath,[cli,"analyze",repo,"--out",join(repo,".cortex"),"--no-install"]);
  const manifest=JSON.parse(readFileSync(join(repo,".cortex","manifest.json"),"utf8"));
  assert.equal(manifest.worktreeStatus,"clean");
  assert.equal(manifest.artifacts.repomixFull,undefined);
  assert.equal(manifest.artifacts.repomixCompressed,undefined);
  const context=cortexRequest({repo,operation:"context",task:"plan changes to add",budget:8192});
  assert.equal(context.status,"ok",context.reason);
  assert.ok(context.payload.estimatedTokens<=8192);
  const nodes=JSON.parse(readFileSync(join(repo,".cortex","graph","nodes.json"),"utf8"));
  const target=nodes.find(x=>x.type==="symbol"&&x.name==="add");
  assert.ok(target,"missing fixture symbol");
  const impact=cortexRequest({repo,operation:"impact",symbol:target.id});
  assert.equal(impact.status,"ok",impact.reason);
  if (!impact.payload.directImpact.length&&!impact.payload.indirectImpact.length)
    assert.ok(impact.payload.warnings.length,"incomplete graph must be surfaced");
  writeFileSync(join(repo,"service.ts"),"export function add(){return 0;}");
  assert.equal(cortexRequest({repo,operation:"context",task:"plan changes"}).status,"blocked");
});
