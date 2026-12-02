import { existsSync, readdirSync, readFileSync, statSync, lstatSync } from "node:fs";
import { join } from "node:path";

// Mechanical inventory only. Semantic duplication requires a reviewer.
export function stocktake(roots) {
  const seen = new Map(), findings = [], inventory = [];
  for (const root of roots) {
    if (!existsSync(root)) { findings.push({kind: "missing-root", root}); continue; }
    for (const dir of readdirSync(root, {withFileTypes: true}).filter(x => x.isDirectory()).sort((a,b) => a.name.localeCompare(b.name))) {
      const path = join(root, dir.name, "SKILL.md");
      if (!existsSync(path)) continue;
      if (lstatSync(path).isSymbolicLink() || !statSync(path).isFile() || statSync(path).size > 128 * 1024) {
        findings.push({kind: "unsupported-file", path}); continue;
      }
      const header = readFileSync(path, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
      const name = header?.match(/^name:\s*([^\r\n]+)$/m)?.[1]?.trim();
      const description = header?.match(/^description:\s*([^\r\n]+)$/m)?.[1]?.trim();
      if (!name || !description) { findings.push({kind: "missing-metadata", path}); continue; }
      inventory.push({name, path});
      if (seen.has(name)) findings.push({kind: "duplicate-name", name, paths: [seen.get(name), path]});
      else seen.set(name, path);
    }
  }
  return {schemaVersion: 1, inventory, findings, limitation: "Exact-name and metadata checks only; review triggers, overlap and behavioral evaluations manually."};
}
