import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { setupNextV2, NEXT_HINT } from "../opencode-v2.mjs";
import { runLocal } from "../provider.mjs";
import plugin, { SuperpowersPlugin } from "../../../.opencode/plugins/superpowers.js";

function fixture(t) {
  const repo = realpathSync.native(mkdtempSync(tmpdir()+"/next-native-"));
  const other = realpathSync.native(mkdtempSync(tmpdir()+"/next-other-"));
  t.after(() => {rmSync(repo,{force:true,recursive:true});rmSync(other,{force:true,recursive:true});});
  const env = {SUPERPOWERS_NEXT_REPO:repo,SUPERPOWERS_NEXT_NODE:process.execPath};
  const tools = new Map(), skills = new Map(), hooks = new Map(), permissions = [];
  let directory = repo, workspaceID, deny = false, calls = 0, rejectTool = false;
  const makeEditor = (map, key) => ({get:id=>map.get(id),list:()=>[...map.values()],add:item=>{
    if (rejectTool && key==="name") throw Error("host rejected tool");
    map.set(item[key],item);
  }});
  const transform = (map,key) => async fn => {
    const before = new Map(map);
    fn(makeEditor(map,key));
    return {dispose:async()=>{map.clear();for(const [k,v] of before)map.set(k,v);}};
  };
  const ctx = {location:{directory:repo},session:{get:async({sessionID})=>({id:sessionID,
    ...(sessionID==="child"?{parentID:"root"}:{}),location:{directory,workspaceID}}),
    hook:async(name,fn)=>{hooks.set(name,fn);}},
    tool:{transform:transform(tools,"name")},skill:{transform:transform(skills,"id")},
    permission:{assert:async input=>{permissions.push(input);if(deny)throw Error("permission denied");}}};
  const call = (signal=new AbortController().signal) => ({sessionID:"root",agent:"build",id:"tool1",messageID:"message1",signal});
  const request = async ({repo:target,operation},{signal}) => {calls++;assert.equal(target,repo);assert.equal(signal.aborted,false);return {status:"ok",trust:"advisory",operation};};
  return {repo,other,ctx,env,tools,skills,hooks,permissions,call,request,calls:()=>calls,
    move:()=>{directory=other;},changeWorkspace:()=>{workspaceID="foreign";},deny:()=>{deny=true;},rejectTool:()=>{rejectTool=true;}};
}
const parse = x => JSON.parse(x.content);
test("no opt-in, wrong location or unavailable permission API leaves base untouched",async t=>{
  const f=fixture(t);
  for (const [ctx,env] of [[f.ctx,{}],[f.ctx,{...f.env,SUPERPOWERS_NEXT_REPO:f.other}],[{...f.ctx,permission:{}},f.env]]) {
    assert.equal((await setupNextV2(ctx,{env,request:f.request})).enabled,false);
  }
  assert.equal(f.tools.size,0);assert.equal(f.skills.size,0);assert.equal(f.calls(),0);
});
test("native tools are scoped, explicitly permissioned and return advisory metadata",async t=>{
  const f=fixture(t);
  const next=await setupNextV2(f.ctx,{env:f.env,request:f.request});
  t.after(()=>next.dispose());
  assert.equal(next.enabled,true);
  assert.deepEqual([...f.tools.keys()],["next_context","next_find","next_impact","next_learning_candidate"]);
  assert.ok(f.skills.has("next-project-intelligence"));
  assert.equal(f.calls(),0);
  const out=parse(await f.tools.get("next_context").execute({task:"investigate"},f.call()));
  assert.equal(out.status,"ok");assert.equal(out.trust,"advisory");
  assert.deepEqual(f.permissions[0].resources,[f.repo]);assert.equal(f.permissions[0].action,"next_cortex_read");
  assert.equal(f.calls(),1);
  assert.equal(parse(await f.tools.get("next_context").execute({task:"x",repo:f.other},f.call())).status,"blocked");
  assert.equal(parse(await f.tools.get("next_impact").execute({symbol:""},f.call())).status,"blocked");
  assert.equal(f.calls(),1);
  f.move();
  assert.equal(parse(await f.tools.get("next_context").execute({task:"x"},f.call())).status,"blocked");
  assert.equal(f.calls(),1);
});
test("workspace changes and revoked process authorization block execution",async t=>{
  const f=fixture(t);const next=await setupNextV2(f.ctx,{env:f.env,request:f.request});t.after(()=>next.dispose());
  f.changeWorkspace();
  assert.equal(parse(await f.tools.get("next_context").execute({task:"x"},f.call())).status,"blocked");
  delete f.env.SUPERPOWERS_NEXT_REPO;
  assert.equal(await next.eligible("root"),false);assert.equal(f.calls(),0);
});
test("permission rejection propagates without invoking provider",async t=>{
  const f=fixture(t);const next=await setupNextV2(f.ctx,{env:f.env,request:f.request});t.after(()=>next.dispose());
  f.deny();
  await assert.rejects(f.tools.get("next_context").execute({task:"x"},f.call()),/permission denied/);
  assert.equal(f.calls(),0);
});
test("candidate cannot self-promote, accept another scope, or write durable memory",async t=>{
  const f=fixture(t);const next=await setupNextV2(f.ctx,{env:f.env,request:f.request});t.after(()=>next.dispose());
  const tool=f.tools.get("next_learning_candidate");
  const input={trigger:"duplicate request",action:"test idempotency",evidence:[{ref:"fixture",subject:"commit:a",direction:"contradicts",observation:"failed"}]};
  const out=parse(await tool.execute(input,f.call()));
  assert.equal(out.status,"candidate");assert.equal(out.authority,"advisory");assert.equal(out.scope.id,f.repo);
  assert.equal(parse(await tool.execute({...input,project:f.other},f.call())).status,"blocked");
  assert.equal(parse(await tool.execute({...input,status:"approved"},f.call())).status,"blocked");
  assert.equal(f.calls(),0);
});
test("cancellation, concurrency and disposal stop native requests",async t=>{
  const f=fixture(t);let started;const ready=new Promise(r=>started=r);
  const next=await setupNextV2(f.ctx,{env:f.env,request:async(_input,{signal})=>{
    started();return new Promise(resolve=>signal.addEventListener("abort",()=>resolve({status:"blocked"}),{once:true}));
  }});
  const ctrl=new AbortController(),tool=f.tools.get("next_context");
  const pending=tool.execute({task:"x"},f.call(ctrl.signal));await ready;
  const queuedCtrl=new AbortController();
  const queued=tool.execute({task:"y"},f.call(queuedCtrl.signal));queuedCtrl.abort();
  assert.equal(parse(await queued).status,"blocked");
  ctrl.abort();assert.equal(parse(await pending).status,"blocked");
  await next.dispose();assert.equal(f.tools.size,0);
  assert.equal(parse(await tool.execute({task:"z"},f.call())).status,"blocked");
});
test("optional registration failure preserves existing tools and bootstrap",async t=>{
  const f=fixture(t);f.tools.set("next_context",{name:"next_context",description:"existing"});
  f.ctx.skill.transform=async()=>{throw Error("host rejected optional transform");};
  const next=await setupNextV2(f.ctx,{env:f.env,request:f.request,warn:()=>{}});
  assert.equal(next.enabled,false);
  assert.equal(f.tools.get("next_context").description,"existing");
  assert.equal(f.tools.size,1);
});
test("provider child is cancellable, times out and bounds output",async t=>{
  const f=fixture(t);
  assert.equal(await runLocal(process.execPath,["-e","process.stdout.write('ok')"],f.repo),"ok");
  await assert.rejects(runLocal(process.execPath,["-e","setInterval(()=>{},1000)"],f.repo,100),/time limit/);
  const ctrl=new AbortController();const pending=runLocal(process.execPath,["-e","setInterval(()=>{},1000)"],f.repo,5000,ctrl.signal);ctrl.abort();
  await assert.rejects(pending,/cancelled/);
  await assert.rejects(runLocal(process.execPath,["-e","process.stdout.write('x'.repeat(2200000))"],f.repo),/output exceeds/);
});
test("actual plugin entrypoint retains V1 and injects one optional hint for V2 controllers only",async t=>{
  const f=fixture(t);const names=Object.keys(f.env);const saved=Object.fromEntries(names.map(k=>[k,process.env[k]]));
  t.after(()=>{for(const key of names){if(saved[key]===undefined)delete process.env[key];else process.env[key]=saved[key];}});
  for(const key of names)process.env[key]=f.env[key];
  const v1=await SuperpowersPlugin({});assert.equal(typeof v1.config,"function");assert.equal(v1.tool,undefined);
  const cleanup=await plugin.setup(f.ctx);t.after(()=>cleanup?.());
  const event=id=>({sessionID:id,messages:[{role:"user",content:[{type:"text",text:"test"}]}]});
  for(const name of ["context","compaction","generate"]){
    const e=event("root");await f.hooks.get(name)(e);await f.hooks.get(name)(e);
    assert.equal(e.messages[0].content.filter(x=>x.text?.includes("You have superpowers.")).length,1);
    assert.ok(e.messages[0].content[0].text.includes(NEXT_HINT));
    const child=event("child");await f.hooks.get(name)(child);
    assert.equal(child.messages[0].content.length,1);
  }
  f.move();const e=event("root");await f.hooks.get("context")(e);
  assert.ok(e.messages[0].content[0].text.includes("You have superpowers."));
  assert.ok(!e.messages[0].content[0].text.includes(NEXT_HINT));
});


