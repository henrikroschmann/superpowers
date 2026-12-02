import { parseArgs } from "node:util";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cortexRequest } from "./provider.mjs";
import { createInstinctCandidate } from "./learning.mjs";
import { stocktake } from "./stocktake.mjs";

const [operation, ...args] = process.argv.slice(2);
try {
  let result;
  if (["context","impact","discover"].includes(operation)) {
    const {values} = parseArgs({args, options: {repo:{type:"string"},task:{type:"string"},symbol:{type:"string"},
      budget:{type:"string"},profile:{type:"string",default:"local-32k"},direction:{type:"string"},
      "max-depth":{type:"string"},"max-results":{type:"string"},"no-evidence":{type:"boolean"}}, strict:true});
    result = await cortexRequest({...values, operation,budget:values.budget===undefined?undefined:Number(values.budget),maxDepth:values["max-depth"]===undefined?undefined:Number(values["max-depth"]),maxResults:values["max-results"]===undefined?undefined:Number(values["max-results"]),includeEvidence:!values["no-evidence"]});
  } else if (operation === "candidate") {
    const {values} = parseArgs({args, options:{input:{type:"string"}}, strict:true});
    if (!values.input || !statSync(values.input).isFile() || statSync(values.input).size > 128 * 1024) throw Error("provide a bounded JSON input file");
    result = createInstinctCandidate(JSON.parse(readFileSync(values.input, "utf8")));
  } else if (operation === "stocktake") {
    if (args.length) throw Error("stocktake accepts no arguments");
    result = stocktake(["../../skills/", "../../integrations/cortex/src/skills/", "./skills/"].map(path => fileURLToPath(new URL(path, import.meta.url))));
  } else throw Error("usage: cli.mjs context --repo ROOT --task TASK [--budget N] | discover --repo ROOT --task TASK | impact --repo ROOT --symbol ID [--direction reverse --max-depth 2 --max-results 20 --budget 2000] | candidate --input FILE | stocktake");
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "blocked") process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
