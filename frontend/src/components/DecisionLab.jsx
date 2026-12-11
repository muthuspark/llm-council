import { Region } from "./Region";
import { useState } from "react";
import { evaluateDecision, priorityChanges } from "../decision";
import { modelName } from "../models";

const number = (value) => value.toFixed(2);
export default function DecisionLab({
  brief,
  assessments,
  failed = [],
  renderReason,
}) {
  const original = brief.criteria.map((c) => c.weight);
  const [weights, setWeights] = useState(original);
  const [expert, setExpert] = useState("all");
  const selected =
    expert === "all"
      ? assessments
      : assessments.filter((a) => a.model === expert);
  const result = evaluateDecision(brief, selected, weights, failed.length);
  const changes = priorityChanges(brief, selected, weights, result, failed.length);
  const [cell, setCell] = useState(null);
  const hasRequirements = brief.criteria.some((c) => c.minimum != null);
  const scenario = weights.some((w, i) => w !== original[i]);
  return (
    <Region className="decision-lab" label="Decision Lab">
      <div className="decision-lab-heading">
        <div>
          <span className="eyebrow">DECISION LAB</span>
          <h3>See what changes your choice</h3>
        </div>
        <span className="decision-scenario">
          {scenario ? "What-if priorities" : "Original priorities"}
        </span>
      </div>
      <p>
        Change what matters to you. Scores recalculate instantly using the saved
        assessments, with no model calls.
      </p>
      <p>
        Scores are first-round model judgments, not measured performance.
        Inspect the reasons and peer critiques before choosing.
      </p>
      <div className="decision-priorities">
        {brief.criteria.map((criterion, c) => (
          <label key={c}>
            <span>
              {criterion.name}
              <output>{weights[c]} / 10</output>
            </span>
            <input
              type="range"
              min="0"
              max="10"
              step="1"
              value={weights[c]}
              aria-label={`${criterion.name} priority`}
              onChange={(e) =>
                setWeights(
                  weights.map((w, i) => (i === c ? Number(e.target.value) : w)),
                )
              }
            />
          </label>
        ))}
      </div>
      <div className="decision-view-controls">
        <label>
          Assessment view
          <select
            aria-label="Assessment view"
            value={expert}
            onChange={(e) => setExpert(e.target.value)}
          >
            <option value="all">
              All {assessments.length} experts, equal weight
            </option>
            {assessments.map((a) => (
              <option key={a.model} value={a.model}>
                {modelName(a.model)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="quiet-button"
          disabled={!scenario && expert === "all"}
          onClick={() => {
            setWeights(original);
            setExpert("all");
          }}
        >
          Reset exploration
        </button>
      </div>
      <div
        className="decision-verdict"
        role="status"
        aria-label="Decision outcome"
      >
        {!result.total
          ? "Choose at least one priority above zero."
          : result.rows.every((r) => r.status === "blocked")
            ? "No option clears the required minima. Inspect the judgments or reconsider the options."
          : hasRequirements && !result.leaders.length && result.rows.some((r) => r.status === "unresolved")
            ? "No eligible leader: unresolved required minima need evidence or missing expert assessments."
          : result.leaders.length > 1
            ? `Tied on these priorities: ${result.leaders.join(" and ")}.`
            : result.leaders.length
              ? `${result.leaders[0]} leads on these priorities${result.complete ? "." : ", even across the unknown score ranges."}`
              : "Missing evidence could change the leader. No clear choice yet."}
      </div>
      {hasRequirements && (
        <p className="decision-exploration-note">
          Required minima stay fixed during exploration, even at zero priority.
          Any below-minimum rating blocks an option; unknown or missing assessments
          leave it unresolved. Status reflects the selected expert view, not verified compliance.
        </p>
      )}
      {(scenario || expert !== "all") && (
        <p className="decision-exploration-note">
          This exploration changes the matrix only. The synthesis below uses the
          original priorities and full council.
        </p>
      )}
      {!!failed.length && (
        <p className="inline-warning">
          Missing assessments: {failed.map(modelName).join(", ")}. This
          comparison covers only responding experts.
        </p>
      )}
      <Region as="div"
        className="decision-table-scroll"
        tabIndex={0}
        role="region"
        label="Option comparison, scroll horizontally on small screens"
      >
        <table className="decision-table">
          <caption>
            Fit to each criterion, 0–5. Select a score to inspect every reason.
          </caption>
          <thead>
            <tr>
              <th scope="col">Option</th>
              {brief.criteria.map((c, i) => (
                <th scope="col" key={i}>
                  {c.name}
                  {!weights[i] && <small>Excluded from weighted fit</small>}
                  {c.minimum != null && <small>Required ≥ {c.minimum}/5</small>}
                </th>
              ))}
              <th scope="col">Weighted fit / 5</th>
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, o) => (
              <tr
                key={o}
                className={
                  result.leaders.includes(row.name) ? "decision-leading" : ""
                }
              >
                <th scope="row">{row.name}
                  {hasRequirements && <small className="decision-gate-status">{
                    row.status === "blocked" ? "Below required minimum" : row.status === "unresolved" ? "Requirement unresolved" : "Meets assessed minima"
                  }</small>}
                </th>
                {row.cells.map((score, c) => (
                  <td key={c}>
                    <button
                      type="button"
                      className="decision-cell"
                      aria-label={`Inspect ${row.name}, ${brief.criteria[c].name}`}
                      aria-expanded={cell?.o === o && cell?.c === c}
                      onClick={() =>
                        setCell(
                          cell?.o === o && cell?.c === c ? null : { o, c },
                        )
                      }
                    >
                      <strong>
                        {score.mean == null ? "Unknown" : number(score.mean)}
                      </strong>
                      {score.requirement && <small className="decision-gate-status">
                        {score.requirement.below ? `${score.requirement.below} below minimum`
                          : score.requirement.unknown ? `${score.requirement.unknown} unresolved`
                          : "Meets minimum"}
                      </small>}
                      <small>
                        {score.missing
                          ? `${score.missing} unknown`
                          : score.count > 1
                            ? `Range ${score.min}–${score.max}`
                            : "One assessment"}
                      </small>
                    </button>
                  </td>
                ))}
                <td className="decision-total">
                  <strong>
                    {row.low == null
                      ? "—"
                      : Math.abs(row.high - row.low) < 1e-9
                        ? number(row.low)
                        : `${number(row.low)}–${number(row.high)}`}
                  </strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Region>
      {cell && (
        <div className="decision-reasons">
          <h4>
            {brief.options[cell.o]} · {brief.criteria[cell.c].name}
          </h4>
          {brief.criteria[cell.c].minimum != null && <p>
            Required minimum: {brief.criteria[cell.c].minimum}/5. A single below-minimum judgment blocks this option, even if other experts disagree. Inspect the evidence before treating this as a real-world failure.
          </p>}
          {selected.map((a) => {
            const rating = a.ratings[`o${cell.o + 1}_c${cell.c + 1}`];
            return (
              <div key={a.model}>
                <strong>
                  {modelName(a.model)} ·{" "}
                  {rating.score == null ? "Unknown" : `${rating.score}/5`}
                </strong>
                {renderReason(rating.reason)}
              </div>
            );
          })}
          <button
            type="button"
            className="quiet-button"
            onClick={() => setCell(null)}
          >
            Close reasons
          </button>
        </div>
      )}
      <div className="decision-sensitivity">
        <h4>Where the choice flips</h4>
        {!result.total || result.leaders.length !== 1 ? (
          <p>
            Resolve the tie or missing evidence to explore changes in the
            leader.
          </p>
        ) : changes.length ? (
          <ul>
            {changes.map((change) => (
              <li key={change.index}>
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() =>
                    setWeights(
                      weights.map((w, i) =>
                        i === change.index ? change.value : w,
                      ),
                    )
                  }
                >
                  Set {change.criterion} to {change.value}/10: {change.winner}{" "}
                  leads
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            No single priority change from 0 to 10 produces a different sole
            leader. Combined changes or different assessments may still change
            the choice.
          </p>
        )}
      </div>
      <details className="decision-method">
        <summary>How to read this comparison</summary>
        <p>
          Each expert scores independently. Cells show the mean of known ratings
          and the range of expert opinions. Weighted fit averages each criterion
          across all selected experts, then applies your priorities. An unknown
          rating spans 0–5 in the total; it is never silently replaced with zero
          or omitted. A leader is shown only if it beats every other option
          across those unknown ranges. A tie uses the full precision, even when
          rounded totals look equal.
        </p>
        <p>
          Higher means better, including lower cost or risk. Zero-priority
          criteria are excluded from weighted fit only. Required minima still apply. Scores express model judgments, not measured
          accuracy, confidence, or independent evidence. Required minima use every selected expert rating, never the mean. Below-minimum options cannot lead; unresolved options remain potential competitors. A passing option leads only if its lower fit exceeds every other possible option’s upper fit. The original
          priorities and assessments stay saved with the answer. What-if changes
          and assessment views reset when you reopen the conversation; exports
          include the original record.
        </p>
      </details>
    </Region>
  );
}
