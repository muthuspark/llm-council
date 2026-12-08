import { evaluateDecision } from "./decision.js";

export const cellKey = (o, c) => `o${o + 1}_c${c + 1}`;
export function decisionCells(brief) {
  return brief.options.flatMap((option, o) =>
    brief.criteria.map((criterion, c) => ({
      key: cellKey(o, c),
      option,
      criterion: criterion.name,
      o,
      c,
    })),
  );
}

// One shared assumption can be wrong across the entire council. Replace only the
// selected cell in responding experts, never fabricate an absent expert or reason.
export function applyAssumptions(assessments, overrides) {
  return assessments.map((a) => ({
    ...a,
    ratings: Object.fromEntries(
      Object.entries(a.ratings).map(([key, rating]) => [
        key,
        Object.hasOwn(overrides, key)
          ? { ...rating, score: overrides[key] }
          : rating,
      ]),
    ),
  }));
}

export function validAssumptions(brief, value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const keys = new Set(decisionCells(brief).map((cell) => cell.key));
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, score]) =>
        keys.has(key) &&
        (score === null ||
          (Number.isInteger(score) && score >= 0 && score <= 5)),
    ),
  );
}

export function outcomeText(result) {
  if (result.rows.every((row) => row.status === "blocked"))
    return "No option clears the required minima.";
  if (result.leaders.length > 1)
    return `Tied: ${result.leaders.join(" and ")}.`;
  if (result.leaders.length) return `${result.leaders[0]} leads.`;
  if (result.rows.some((row) => row.status === "unresolved"))
    return "Required minima remain unresolved; no clear leader.";
  return "No clear leader across the unknown ranges.";
}
const leaderSignature = (result) => JSON.stringify(result.leaders);

// Exhaustive, bounded search: at most 20 cells × 6 scores × 4 experts.
// These are possibilities, not probabilities, expected information gain, or advice
// that a low score is plausible. The user must define an observable scoring rubric.
export function evidenceTriage(brief, assessments, failed = []) {
  const weights = brief.criteria.map((c) => c.weight);
  const baseline = evaluateDecision(brief, assessments, weights, failed.length);
  const cells = decisionCells(brief).map((cell) => {
    const variants = Array.from({ length: 6 }, (_, score) => {
      const result = evaluateDecision(
        brief,
        applyAssumptions(assessments, { [cell.key]: score }),
        weights,
        failed.length,
      );
      return {
        score,
        result,
        changesLeader: leaderSignature(result) !== leaderSignature(baseline),
        changesGate:
          result.rows[cell.o].status !== baseline.rows[cell.o].status,
      };
    });
    const impact = variants.some((v) => v.changesLeader)
      ? 2
      : variants.some((v) => v.changesGate)
        ? 1
        : 0;
    const ratings = assessments.map((a) => a.ratings[cell.key]?.score);
    return {
      ...cell,
      variants,
      impact,
      unknown: ratings.some((s) => s == null),
      disputed: new Set(ratings).size > 1,
    };
  });
  cells.sort(
    (a, b) =>
      b.impact - a.impact ||
      Number(b.unknown) - Number(a.unknown) ||
      Number(b.disputed) - Number(a.disputed) ||
      a.o - b.o ||
      a.c - b.c,
  );
  return { baseline, cells };
}

export function triageReport(
  brief,
  assessments,
  failed,
  overrides,
  provenance,
) {
  const weights = brief.criteria.map((c) => c.weight);
  return {
    kind: "Council Evidence Triage hypothetical scenario",
    version: 1,
    warning:
      "Assumptions replace each selected cell across responding experts. Not observations, verified compliance, probabilities, or a new council conclusion. Saved assessments and synthesis are unchanged.",
    provenance,
    brief,
    assessments,
    missing_experts: failed,
    assumptions: decisionCells(brief)
      .filter((c) => Object.hasOwn(overrides, c.key))
      .map((cell) => ({
        option: cell.option,
        criterion: cell.criterion,
        score: overrides[cell.key],
      })),
    original: evaluateDecision(brief, assessments, weights, failed.length),
    hypothetical: evaluateDecision(
      brief,
      applyAssumptions(assessments, overrides),
      weights,
      failed.length,
    ),
  };
}
