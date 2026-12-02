import { createHash } from "node:crypto";

const nonempty = (x, max) => typeof x === "string" && x.trim().length > 0 && x.length <= max;

// Explicit curated input, never a transcript collector. The caller must review evidence.
// No confidence score is invented and no candidate can grant policy authority.
export function createInstinctCandidate(input) {
  if (!input || !nonempty(input.project, 300) || !nonempty(input.trigger, 500) || !nonempty(input.action, 1000) ||
      !Array.isArray(input.evidence) || !input.evidence.length || input.evidence.length > 50) throw Error("project, trigger, action and evidence required");
  const evidence = input.evidence.map(item => {
    if (!item || !nonempty(item.ref, 500) || !nonempty(item.subject, 200) ||
      !["supports", "contradicts"].includes(item.direction) || !nonempty(item.observation, 1000)) throw Error("invalid evidence reference");
    return {ref: item.ref, subject: item.subject, direction: item.direction, observation: item.observation};
  });
  const id = createHash("sha256").update(JSON.stringify([input.project, input.trigger, input.action])).digest("hex");
  return {schemaVersion: 1, id, scope: {type: "project", id: input.project}, trigger: input.trigger, action: input.action,
    evidence, status: "candidate", authority: "advisory", evidenceVerified: false,
    review: {required: true, contradictory: evidence.some(x => x.direction === "contradicts"),
      supporting: evidence.some(x => x.direction === "supports")}, promotion: "human-review-and-independent-evaluation-required"};
}
