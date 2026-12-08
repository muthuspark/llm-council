import test from "node:test";
import assert from "node:assert/strict";
import { alignDecision, alignmentError } from "./alignment.js";
const brief = { options: ["Cheap", "Flexible", "Balanced", "Inferior"], criteria: [
  { name: "Affordability", weight: 7 }, { name: "Flexibility", weight: 3 },
] };
const profiles = [{ name: "Finance", weights: [10, 0] }, { name: "Product", weights: [0, 10] }];
const assessment = (scores) => ({ model: "analyst", ratings: Object.fromEntries(scores.map((score, i) =>
  [`o${Math.floor(i / 2) + 1}_c${i % 2 + 1}`, { score, reason: "Supplied rubric" }])) });
const data = [assessment([5, 1, 1, 5, 3, 3, 2, 2])];

test("finds an unaveraged compromise, exposes sacrifices and dominance, preserves inputs", () => {
  const original = JSON.stringify({ brief, profiles, data });
  const result = alignDecision(brief, data, [], profiles);
  assert.deepEqual(result.shared, []);
  assert.deepEqual(result.compromises, ["Balanced"]);
  assert.deepEqual(result.dominated, ["Inferior"]);
  assert.deepEqual(result.rows[2].regrets, [2, 2]);
  assert.deepEqual(result.rows[0].regrets, [0, 4]);
  assert.equal(JSON.stringify({ brief, profiles, data }), original);
  const scaled = profiles.map((p) => ({ ...p, weights: p.weights.map((w) => w / 2) }));
  assert.deepEqual(alignDecision(brief, data, [], scaled).compromises, result.compromises);
});
test("shared best, tied compromises, duplicate performance and Pareto filtering", () => {
  const unanimous = [profiles[0], { ...profiles[1], weights: [10, 0] }];
  assert.deepEqual(alignDecision(brief, data, [], unanimous).shared, ["Cheap"]);
  const tied = [assessment([5, 1, 1, 5, 1, 1, 1, 1])];
  assert.deepEqual(alignDecision(brief, tied, [], profiles).compromises, ["Cheap", "Flexible"]);
  const identical = [assessment(Array(8).fill(3))];
  assert.deepEqual(alignDecision(brief, identical, [], profiles).shared, brief.options);
  // Dominated tie in max regret must not be offered as a compromise.
  const pareto = [assessment([5, 1, 1, 5, 3, 3, 3, 2])];
  assert.deepEqual(alignDecision(brief, pareto, [], profiles).compromises, ["Balanced"]);
});
test("unknowns, missing experts, empty assessments and requirement vetoes remain conservative", () => {
  for (const [d, failed] of [[[], []], [data, ["skeptic"]], [[assessment([null, 1, 1, 5, 3, 3, 2, 2])], []]]) {
    const result = alignDecision(brief, d, failed, profiles);
    assert.equal(result.ready, false);
    assert.deepEqual(result.compromises, []);
  }
  const gated = structuredClone(brief);
  gated.criteria[0].minimum = 4;
  const result = alignDecision(gated, data, [], profiles);
  assert.deepEqual(result.compromises, ["Cheap"]);
  assert.equal(result.views[1].result.rows[1].status, "blocked");
  gated.criteria[1].minimum = 4;
  assert.equal(alignDecision(gated, data, [], profiles).ready, false);
});
test("rejects empty, duplicate, excessive, fractional and zero-only priorities", () => {
  for (const p of [[], [profiles[0]], Array(7).fill(profiles[0]),
    [{ ...profiles[0], name: " " }, profiles[1]],
    [profiles[0], { ...profiles[1], name: " finance " }],
    [profiles[0], { ...profiles[1], weights: [0, 0] }],
    [profiles[0], { ...profiles[1], weights: [1.5, 2] }],
    [profiles[0], { ...profiles[1], weights: [11, 0] }],
    [profiles[0], { ...profiles[1], weights: [1] }]]) assert.ok(alignmentError(p, brief));
});
