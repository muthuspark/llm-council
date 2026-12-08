import test from "node:test";
import assert from "node:assert/strict";
import { analyzeStakes } from "./forecastDecision.js";
import { analyzeExperiment, experimentError } from "./experimentValue.js";
const payoff = { unit: "dollars", options: [{ name: "Reserve", yes: "100", no: "-100" }, { name: "Wait", yes: "0", no: "0" }] };
const draft = { name: "Survey", positive: "Demand signal above threshold", sensitivity: "80", falsePositive: "20", cost: "5" };
const stakes = probability => analyzeStakes({ probability, round: { estimates: [{ model: "a", probability: 80 }, { model: "b", probability: null }] } }, payoff);
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
test("imperfect test updates each prior and subtracts cost, without changing inputs", () => {
  const s = stakes(60), before = JSON.stringify({ s, draft });
  const r = analyzeExperiment(s, draft); const personal = r.rows[0];
  close(personal.branches[0].chance, .56); close(personal.branches[0].posterior, 600 / 7);
  close(personal.branches[1].posterior, 300 / 11);
  assert.deepEqual(personal.branches.map(b => b.winners), [[0], [1]]);
  close(personal.informed, 40); close(personal.gross, 20); close(personal.net, 15);
  assert.equal(r.rows.length, 3); close(r.rows[1].gross, r.rows[2].gross);
  assert.equal(JSON.stringify({ s, draft }), before);
});
test("perfect, useless, inverted and impossible signals retain valid policies", () => {
  for (const p of [0, 20, 60, 100]) {
    const s = stakes(p);
    for (const [sensitivity, falsePositive] of [["100", "0"], ["0", "100"]]) {
      close(analyzeExperiment(s, { ...draft, sensitivity, falsePositive, cost: "0" }).rows[0].gross, s.personal.information_value);
    }
    for (const rate of ["0", "30", "100"]) {
      const r = analyzeExperiment(s, { ...draft, sensitivity: rate, falsePositive: rate }).rows[0];
      close(r.gross, 0); close(r.net, -5);
      for (const b of r.branches) if (b.chance === 0) {
        assert.equal(b.posterior, null); assert.deepEqual(b.winners, []);
      }
    }
  }
});
test("blanks, invalid rates, invalid costs and missing payoffs never yield a plan", () => {
  for (const k of ["name", "positive", "sensitivity", "falsePositive", "cost"]) assert.ok(experimentError({ ...draft, [k]: " " }));
  for (const v of ["NaN", "Infinity", "-1", "101"]) assert.ok(experimentError({ ...draft, sensitivity: v }));
  for (const v of ["-1", "Infinity", "1000000000001"]) assert.ok(experimentError({ ...draft, cost: v }));
  assert.ok(analyzeExperiment(null, draft).error);
  assert.equal(experimentError({ ...draft, cost: "0", sensitivity: "0" }), "");
});
test("information bounds hold across priors and signal accuracies; ties survive", () => {
  for (let p = 0; p <= 100; p += 10) for (let a = 0; a <= 100; a += 10) for (let b = 0; b <= 100; b += 10) {
    const s = stakes(p), r = analyzeExperiment(s, { ...draft, sensitivity: String(a), falsePositive: String(b) }).rows[0];
    assert.ok(r.gross >= 0 && r.gross <= s.personal.information_value);
    close(r.branches.reduce((sum, v) => sum + v.chance, 0), 1);
    close(r.branches.reduce((sum, v) => sum + v.chance * (v.posterior ?? 0) / 100, 0), p / 100);
    close(r.informed - r.baseline, r.gross);
  }
  const s = analyzeStakes({ probability: 50 }, { unit: "points", options: [{ name: "A", yes: "-5", no: "-5" }, { name: "B", yes: "-5", no: "-5" }] });
  assert.deepEqual(analyzeExperiment(s, draft).rows[0].branches[0].winners, [0, 1]);
});
test("policy differences retain exact zero at an action threshold and gains with large shared payoffs", () => {
  assert.equal(analyzeExperiment(stakes(80), draft).rows[0].gross, 0);
  const s = analyzeStakes({ probability: 50 }, { unit: "points", options: [
    { name: "A", yes: "1000000000000", no: "999999999900" },
    { name: "B", yes: "999999999950", no: "999999999950" },
  ] });
  close(analyzeExperiment(s, { ...draft, cost: "0" }).rows[0].gross, 15);
});
