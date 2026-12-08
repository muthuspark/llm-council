import test from "node:test";
import assert from "node:assert/strict";
import {
  applyAssumptions,
  evidenceTriage,
  validAssumptions,
  triageReport,
  outcomeText,
} from "./triage.js";
const brief = {
  options: ["Keep", "Build"],
  criteria: [
    { name: "Cost", weight: 7 },
    { name: "Fit", weight: 3 },
  ],
};
const assessment = (scores, model = "analyst") => ({
  model,
  ratings: Object.fromEntries(
    scores.map((score, i) => [
      `o${1 + Math.floor(i / 2)}_c${1 + (i % 2)}`,
      { score, reason: `Original reason ${i}` },
    ]),
  ),
});

test("exhaustive shared-error search finds a reversal despite unanimous experts", () => {
  const experts = [
    assessment([5, 1, 1, 5]),
    assessment([5, 1, 1, 5], "skeptic"),
  ];
  const before = JSON.stringify(experts);
  const { baseline, cells } = evidenceTriage(brief, experts);
  assert.deepEqual(baseline.leaders, ["Keep"]);
  assert.equal(cells.length, 4);
  assert.ok(cells.every((c) => c.variants.length === 6));
  assert.ok(
    cells
      .find((c) => c.key === "o1_c1")
      .variants.some((v) => v.result.leaders.includes("Build")),
  );
  assert.equal(cells.find((c) => c.key === "o1_c2").impact, 0);
  assert.equal(JSON.stringify(experts), before);
});
test("zero-priority requirements still change eligibility; missing experts stay unresolved", () => {
  const gated = {
    ...brief,
    criteria: [
      { name: "Cost", weight: 0, minimum: 4 },
      { name: "Fit", weight: 10 },
    ],
  };
  const experts = [assessment([3, 5, 4, 1])];
  const { cells } = evidenceTriage(gated, experts);
  const pass = cells.find((c) => c.key === "o1_c1").variants[4];
  assert.deepEqual(pass.result.leaders, ["Keep"]);
  const missing = evidenceTriage(gated, experts, ["skeptic"]);
  assert.ok(
    missing.cells.every((c) =>
      c.variants.every((v) => v.result.leaders.length === 0),
    ),
  );
  assert.equal(
    missing.cells.find((c) => c.key === "o1_c1").variants[4].result.rows[0]
      .status,
    "unresolved",
  );
});
test("unknowns span the whole scale; scenario export preserves exact inputs and combined changes", () => {
  const experts = [assessment([5, null, 3, 3])];
  const overrides = { o1_c1: 0, o2_c1: null };
  const report = triageReport(brief, experts, [], overrides, {
    source_index: 1,
  });
  assert.equal(report.hypothetical.rows[1].low, 0.9);
  assert.equal(report.hypothetical.rows[1].high, 4.4);
  assert.equal(report.assumptions.length, 2);
  assert.equal(report.assessments[0].ratings.o1_c1.score, 5);
  assert.equal(
    applyAssumptions(experts, overrides)[0].ratings.o1_c1.reason,
    "Original reason 0",
  );
  assert.match(report.warning, /Not observations/);
});
test("all-blocked, tied, unknown, and corrupt drafts never fabricate an outcome", () => {
  const tied = evidenceTriage(brief, [assessment([3, 3, 3, 3])]);
  assert.match(outcomeText(tied.baseline), /Tied/);
  assert.ok(tied.cells.some((c) => c.variants.some((v) => v.changesLeader)));
  assert.match(
    outcomeText(evidenceTriage(brief, []).baseline),
    /No clear leader/,
  );
  assert.deepEqual(
    validAssumptions(brief, {
      o1_c1: 0,
      o1_c2: null,
      o2_c1: 7,
      o2_c2: "4",
      o9_c9: 1,
    }),
    { o1_c1: 0, o1_c2: null },
  );
  for (const bad of [null, [], "oops", 5])
    assert.deepEqual(validAssumptions(brief, bad), {});
  const blocked = {
    ...brief,
    criteria: [
      { name: "Cost", weight: 7, minimum: 5 },
      { name: "Fit", weight: 3 },
    ],
  };
  assert.match(
    outcomeText(evidenceTriage(blocked, [assessment([0, 1, 0, 1])]).baseline),
    /No option/,
  );
});
