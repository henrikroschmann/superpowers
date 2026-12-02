import { parseArgs } from "node:util";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cortexRequest } from "./provider.mjs";
import { createInstinctCandidate } from "./learning.mjs";
import { stocktake } from "./stocktake.mjs";

const [operation, ...args] = process.argv.slice(2);
try {
  let result;
  if (operation === "context" || operation === "impact") {
    const {values} = parseArgs({args, options: {repo:{type:"string"},task:{type:"string"},symbol:{type:"string"},
      budget:{type:"string",default:"8192"},profile:{type:"string",default:"local-32k"}}, strict:true});
    result = await cortexRequest({...values, operation, budget:Number(values.budget)});
  } else if (operation === "candidate") {
    const {values} = parseArgs({args, options:{input:{type:"string"}}, strict:true});
    if (!values.input || !statSync(values.input).isFile() || statSync(values.input).size > 128 * 1024) throw Error("provide a bounded JSON input file");
    result = createInstinctCandidate(JSON.parse(readFileSync(values.input, "utf8")));
  } else if (operation === "stocktake") {
    if (args.length) throw Error("stocktake accepts no arguments");
    result = stocktake(["../../skills/", "../../integrations/cortex/src/skills/", "./skills/"].map(path => fileURLToPath(new URL(path, import.meta.url))));
  } else throw Error("usage: cli.mjs context --repo ROOT --task TASK [--budget N] | impact --repo ROOT --symbol ID | candidate --input FILE | stocktake");
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "blocked") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