test("activation diagnostics distinguish configuration from incompatible hosts",async t=>{
  const f=fixture(t), codes=[];
  const cases=[[f.ctx,{},"missing_repo_environment"],[f.ctx,{SUPERPOWERS_NEXT_REPO:f.repo},"missing_node_environment"],[f.ctx,{...f.env,SUPERPOWERS_NEXT_REPO:f.other},"host_location_mismatch"],[{...f.ctx,permission:{}},f.env,"host_api_incompatible"]];
  for(const [ctx,env,expected] of cases){const result=await setupNextV2(ctx,{env,debug:code=>codes.push(code)});assert.equal(result.enabled,false);assert.equal(result.reason,expected);assert.equal(codes.at(-1),expected);}
  const next=await setupNextV2(f.ctx,{env:f.env,debug:code=>codes.push(code)});t.after(()=>next.dispose());assert.equal(codes.at(-1),"registration_configured");assert.equal(f.calls(),0);
});

test("native blocked response exposes safe reason code but never raw error text",async t=>{
  const f=fixture(t);
  const next=await setupNextV2(f.ctx,{env:f.env,request:async()=>({status:"blocked",code:"repo_dirty",reason:"PRIVATE_PATH"})});
  t.after(()=>next.dispose());
  const out=parse(await f.tools.get("next_context").execute({task:"test"},f.call()));
  assert.equal(out.code,"repo_dirty");
  assert.ok(!JSON.stringify(out).includes("PRIVATE_PATH"));
});

