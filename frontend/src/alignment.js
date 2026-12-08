import { evaluateDecision } from "./decision.js";

export function alignmentError(profiles, brief) {
  if (!Array.isArray(profiles) || profiles.length < 2 || profiles.length > 6)
    return "Use two to six stakeholder perspectives.";
  const names = new Set();
  for (const p of profiles) {
    if (typeof p.name !== "string" || !p.name.trim() || p.name.trim().length > 80)
      return "Give each stakeholder a name of up to 80 characters.";
    const name = p.name.trim().toLowerCase();
    if (names.has(name)) return "Use distinct stakeholder names.";
    names.add(name);
    if (!Array.isArray(p.weights) || p.weights.length !== brief.criteria.length ||
      p.weights.some((w) => !Number.isInteger(w) || w < 0 || w > 10) ||
      !p.weights.some((w) => w > 0))
      return "Give every stakeholder at least one priority above zero (whole numbers 0–10).";
  }
  return "";
}

// Everyone uses the same performance judgments; only preferences differ.
// Regret is distance from that person's best eligible fit, on the common 0–5 scale.
export function alignDecision(brief, assessments, failed, profiles) {
  const error = alignmentError(profiles, brief);
  if (error) return { error };
  const views = profiles.map((p) => ({ ...p,
    result: evaluateDecision(brief, assessments, p.weights, failed.length) }));
  const eligible = views[0].result.rows.flatMap((r, i) => r.status === "meets" ? [i] : []);
  const ready = !failed.length && assessments.length > 0 &&
    views.every((v) => v.result.rows.every((r) => r.status === "blocked" ||
      (r.status === "meets" && Math.abs(r.high - r.low) < 1e-9)));
  if (!ready || !eligible.length)
    return { views, eligible, ready: false, compromises: [], dominated: [], shared: [] };
  const best = views.map((v) => Math.max(...eligible.map((i) => v.result.rows[i].low)));
  const rows = eligible.map((i) => ({ index: i, name: brief.options[i],
    fits: views.map((v) => v.result.rows[i].low),
    regrets: views.map((v, p) => Math.max(0, best[p] - v.result.rows[i].low)) }));
  const dominated = rows.filter((row) => rows.some((other) => other !== row &&
    other.fits.every((fit, p) => fit >= row.fits[p] - 1e-9) &&
    other.fits.some((fit, p) => fit > row.fits[p] + 1e-9))).map((r) => r.name);
  const frontier = rows.filter((r) => !dominated.includes(r.name));
  const smallest = Math.min(...frontier.map((r) => Math.max(...r.regrets)));
  return { views, rows, eligible, ready: true, dominated,
    shared: rows.filter((r) => r.regrets.every((v) => v < 1e-9)).map((r) => r.name),
    compromises: frontier.filter((r) => Math.abs(Math.max(...r.regrets) - smallest) < 1e-9).map((r) => r.name) };
}
