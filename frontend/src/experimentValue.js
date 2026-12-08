// One binary signal about the existing action-independent binary event.
export function experimentError(draft) {
  if (!draft || ["name", "positive"].some(k => typeof draft[k] !== "string" || !draft[k].trim() || draft[k].trim().length > 300))
    return "Name the test and define exactly what a positive result means (up to 300 characters each).";
  for (const k of ["sensitivity", "falsePositive"]) {
    if (typeof draft[k] !== "string" || !draft[k].trim() || !Number.isFinite(Number(draft[k])) || Number(draft[k]) < 0 || Number(draft[k]) > 100)
      return "Enter both test accuracy estimates between 0 and 100%. Use 0 explicitly.";
  }
  if (typeof draft.cost !== "string" || !draft.cost.trim() || !Number.isFinite(Number(draft.cost)) || Number(draft.cost) < 0 || Number(draft.cost) > 1e12)
    return "Enter a nonnegative total test cost, up to 1 trillion, in the common payoff unit. Use 0 explicitly.";
  return "";
}
const near = (a, b) => Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));
export function analyzeExperiment(stakes, draft) {
  const error = experimentError(draft);
  if (error) return { error };
  if (!stakes?.personal || stakes.error) return { error: "Complete the payoff comparison first." };
  const sensitivity = Number(draft.sensitivity) / 100, falsePositive = Number(draft.falsePositive) / 100, cost = Number(draft.cost);
  const rows = [stakes.personal, ...(stakes.pool ? [stakes.pool] : []), ...stakes.experts].map(prior => {
    const p = prior.probability / 100;
    const baselineOption = stakes.options[prior.values.indexOf(prior.best)];
    const branches = [true, false].map(positive => {
      const yes = p * (positive ? sensitivity : 1 - sensitivity);
      const no = (1 - p) * (positive ? falsePositive : 1 - falsePositive);
      const chance = yes + no;
      if (chance === 0) return { positive, chance: 0, posterior: null, winners: [], best: null, contribution: 0, improvement: 0 };
      const posterior = yes / chance;
      const values = stakes.options.map(o => posterior * o.yes + (1 - posterior) * o.no);
      const best = Math.max(...values);
      return { positive, chance, posterior: posterior * 100, values, best,
        winners: values.flatMap((v, i) => near(v, best) ? [i] : []), contribution: chance * best,
        improvement: Math.max(0, ...stakes.options.map(o => yes * (o.yes - baselineOption.yes) + no * (o.no - baselineOption.no))) };
    });
    const informed = branches.reduce((sum, b) => sum + b.contribution, 0);
    // Roundoff must not create information beyond perfect foresight or below zero.
    // Compare policies using payoff differences to avoid cancellation of large shared payoffs.
    const gross = Math.min(prior.information_value, branches.reduce((sum, b) => sum + b.improvement, 0));
    return { id: prior.id, name: prior.name, probability: prior.probability, baseline: prior.best,
      current_winners: prior.winners, branches, informed, gross, cost, net: gross - cost,
      perfect_information_bound: prior.information_value };
  });
  return { method: "binary-signal-value-v1", unit: stakes.unit, sensitivity, false_positive: falsePositive, cost, rows };
}