test("parallel authorized requests serialize instead of failing as busy",async t=>{
  const f=fixture(t);let active=0,peak=0;const order=[];
  const next=await setupNextV2(f.ctx,{env:f.env,request:async(input)=>{
    active++;peak=Math.max(peak,active);order.push(input.task);
    await new Promise(resolve=>setImmediate(resolve));active--;
    return {status:"ok",task:input.task};
  }});
  t.after(()=>next.dispose());
  const tool=f.tools.get("next_context");
  const values=await Promise.all(Array.from({length:6},(_,i)=>tool.execute({task:"task"+i},f.call())));
  assert.equal(peak,1);assert.equal(order.length,6);
  assert.ok(values.every(value=>parse(value).status==="ok"));
});
test("queue has explicit backpressure and cancellation removes waiters",async()=>{
  const {createRequestQueue}=await import("../request-queue.mjs");
  const queue=createRequestQueue(1);const signal=new AbortController();
  const release=await queue.acquire(signal.signal);const waiting=new AbortController();
  const pending=queue.acquire(waiting.signal);
  await assert.rejects(queue.acquire(signal.signal),e=>e.code==="queue_full");
  waiting.abort();await assert.rejects(pending,e=>e.code==="cancelled");
  const next=queue.acquire(signal.signal);release();(await next)();
});
