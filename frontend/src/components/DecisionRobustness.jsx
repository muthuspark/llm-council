import { Region } from "./Region";
import { useEffect, useState } from "react";
import { api } from "../api";
import { modelName } from "../models";

const fit = (row) => Math.abs(row.low - row.high) < 1e-9
  ? row.low.toFixed(2) : `${row.low.toFixed(2)}–${row.high.toFixed(2)}`;
const gate = (row) => row.status === "blocked" ? "Below required minimum"
  : row.status === "unresolved" ? "Requirement unresolved" : "Eligible under saved gates";

export default function DecisionRobustness({ conversationId, sourceIndex, initialOpen = false }) {
  const [open, setOpen] = useState(initialOpen);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(initialOpen);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!initialOpen) return;
    let active = true;
    api.robustness(conversationId, sourceIndex).then(value => {
      if (active) setReport(value);
    }).catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [conversationId, sourceIndex, initialOpen]);
  async function load() {
    setLoading(true); setError("");
    try { setReport(await api.robustness(conversationId, sourceIndex)); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }
  function download() {
    const record = { kind: "Council Decision Robustness", version: 1,
      warning: "Bounds on subjective model judgments, not factual guarantees or probabilities. Fixed saved priorities. Unknown cells vary independently over 0–5. Any convex mixture of experts is covered; unmodeled errors are not. Required minima are conservative model gates, not verified compliance.", ...report };
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = `council-robustness-${sourceIndex}.json`; link.click();
    URL.revokeObjectURL(url);
  }
  return <Region className="decision-robustness" label="Decision Robustness">
    <button className="secondary-button" autoFocus={initialOpen} aria-expanded={open} onClick={() => {
      setOpen(!open); if (!open && !report && !loading) load();
    }}>Test decision robustness</button>
    {open && <>
      <span className="eyebrow">DECISION ROBUSTNESS</span>
      <h3>Does the choice survive disagreement?</h3>
      <p>Keep each expert's judgments intact. Test every option against every rival, including the full range of unknown ratings, without averaging away dissent.</p>
      {loading && <p role="status">Checking all expert and option pairs…</p>}
      {error && <div role="alert"><p className="inline-warning">{error}</p>
        <button className="secondary-button" onClick={load} disabled={loading}>Retry robustness check</button></div>}
      {report && <>
        <div role="status" aria-label="Robustness outcome">
          {report.robust_best.length ? <p><strong>Never worse within these judgments: {report.robust_best.join(", ")}.</strong> No modeled expert or unknown-cell completion makes another potentially eligible option better. Ties are included.</p>
            : report.minimax.length ? <p><strong>Smallest worst-case sacrifice: {report.minimax.join(", ")}.</strong> At most {report.minimum_worst_regret.toFixed(2)} fit points behind the best rival within the modeled scenarios. This is a cautious decision rule, not a prediction.</p>
              : <p><strong>No option clears the saved requirement gates.</strong> Resolve unknown requirements or reconsider below-minimum judgments before selecting an option.</p>}
        </div>
        {!!report.missing_experts.length && <p className="inline-warning">Missing experts: {report.missing_experts.map(modelName).join(", ")}. Each missing expert spans the entire scale; no agreement is inferred.</p>}
        <p className="reality-hint">Original saved priorities. Lower worst sacrifice is better. Unknowns span 0–5. These are bounds on model judgments, not factual guarantees.</p>
        <p className="alignment-scroll-hint reality-hint">Scroll horizontally to inspect every expert.</p>
        <Region as="div" className="revision-table-scroll" role="region" label="Robustness comparison" tabIndex={0}>
          <table className="revision-table">
            <caption>Per-expert weighted fit / 5 and largest possible sacrifice / 5</caption>
            <thead><tr><th scope="col">Option</th>{report.rows[0].expert_fits.map((e) => <th scope="col" key={e.expert}>{modelName(e.expert)}{e.missing ? " (missing)" : ""}</th>)}<th scope="col">Worst sacrifice</th><th scope="col">Requirements</th></tr></thead>
            <tbody>{report.rows.map((row) => <tr key={row.option}>
              <th scope="row">{row.option}</th>{row.expert_fits.map((e) => <td key={e.expert}>{fit(e)}</td>)}
              <td>{row.worst_regret == null ? "Excluded" : row.worst_regret.toFixed(2)}{report.minimax.includes(row.option) && <small>Smallest worst sacrifice</small>}</td>
              <td>{gate(row)}{!!row.dominated_by.length && <small>Dominated by {row.dominated_by.join(", ")}</small>}{row.requirements.map((g) => <small key={g.criterion}>{g.criterion}: minimum {g.minimum}, {g.below} below, {g.unknown} unknown</small>)}</td>
            </tr>)}</tbody>
          </table>
        </Region>
        <h4>What could make each choice lose?</h4>
        <p className="reality-hint">Inspect a scenario attaining the bound. All tied worst cases are retained. Positive contributions favor the rival; negative contributions favor the option. Unknown endpoints are hypothetical, never observations. Unresolved options are diagnostic only, not selectable recommendations.</p>
        {report.rows.filter((r) => r.status !== "blocked").map((row) => <details className="robustness-witness" key={row.option}>
          <summary>{row.option}: {row.worst_regret.toFixed(2)} worst sacrifice</summary>
          {!row.witnesses.length && <p>No rival can score higher within these scenarios.</p>}
          {row.witnesses.map((w) => <div key={`${w.expert}-${w.rival}`}>
            <h4>{modelName(w.expert)}: {w.rival} ahead by {w.gap.toFixed(2)}</h4>
            {w.missing && <p className="inline-warning">This expert did not return an assessment. Every endpoint below is hypothetical.</p>}
            <ul>{w.terms.map((term) => <li key={term.criterion}>
              <strong>{term.criterion}</strong> (priority {term.weight}/10): {row.option} {term.candidate.low}{term.candidate.unknown ? " (unknown low)" : ""}, {w.rival} {term.rival.high}{term.rival.unknown ? " (unknown high)" : ""}. Contribution {term.contribution.toFixed(2)}.
              <p>{row.option}: {term.candidate.reason}</p><p>{w.rival}: {term.rival.reason}</p>
            </li>)}</ul>
          </div>)}
        </details>)}
        <details className="robustness-witness"><summary>How this is calculated</summary>
          <p>Worst-case sacrifice is the largest rival-minus-option weighted fit, floored at zero. Saved priorities are normalized by their total and stay independent of matrix exploration and stakeholder alignment. The bound covers each expert and any weighted mixture of their judgments. It assigns no probabilities and cannot protect against shared model errors or unmodeled facts.</p>
          <p>Uniformly dominated options cannot win the compromise calculation: another eligible option is never worse for any expert and strictly better for at least one, across the unknown ranges. Ties among the remaining choices stay visible.</p>
          <p className="reality-hint">Unknowns may be correlated in reality; independent ranges are deliberately conservative. Required minima stay fixed at zero priority. Unresolved rivals remain in the comparison because evidence could clear their gates. Use Evidence triage to plan an observation, then Reassess this decision to update the judgments.</p>
        </details>
        <button className="secondary-button" onClick={download}>Export robustness report</button>
      </>}
    </>}
  </Region>;
}
