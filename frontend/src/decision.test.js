import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateDecision,
  priorityChanges,
  decisionError,
} from "./decision.js";
const brief = {
  options: ["Keep", "Build"],
  criteria: [
    { name: "Affordability", weight: 7 },
    { name: "Flexibility", weight: 3 },
  ],
};
const assessment = (a, b, c, d) => ({
  ratings: Object.fromEntries(
    [a, b, c, d].map((score, i) => [
      `o${Math.floor(i / 2) + 1}_c${(i % 2) + 1}`,
      { score, reason: "Judgment" },
    ]),
  ),
});

test("preferences can reverse the choice without changing assessments", () => {
  const experts = [assessment(5, 1, 1, 5), assessment(4, 2, 2, 4)];
  const before = JSON.stringify(experts);
  const original = evaluateDecision(brief, experts, [7, 3]);
  assert.deepEqual(original.leaders, ["Keep"]);
  assert.equal(original.rows[0].low, 3.6);
  assert.deepEqual(evaluateDecision(brief, experts, [3, 7]).leaders, ["Build"]);
  assert.deepEqual(
    priorityChanges(brief, experts, [7, 3], original).map((c) => [
      c.index,
      c.value,
    ]),
    [
      [0, 2],
      [1, 8],
    ],
  );
  assert.equal(JSON.stringify(experts), before);
});
test("unknowns expand ranges and can prevent a misleading leader", () => {
  const result = evaluateDecision(brief, [assessment(5, null, 3, 3)], [5, 5]);
  assert.equal(result.rows[0].low, 2.5);
  assert.equal(result.rows[0].high, 5);
  assert.deepEqual(result.leaders, []);
  assert.deepEqual(
    evaluateDecision(brief, [assessment(5, null, 3, 3)], [5, 0]).leaders,
    ["Keep"],
  );
  assert.deepEqual(
    evaluateDecision(brief, [assessment(5, null, 0, 0)], [5, 5]).leaders,
    ["Keep"],
  );
});
test("unknown experts never disappear from the denominator", () => {
  const result = evaluateDecision(
    brief,
    [assessment(5, 5, 3, 3), assessment(null, null, 3, 3)],
    [5, 5],
  );
  assert.equal(result.rows[0].low, 2.5);
  assert.equal(result.rows[0].high, 5);
  assert.deepEqual(result.leaders, []);
});
test("ties, zero priorities and empty assessments have no fabricated winner", () => {
  assert.deepEqual(
    evaluateDecision(brief, [assessment(5, 1, 1, 5)], [5, 5]).leaders,
    ["Keep", "Build"],
  );
  assert.deepEqual(
    evaluateDecision(brief, [assessment(5, 1, 1, 5)], [0, 0]).leaders,
    [],
  );
  assert.deepEqual(evaluateDecision(brief, [], [5, 5]).leaders, []);
  assert.ok(decisionError({ ...brief, options: [" same ", "SAME"] }));
  assert.ok(
    decisionError({
      ...brief,
      criteria: brief.criteria.map((c) => ({ ...c, weight: 0 })),
    }),
  );
});

test("required minima veto averages at zero priority and preserve unknowns", () => {
  const gated = { ...brief, criteria: [{ ...brief.criteria[0], minimum: 4 }, brief.criteria[1]] };
  const experts = [assessment(5, 5, 4, 1), assessment(3, 5, 4, 1)];
  const result = evaluateDecision(gated, experts, [0, 10]);
  assert.equal(result.rows[0].status, "blocked");
  assert.equal(result.rows[0].cells[0].requirement.below, 1);
  assert.deepEqual(result.leaders, ["Build"]);
  assert.deepEqual(priorityChanges(gated, experts, [0, 10], result), []);
  experts[1].ratings.o1_c1.score = null;
  assert.deepEqual(evaluateDecision(gated, experts, [0, 10]).leaders, []);
  const missing = evaluateDecision(gated, [assessment(5, 5, 4, 1)], [7, 3], 1);
  assert.ok(missing.rows.every(r => r.status === "unresolved"));
  assert.deepEqual(missing.leaders, []);
  assert.ok(decisionError({ ...gated, criteria: [{ ...gated.criteria[0], minimum: 2.5 }, gated.criteria[1]] }));
});

test("unknowns on blocked options do not hide a tie between eligible options", () => {
  const gated = {
    options: ["Blocked", "B", "C"],
    criteria: [{ name: "Required fit", weight: 5, minimum: 3 }, { name: "Benefit", weight: 5 }],
  };
  const ratings = Object.fromEntries([0, null, 4, 4, 4, 4].map((score, i) => [
    `o${Math.floor(i / 2) + 1}_c${(i % 2) + 1}`, { score, reason: "Judgment" },
  ]));
  assert.deepEqual(evaluateDecision(gated, [{ ratings }], [5, 5]).leaders, ["B", "C"]);
});
