export const emptyDecision = {
  options: ["", ""],
  criteria: [
    { name: "", weight: 5 },
    { name: "", weight: 5 },
  ],
};

// Model ratings are judgments. Unknown cells span the full scale, never zero-fill.
export function evaluateDecision(brief, assessments, weights, missingExperts = 0) {
  const total = weights.reduce((sum, value) => sum + value, 0);
  const rows = brief.options.map((name, o) => {
    let low = 0,
      high = 0;
    const cells = brief.criteria.map((criterion, c) => {
      const values = assessments.map(
        (a) => a.ratings[`o${o + 1}_c${c + 1}`]?.score,
      );
      const known = values.filter(
        (v) => Number.isInteger(v) && v >= 0 && v <= 5,
      );
      const missing = Math.max(1, values.length) - known.length;
      const sum = known.reduce((s, v) => s + v, 0);
      const count = values.length || 1;
      const lower = sum / count;
      const upper = (sum + missing * 5) / count;
      low += lower * weights[c];
      high += upper * weights[c];
      return {
        requirement: criterion.minimum == null ? null : {
          minimum: criterion.minimum,
          below: known.filter((v) => v < criterion.minimum).length,
          unknown: missing + missingExperts,
        },
        mean: known.length ? sum / known.length : null,
        missing,
        min: known.length ? Math.min(...known) : null,
        max: known.length ? Math.max(...known) : null,
        count: known.length,
      };
    });
    return {
      name,
      status: cells.some((c) => c.requirement?.below) ? "blocked"
        : cells.some((c) => c.requirement?.unknown) ? "unresolved" : "meets",
      cells,
      low: total ? low / total : null,
      high: total ? high / total : null,
    };
  });
  const possible = rows.filter((r) => r.status !== "blocked");
  const complete =
    total > 0 && possible.every((r) => Math.abs(r.high - r.low) < 1e-9);
  const max = Math.max(...possible.map((r) => r.low ?? -Infinity));
  const leaders = total ? possible.filter((r) => Math.abs(r.low - max) < 1e-9) : [];
  const clear =
    leaders.length === 1 &&
    leaders[0].status === "meets" &&
    possible.every((r) => r === leaders[0] || leaders[0].low > r.high + 1e-9);
  return {
    rows,
    total,
    complete,
    leaders: complete && possible.every((r) => r.status === "meets")
      ? leaders.map((r) => r.name)
      : clear
        ? [leaders[0].name]
        : [],
  };
}

export function priorityChanges(brief, assessments, weights, current, missingExperts = 0) {
  if (current.leaders.length !== 1) return [];
  return brief.criteria.flatMap((criterion, c) => {
    const alternatives = [];
    for (let value = 0; value <= 10; value++) {
      if (value === weights[c]) continue;
      const changed = weights.map((w, i) => (i === c ? value : w));
      const result = evaluateDecision(brief, assessments, changed, missingExperts);
      if (
        result.leaders.length === 1 &&
        result.leaders[0] !== current.leaders[0]
      )
        alternatives.push({
          criterion: criterion.name,
          index: c,
          value,
          winner: result.leaders[0],
          distance: Math.abs(value - weights[c]),
        });
    }
    return alternatives
      .sort((a, b) => a.distance - b.distance || a.value - b.value)
      .slice(0, 1);
  });
}

export function decisionError(brief) {
  if (
    brief.options.some((o) => !o.trim()) ||
    brief.criteria.some((c) => !c.name.trim())
  )
    return "Name every option and criterion before comparing.";
  for (const names of [brief.options, brief.criteria.map((c) => c.name)])
    if (
      new Set(names.map((n) => n.trim().toLocaleLowerCase())).size !==
      names.length
    )
      return "Use distinct option and criterion names.";
  if (brief.criteria.some((c) => c.minimum != null &&
    (!Number.isInteger(c.minimum) || c.minimum < 1 || c.minimum > 5)))
    return "Required minima must be whole numbers from 1 to 5.";
  if (!brief.criteria.some((c) => c.weight > 0))
    return "Give at least one criterion a priority above zero.";
  return "";
}
