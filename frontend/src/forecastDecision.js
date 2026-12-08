// Binary, action-independent event; additive utility in one user-defined unit.
export function stakesError(draft) {
  if (typeof draft?.unit !== "string" || !draft.unit.trim() || draft.unit.trim().length > 60)
    return "Name one common unit, such as net dollars or utility points.";
  if (!Array.isArray(draft.options) || draft.options.length < 2 || draft.options.length > 6)
    return "Compare two to six options.";
  const names = new Set();
  for (const option of draft.options) {
    if (typeof option.name !== "string" || !option.name.trim() || option.name.trim().length > 80)
      return "Name every option (up to 80 characters).";
    const name = option.name.trim().toLowerCase();
    if (names.has(name)) return "Use distinct option names.";
    names.add(name);
    if ([option.yes, option.no].some(v => typeof v !== "string" || !v.trim() || !Number.isFinite(Number(v)) || Math.abs(Number(v)) > 1e12))
      return "Enter both net payoffs for every option, between −1 trillion and 1 trillion. Use 0 explicitly.";
  }
  return "";
}
const validProbability = p => typeof p === "number" && Number.isFinite(p) && p >= 0 && p <= 100;
const near = (a, b) => Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(1, Math.abs(a), Math.abs(b));

export function analyzeStakes(record, draft) {
  const error = stakesError(draft);
  if (error) return { error };
  if (!validProbability(record?.probability)) return { error: "The saved personal probability is unavailable. Reload forecasts." };
  const options = draft.options.map(o => ({ name: o.name.trim(), yes: Number(o.yes), no: Number(o.no) }));
  const valuesAt = p => options.map(o => p * o.yes + (1 - p) * o.no);
  const winnersAt = p => {
    const values = valuesAt(p), best = Math.max(...values);
    return values.flatMap((v, i) => near(v, best) ? [i] : []);
  };
  const view = (id, name, probability) => {
    const p = probability / 100, values = valuesAt(p), best = Math.max(...values);
    const perfect = p * Math.max(...options.map(o => o.yes)) + (1 - p) * Math.max(...options.map(o => o.no));
    return { id, name, probability, values, best, winners: winnersAt(p),
      regrets: values.map(v => Math.max(0, best - v)), perfect,
      information_value: Math.max(0, perfect - best) };
  };
  const estimates = record.round?.estimates || [];
  const available = estimates.filter(e => validProbability(e.probability));
  const experts = available.map((e, i) => view(`expert-${i}`, e.expert?.name || e.model, e.probability));
  const personal = view("personal", "Your locked prediction", record.probability);
  const pool = available.length ? view("pool", "Expert pool", available.reduce((s, e) => s + e.probability, 0) / available.length) : null;
  // Split at every crossing, then merge boundaries that do not change the optimum.
  const cuts = [0, 1];
  options.forEach((a, i) => options.slice(i + 1).forEach(b => {
    const slope = a.yes - a.no - b.yes + b.no;
    if (slope !== 0) {
      const p = (b.no - a.no) / slope;
      if (p > 0 && p < 1) cuts.push(p);
    }
  }));
  const sorted = [...new Set(cuts)].sort((a, b) => a - b), regimes = [];
  for (let i = 1; i < sorted.length; i++) {
    const low = sorted[i - 1], high = sorted[i], winners = winnersAt((low + high) / 2);
    const last = regimes.at(-1);
    if (last && JSON.stringify(last.winners) === JSON.stringify(winners)) last.high = high * 100;
    else regimes.push({ low: low * 100, high: high * 100, winners });
  }
  const thresholds = regimes.slice(1).map(r => ({ probability: r.low, winners: winnersAt(r.low / 100) }));
  const shared = experts.length ? options.flatMap((_, i) => experts.every(e => e.winners.includes(i)) ? [i] : []) : [];
  return { method: "forecast-decision-v1", unit: draft.unit.trim(), options, personal, pool, experts,
    coverage: available.length, total: record.round?.models?.length || estimates.length,
    excluded: estimates.filter(e => !validProbability(e.probability)).map(e => ({ model: e.model, status: e.status, reason: e.reason })),
    shared, regimes, thresholds, endpoints: [0, 100].map(probability => ({ probability, winners: winnersAt(probability / 100) })) };
}
