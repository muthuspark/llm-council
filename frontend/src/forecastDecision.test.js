import test from "node:test";
import assert from "node:assert/strict";
import { analyzeStakes, stakesError } from "./forecastDecision.js";
const option = (name, yes, no) => ({ name, yes: String(yes), no: String(no) });
const draft = { unit: "net dollars", options: [option("Invest", 100, -100), option("Wait", 0, 0)] };
const record = { probability: 60, round: { models: ["a", "b", "c"], estimates: [
  { model: "a", probability: 80 }, { model: "b", probability: 20 }, { model: "c", probability: null, status: "abstained" } ] } };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
test("decision-linked forecasts expose action disagreement, exact threshold and value of information", () => {
  const before = JSON.stringify({ record, draft });
  const r = analyzeStakes(record, draft);
  close(r.personal.best, 20); close(r.personal.information_value, 40);
  assert.deepEqual(r.personal.winners, [0]); assert.deepEqual(r.pool.winners, [0, 1]);
  close(r.pool.information_value, 50); assert.deepEqual(r.shared, []);
  assert.deepEqual(r.experts.map(e => e.winners), [[0], [1]]);
  assert.equal(r.coverage, 2); assert.equal(r.total, 3); assert.equal(r.excluded.length, 1);
  assert.deepEqual(r.thresholds, [{ probability: 50, winners: [0, 1] }]);
  assert.deepEqual(r.regimes, [{ low: 0, high: 50, winners: [1] }, { low: 50, high: 100, winners: [0] }]);
  assert.equal(JSON.stringify({ record, draft }), before);
});
test("dominated pair crossings are hidden; intermediate optimal options get two thresholds", () => {
  const d = { unit: "utility", options: [...draft.options, option("Pilot", 30, -10), option("Dominated", -200, -100)] };
  const r = analyzeStakes(record, d);
  assert.equal(r.thresholds.length, 2); close(r.thresholds[0].probability, 25); close(r.thresholds[1].probability, 56.25);
  assert.deepEqual(r.regimes.map(r => r.winners), [[1], [2], [0]]);
});
test("endpoints, losses, duplicate payoffs, ties and no experts remain honest", () => {
  for (const probability of [0, 100]) {
    const r = analyzeStakes({ probability }, draft);
    assert.equal(r.personal.information_value, 0); assert.equal(r.pool, null); assert.deepEqual(r.shared, []);
  }
  const r = analyzeStakes({ probability: 30 }, { unit: "points", options: [option("A", -5, -5), option("B", -5, -5)] });
  assert.deepEqual(r.personal.winners, [0, 1]); assert.equal(r.personal.information_value, 0);
  assert.deepEqual(r.thresholds, []); assert.equal(r.regimes.length, 1);
  const edge = analyzeStakes({ probability: 0 }, { unit: "points", options: [option("A", 5, 0), option("B", 0, 0)] });
  assert.deepEqual(edge.endpoints[0].winners, [0, 1]); assert.deepEqual(edge.regimes[0].winners, [0]);
  const large = analyzeStakes({ probability: 50 }, { unit: "points", options: [option("A", 1e12, 1e12), option("B", 1e12 - 1, 1e12 - 1)] });
  assert.deepEqual(large.personal.winners, [0]);
});
test("invalid inputs never silently become zero payoffs or probabilities", () => {
  for (const value of ["", " ", "Infinity", "NaN", "1000000000001"]) {
    assert.ok(stakesError({ ...draft, options: [option("A", 0, 0), { name: "B", yes: value, no: "0" }] }));
  }
  assert.ok(stakesError({ ...draft, unit: " " }));
  assert.ok(stakesError({ ...draft, options: [option("A", 0, 0), option(" a ", 0, 0)] }));
  assert.ok(stakesError({ ...draft, options: [option("A", 0, 0)] }));
  assert.ok(analyzeStakes({ probability: null }, draft).error);
  const r = analyzeStakes({ probability: 20, round: { models: ["a"], estimates: [{ model: "a", probability: "50" }] } }, draft);
  assert.equal(r.pool, null); assert.equal(r.coverage, 0);
});
test("expected value never exceeds perfect foresight over a grid, and regimes match direct maximization", () => {
  const d = { unit: "points", options: [option("A", 91, -17), option("B", -5, 29), option("C", 20, 10)] };
  for (let p = 0; p <= 100; p++) {
    const r = analyzeStakes({ probability: p }, d);
    assert.ok(r.personal.information_value >= 0); assert.ok(r.personal.perfect >= r.personal.best - 1e-8);
    const regime = r.regimes.find(v => p > v.low && p < v.high);
    if (regime) assert.deepEqual(regime.winners, r.personal.winners);
  }
});
