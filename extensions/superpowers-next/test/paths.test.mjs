import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { samePath } from "../paths.mjs";
test("compare existing filesystem identity without accepting another directory",t=>{
 const root=mkdtempSync(join(tmpdir(),"next-path-"));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const other=join(root,"other");mkdirSync(other);
 assert.equal(samePath(root,root),true);
 assert.equal(samePath(root,other),false);
 assert.equal(samePath(root,join(root,"missing")),false);
 if(process.platform==="win32"){
   assert.equal(samePath(root,root.replaceAll("\\","/")),true);
   assert.equal(samePath(root,root.replace(/^[a-zA-Z]:/,x=>x===x.toUpperCase()?x.toLowerCase():x.toUpperCase())),true);
 }
});