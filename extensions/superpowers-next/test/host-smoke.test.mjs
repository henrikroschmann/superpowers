// Real OpenCode host registration test. No model requests, no live company repo.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

const binary = process.env.NEXT_OPENCODE_BINARY;
const pluginRoot = realpathSync(fileURLToPath(new URL("../../../", import.meta.url)));

test("real OpenCode 2.3.2 loads one replacement and scoped skills", {skip:!binary,timeout:180000}, async t=>{
  const root = mkdtempSync(join(tmpdir(),"next-host-"));
  const home=join(root,"home"),repo=join(root,"repo"),other=join(root,"other");
  for(const path of [home,repo,other])mkdirSync(path,{recursive:true});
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
  const password=randomBytes(32).toString("base64url");
  const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(PATH|SYSTEMROOT|WINDIR|COMSPEC|PATHEXT|TEMP|TMP|TMPDIR|LANG|LC_ALL)$/i.test(key)));
  Object.assign(env,{HOME:home,USERPROFILE:home,XDG_CONFIG_HOME:join(home,"config"),XDG_DATA_HOME:join(home,"data"),
    XDG_CACHE_HOME:join(home,"cache"),XDG_STATE_HOME:join(home,"state"),
    SUPERPOWERS_NEXT_REPO:realpathSync(repo),SUPERPOWERS_NEXT_NODE:process.execPath,OPENCODE_PASSWORD:password});
  // /api/plugin is non-blocking during activation. Keep one isolated server
  // alive and poll inventory instead of creating a fresh server on each call.
  const child=spawn(resolve(binary),["serve","--stdio","--port","0"],{cwd:repo,env,stdio:["pipe","pipe","pipe"]});
  let stderr="";
  child.stderr.on("data",chunk=>{stderr=(stderr+chunk.toString()).slice(-8192);});
  const closed=new Promise(r=>child.once("close",r));
  t.after(async()=>{
    child.stdin.end();
    await Promise.race([closed,delay(3000)]);
    if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");
    await Promise.race([closed,delay(3000)]);
    rmSync(root,{recursive:true,force:true});
  });
  const lines=createInterface({input:child.stdout});
  const ready=await new Promise((ok,fail)=>{
    const timer=setTimeout(()=>fail(Error("host readiness timed out")),20000);
    child.once("error",error=>{clearTimeout(timer);fail(error);});
    child.once("close",()=>{clearTimeout(timer);fail(Error("host exited before readiness: "+stderr));});
    lines.on("line",line=>{
      try{
        const data=JSON.parse(line);
        if(typeof data.url==="string"){clearTimeout(timer);ok(data.url);}
      }catch{}
    });
  });
  const api=async(path,dir)=>{
    const url=new URL(path,ready);
    assert.ok(["localhost","127.0.0.1","[::1]"].includes(url.hostname),"isolated loopback server expected");
    url.searchParams.set("location[directory]",realpathSync(dir));
    const response=await fetch(url,{headers:{Authorization:"Basic "+Buffer.from("opencode:"+password).toString("base64")},signal:AbortSignal.timeout(10000)});
    assert.equal(response.status,200,await (response.ok?Promise.resolve(""):response.text()));
    const parsed=await response.json();
    assert.equal(realpathSync(parsed.location.directory),realpathSync(dir));
    assert.ok(Array.isArray(parsed.data),"expected location response");
    return parsed.data;
  };
  const poll=async(path,dir,predicate)=>{
    const deadline=Date.now()+25000;
    let items=[];
    do {
      items=await api(path,dir);
      if(predicate(items))return items;
      await delay(250);
    }while(Date.now()<deadline);
    // Synthetic fixture only; log plugin state and skill IDs, never full skill text.
    throw Error("host registration did not settle: "+JSON.stringify(items.map(x=>({id:x.id,state:x.state,source:x.source}))).slice(0,6000)+"; "+stderr);
  };
  const active=items=>items.some(x=>x.id==="superpowers"&&x.state?.status==="active");
  const plugins=(await poll("/api/plugin",repo,active)).filter(x=>x.id==="superpowers");
  assert.equal(plugins.length,1,"exactly one Superpowers plugin");
  const skills=await poll("/api/skill",repo,items=>items.some(x=>x.id==="next-project-intelligence"));
  assert.ok(skills.some(x=>x.id==="brainstorming"));
  assert.ok(skills.some(x=>x.id==="systematic-debugging"));
  assert.equal(skills.filter(x=>x.id==="next-project-intelligence").length,1);
  await poll("/api/plugin",other,active);
  const otherSkills=await poll("/api/skill",other,items=>items.some(x=>x.id==="brainstorming"));
  assert.ok(!otherSkills.some(x=>x.id==="next-project-intelligence"));
});
