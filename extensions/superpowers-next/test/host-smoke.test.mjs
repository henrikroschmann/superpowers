// Real OpenCode host registration test. No model requests, no live company repo.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const binary = process.env.NEXT_OPENCODE_BINARY;
const pluginRoot = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));

test("real OpenCode 2.3.2 loads one replacement and scoped skills", {skip:!binary,timeout:180000}, t=>{
  const root = mkdtempSync(join(tmpdir(),"next-host-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const home=join(root,"home"),repo=join(root,"repo"),other=join(root,"other");
  for(const path of [home,repo,other])mkdirSync(path,{recursive:true});
  // Project config exercises the ordinary directory-form install. No upstream
  // plugin, no package manager installation, and no credentials are supplied.
  const config={plugins:[pluginRoot]};
  for(const path of [repo,other]) {
    const git=(...args)=>{
      const result=spawnSync("git",args,{cwd:path,encoding:"utf8",timeout:10000});
      assert.equal(result.status,0,result.stderr);
    };
    git("init","-q");
    writeFileSync(join(path,"opencode.json"),JSON.stringify(config));
    git("add","opencode.json");
    git("-c","user.name=Fixture","-c","user.email=fixture@example.invalid","commit","-qm","fixture");
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key)));
  Object.assign(env,{HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:join(home,"config"),XDG_DATA_HOME:join(home,"data"),
    XDG_CACHE_HOME:join(home,"cache"),XDG_STATE_HOME:join(home,"state"),
    SUPERPOWERS_NEXT_REPO:realpathSync(repo),SUPERPOWERS_NEXT_NODE:process.execPath});
  const api=(path,dir)=>{
    const query=new URLSearchParams({"location[directory]":realpathSync(dir)});
    const result=spawnSync(resolve(binary),["api","--standalone","get",path+"?"+query],{cwd:dir,env,encoding:"utf8",timeout:50000,maxBuffer:8*1024*1024});
    assert.equal(result.status,0,result.stderr||result.error?.message);
    const parsed=JSON.parse(result.stdout);
    assert.ok(Array.isArray(parsed.data),"expected location response");
    return parsed.data;
  };
  const plugins=api("/api/plugin",repo).filter(x=>x.id==="superpowers");
  assert.equal(plugins.length,1,"exactly one Superpowers plugin");
  assert.equal(plugins[0].state.status,"active");
  const skills=api("/api/skill",repo);
  assert.ok(skills.some(x=>x.id==="brainstorming"));
  assert.ok(skills.some(x=>x.id==="systematic-debugging"));
  assert.ok(skills.some(x=>x.id==="next-project-intelligence"));
  assert.equal(skills.filter(x=>x.id==="next-project-intelligence").length,1);
  const otherSkills=api("/api/skill",other);
  assert.ok(otherSkills.some(x=>x.id==="brainstorming"));
  assert.ok(!otherSkills.some(x=>x.id==="next-project-intelligence"));
});
