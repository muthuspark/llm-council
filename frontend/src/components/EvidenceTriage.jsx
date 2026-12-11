import { Region } from "./Region";
import { useMemo, useState } from "react";
import { api } from "../api";
import { evaluateDecision } from "../decision";
import { modelName } from "../models";
import {
  applyAssumptions,
  evidenceTriage,
  outcomeText,
  triageReport,
  validAssumptions,
} from "../triage";

function useStored(
  key,
  fallback,
  validate = (value) => (typeof value === "string" ? value : ""),
) {
  const [value, setValue] = useState(() => {
    try {
      return validate(JSON.parse(localStorage.getItem(key))) || fallback;
    } catch {
      return fallback;
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Still usable without storage. */
      }
    },
  ];
}

function EvidencePlan({
  cell,
  score,
  conversationId,
  sourceIndex,
  busy,
  onSaved,
}) {
  const key = `council.triage.test.${conversationId}.${sourceIndex}.${cell.key}.${score}`;
  const [plan, setPlan] = useStored(`${key}.plan`, "");
  const [criterion, setCriterion] = useStored(`${key}.criterion`, "");
  const [open, setOpen] = useState(!!plan || !!criterion);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const context = `Evidence Triage hypothesis, not an observation: ${cell.option} / ${cell.criterion} = ${score}/5 across responding experts.\nOther cells and all required minima stay saved. Model fit is not measured performance.\n\nUser-defined test: `;
  return (
    <div className="triage-plan">
      <button
        className="secondary-button"
        disabled={busy || saving}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Plan evidence check
      </button>
      {open && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || saving || !plan.trim() || !criterion.trim()) return;
            setSaving(true);
            setError("");
            setNotice("");
            try {
              const saved = await api.createExperiment(conversationId, {
                source_index: sourceIndex,
                plan: context + plan.trim(),
                criterion: criterion.trim(),
              });
              onSaved(saved);
              setPlan("");
              setCriterion("");
              setOpen(false);
              setNotice(
                "Evidence check saved below in Reality checks. Record observations there, then reconvene the council.",
              );
            } catch (err) {
              setError(err.message);
            } finally {
              setSaving(false);
            }
          }}
        >
          <p>
            This test targets{" "}
            <strong>
              {cell.option} · {cell.criterion} at {score}/5
            </strong>{" "}
            alone. Other sandbox assumptions are excluded from this test record.
          </p>
          <label>
            What will you observe?
            <textarea
              required
              maxLength={4000 - context.length}
              rows={3}
              value={plan}
              disabled={busy || saving}
              onChange={(e) => setPlan(e.target.value)}
              placeholder="Specify the source or test, sample, and timeframe. Define what this fit score means in observable terms."
            />
          </label>
          <label>
            What observable result would support this score?
            <textarea
              required
              maxLength={2000}
              rows={3}
              value={criterion}
              disabled={busy || saving}
              onChange={(e) => setCriterion(e.target.value)}
              placeholder="Use a concrete pass/fail condition. A fit score alone is not a measurement."
            />
          </label>
          <p className="reality-hint">
            Define the real-world rubric yourself. This calculation cannot tell
            you which observations justify a subjective 0–5 rating. Saving makes
            no model calls.
          </p>
          <button
            className="primary-button"
            disabled={busy || saving || !plan.trim() || !criterion.trim()}
          >
            {saving ? "Saving…" : "Save evidence check"}
          </button>
          {error && (
            <p className="inline-warning" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

export default function EvidenceTriage({
  brief,
  assessments,
  failed = [],
  conversationId,
  sourceIndex,
  sources = [],
  busy,
  onSaved,
  initialOpen = false,
}) {
  const { baseline, cells } = useMemo(
    () => evidenceTriage(brief, assessments, failed),
    [brief, assessments, failed],
  );
  const [overrides, setOverrides] = useStored(
    `council.triage.${conversationId}.${sourceIndex}`,
    {},
    (value) => validAssumptions(brief, value),
  );
  const [selectedKey, setSelectedKey] = useState(null);
  const [open, setOpen] = useState(initialOpen || Object.keys(overrides).length > 0);
  const selected = cells.find((c) => c.key === selectedKey) || cells[0];
  const weights = brief.criteria.map((c) => c.weight);
  const scenario = evaluateDecision(
    brief,
    applyAssumptions(assessments, overrides),
    weights,
    failed.length,
  );
  const active = cells.filter((c) => Object.hasOwn(overrides, c.key));
  const selectedScore = overrides[selected.key];
  const standalone = selected.variants.find((v) => v.score === selectedScore);
  const pivotal = cells.filter((c) => c.impact);
  function change(key, value) {
    const next = { ...overrides };
    if (value === "saved") delete next[key];
    else next[key] = value === "unknown" ? null : Number(value);
    setOverrides(next);
  }
  function exportScenario() {
    const record = triageReport(brief, assessments, failed, overrides, {
      conversation_id: conversationId,
      source_index: sourceIndex,
      sources,
    });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `council-assumptions-${sourceIndex}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  const cellButton = (cell) => (
    <button
      key={cell.key}
      className={`triage-cell-choice ${selected.key === cell.key ? "selected" : ""}`}
      aria-pressed={selected.key === cell.key}
      onClick={() => setSelectedKey(cell.key)}
    >
      <span>
        <strong>{cell.option}</strong> · {cell.criterion}
      </span>
      <small>
        {cell.impact === 2
          ? "Can change the leader or resolve a tie"
          : cell.impact === 1
            ? "Can change requirement status"
            : "No single-cell decision change"}
        {Object.hasOwn(overrides, cell.key) ? " · Assumed" : ""}
      </small>
    </button>
  );
  return (
    <Region className="evidence-triage" label="Evidence Triage">
      <button
        className="secondary-button"
        aria-expanded={open}
        autoFocus={initialOpen}
        onClick={() => setOpen(!open)}
      >
        Find the assumptions that could change this decision
      </button>
      {!open && (
        <p className="reality-hint">
          Find where evidence matters before spending time on more research.
        </p>
      )}
      {open && (
        <>
          <span className="eyebrow">EVIDENCE TRIAGE</span>
          <h3>What is worth checking next?</h3>
          <p>
            Test a shared mistake, even when every expert agrees. Each
            option/criterion is tried at every whole score from 0 to 5,
            replacing that cell across responding experts. Priorities and
            required minima stay fixed at their saved values.
          </p>
          <p className="reality-hint">
            This is possibility analysis, not a probability or a ranking of
            research value. Start with leader changes, then requirement changes;
            unknowns and dissent break ties. No estimate of plausibility,
            research cost, or causal effect is made. Scores are model judgments.
          </p>
          {!!failed.length && (
            <p className="inline-warning">
              Missing experts: {failed.map(modelName).join(", ")}. They stay
              missing in every scenario. Weighted fit covers responding experts;
              required minima remain unresolved where missing assessments
              matter.
            </p>
          )}
          <div
            className="triage-candidates"
            aria-label="Consequential assumptions"
          >
            {pivotal.length ? (
              pivotal.map(cellButton)
            ) : (
              <p>
                No single-cell change on this scale changes the leader or
                requirement status. Combined changes may still matter; explore
                all cells below.
              </p>
            )}
          </div>
          {cells.some((c) => !c.impact) && (
            <details>
              <summary>
                Explore other cells ({cells.filter((c) => !c.impact).length})
              </summary>
              <div className="triage-candidates">
                {cells.filter((c) => !c.impact).map(cellButton)}
              </div>
            </details>
          )}
          <div className="triage-focus" aria-label="Selected assumption">
            <h4>
              {selected.option} · {selected.criterion}
            </h4>
            <details>
              <summary>Inspect saved expert reasons</summary>
              {assessments.map((a) => (
                <div key={a.model}>
                  <strong>
                    {modelName(a.model)}:{" "}
                    {a.ratings[selected.key]?.score ?? "Unknown"}
                    {a.ratings[selected.key]?.score != null ? "/5" : ""}
                  </strong>
                  <p className="triage-reason">
                    {a.ratings[selected.key]?.reason || "No assessment."}
                  </p>
                </div>
              ))}
            </details>
            <p>Change this one cell alone, keeping every other saved rating:</p>
            <div className="triage-scale" aria-label="Single-cell outcomes">
              {selected.variants.map((v) => (
                <button
                  className="quiet-button"
                  key={v.score}
                  aria-pressed={selectedScore === v.score}
                  onClick={() => change(selected.key, String(v.score))}
                >
                  <strong>If {v.score}/5</strong>
                  <span>{outcomeText(v.result)}</span>
                  {brief.criteria[selected.c].minimum != null && (
                    <small>
                      {v.result.rows[selected.o].status === "blocked"
                        ? "Below minimum"
                        : v.result.rows[selected.o].status === "unresolved"
                          ? "Requirement unresolved"
                          : "Meets assessed minimum"}
                    </small>
                  )}
                </button>
              ))}
            </div>
            <label className="triage-select">
              Assumed fit for {selected.option}, {selected.criterion}
              <select
                aria-label="Assumed fit"
                value={
                  Object.hasOwn(overrides, selected.key)
                    ? selectedScore === null
                      ? "unknown"
                      : selectedScore
                    : "saved"
                }
                onChange={(e) => change(selected.key, e.target.value)}
              >
                <option value="saved">Use saved expert judgments</option>
                <option value="unknown">Unknown (0–5 range)</option>
                {Array.from({ length: 6 }, (_, score) => (
                  <option key={score} value={score}>
                    {score}/5 for every responding expert
                  </option>
                ))}
              </select>
            </label>
            {standalone && (
              <EvidencePlan
                key={`${selected.key}-${selectedScore}`}
                cell={selected}
                score={selectedScore}
                conversationId={conversationId}
                sourceIndex={sourceIndex}
                busy={busy}
                onSaved={onSaved}
              />
            )}
          </div>
          <div className="triage-scenario" aria-label="Hypothetical scenario">
            <h4>
              Combined hypothetical scenario ({active.length}{" "}
              {active.length === 1 ? "assumption" : "assumptions"})
            </h4>
            <p role="status" aria-label="Hypothetical outcome">
              {outcomeText(scenario)}
            </p>
            <p>
              Saved result: {outcomeText(baseline)} The matrix and synthesis
              above remain unchanged. This sandbox always uses the full
              responding council and saved priorities, regardless of the matrix
              view.
            </p>
            {active.length > 0 && (
              <Region as="div"
                className="revision-table-scroll"
                role="region"
                label="Saved and hypothetical fit"
                tabIndex={0}
              >
                <table className="revision-table">
                  <caption>
                    Fit bounds / 5. These calculations use saved priorities.
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Option</th>
                      <th scope="col">Saved</th>
                      <th scope="col">Hypothetical</th>
                    </tr>
                  </thead>
                  <tbody>
                    {scenario.rows.map((row, i) => (
                      <tr key={row.name}>
                        <th scope="row">{row.name}</th>
                        {[baseline.rows[i], row].map((entry, j) => (
                          <td key={j}>
                            {Math.abs(entry.high - entry.low) < 1e-9
                              ? entry.low.toFixed(2)
                              : `${entry.low.toFixed(2)}–${entry.high.toFixed(2)}`}
                            {brief.criteria.some((c) => c.minimum != null) && (
                              <small>
                                {entry.status === "blocked"
                                  ? "Below required minimum"
                                  : entry.status === "unresolved"
                                    ? "Requirement unresolved"
                                    : "Meets assessed minima"}
                              </small>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Region>
            )}
            {active.length > 0 && (
              <ul>
                {active.map((c) => (
                  <li key={c.key}>
                    {c.option} · {c.criterion}: {overrides[c.key] ?? "Unknown"}
                    {overrides[c.key] != null ? "/5" : ""}{" "}
                    <button
                      className="quiet-button"
                      aria-label={`Remove assumption ${c.option}, ${c.criterion}`}
                      onClick={() => change(c.key, "saved")}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="stress-test-buttons">
              <button
                className="quiet-button"
                disabled={!active.length}
                onClick={() => setOverrides({})}
              >
                Reset assumptions
              </button>
              <button className="secondary-button" onClick={exportScenario}>
                Export hypothetical scenario
              </button>
            </div>
            <p className="reality-hint">
              Draft assumptions stay in this browser. Export includes the exact
              saved brief, expert ratings, sources, missing experts, and both
              calculations. It does not create a council answer. Unknown spans
              0–5 and a below-minimum score still blocks an option, even at zero
              priority.
            </p>
          </div>
          <p className="reality-hint">
            After collecting observations, add them to your evidence brief and
            use Reassess with new evidence to obtain new independent ratings.
            Sandbox scores are never automatically passed off as observations.
          </p>
        </>
      )}
    </Region>
  );
}
