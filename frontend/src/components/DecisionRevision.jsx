import { Region } from "./Region";
import { useState } from "react";
import { modelName } from "../models";

export function DecisionRevisionForm({ conversationId, index, busy, canRun, count, onRevise }) {
  const key = `council.revision.${conversationId}.${index}`;
  const [report, setReport] = useState(() => {
    try { return localStorage.getItem(key) || ""; } catch { return ""; }
  });
  const [open, setOpen] = useState(!!report);
  return (
    <Region className="decision-revision-form" label="Reassess this decision">
      <button className="secondary-button" disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Close reassessment" : "Reassess with new evidence"}
      </button>
      {open && <form onSubmit={async (event) => {
        event.preventDefault();
        if (report.trim() && !busy && canRun && await onRevise(report.trim())) {
          setReport(""); setOpen(false);
          try { localStorage.removeItem(key); } catch { /* No server data depends on the draft. */ }
        }
      }}>
        <h3>Would you still make the same choice?</h3>
        <p>Keep the saved options, priorities, and requirements. The council reads your new report and current evidence brief, then assesses again without seeing its previous ratings or conclusion.</p>
        <label htmlFor={`revision-${index}`}>What did you learn or what changed?</label>
        <textarea id={`revision-${index}`} rows={4} maxLength={12000} required disabled={busy}
          value={report} placeholder="Describe the observation, timeframe, and source. Flag which earlier facts it updates and what is still unknown."
          onChange={(event) => {
            setReport(event.target.value);
            try { localStorage.setItem(key, event.target.value); } catch { /* Server submission still works. */ }
          }} />
        <p className="reality-hint">Uses your current council, {count} local generations. Original interview answers and lessons stay fixed. Later conversation turns are excluded. Reports and sources remain unverified; a changed judgment does not prove the new evidence caused it.</p>
        {!canRun && <p className="inline-warning">Start local Ollama and select an expert to reassess. Your draft stays here.</p>}
        <button className="primary-button" disabled={busy || !canRun || !report.trim()}>Reassess saved comparison</button>
      </form>}
    </Region>
  );
}

const outcome = (result) => result.clear_leader?.join(", ") || "No sole eligible leader";
const score = (cell) => !cell ? "No assessment" : cell.score == null ? "Unknown" : `${cell.score}/5`;
const fit = (row) => Math.abs(row.lower - row.upper) < 1e-9 ? row.lower.toFixed(2) : `${row.lower.toFixed(2)}–${row.upper.toFixed(2)}`;
const status = { meets: "Meets assessed minima", unresolved: "Requirement unresolved", blocked: "Below required minimum" };

export function DecisionRevisionRecord({ revision, changes, provisional }) {
  if (!revision) return null;
  const hasRequirements = revision.baseline.decision.criteria.some(c => c.minimum != null);
  return (
    <Region className="decision-revision-record" label="Decision revision changes">
      <span className="eyebrow">DECISION REVISION</span>
      <h3>What changed after reassessment?</h3>
      <a href={`#answer-${revision.source_index}`}>Compare with answer {Math.floor(revision.source_index / 2) + 1}</a>
      <p>Same saved priorities and requirements. These are changes in model judgments, not measured improvement or proof of causation. Models and sampling can change the result.</p>
      {provisional && <p role="status" className="inline-warning">Reassessment is incomplete. Any changes below compare available first-round ratings only; they are not a completed council conclusion.</p>}
      {changes && <>
        <div className="revision-outcomes">
          <p><strong>Previous</strong>{outcome(changes.before)}</p>
          <p><strong>Reassessed</strong>{outcome(changes.after)}</p>
        </div>
        <Region as="div" className="revision-table-scroll" role="region" label="Before and after weighted fit" tabIndex={0}>
          <table className="revision-table">
            <thead><tr><th>Option</th><th>Previous fit / 5</th><th>Reassessed fit / 5</th></tr></thead>
            <tbody>{changes.before.weighted_fit_bounds_out_of_5.map((before, i) => {
              const after = changes.after.weighted_fit_bounds_out_of_5[i];
              return <tr key={i}><th scope="row">{before.option}</th>
                <td>{fit(before)}{hasRequirements && <small>{status[before.status]}</small>}</td>
                <td>{fit(after)}{hasRequirements && <small>{status[after.status]}</small>}</td></tr>;
            })}</tbody>
          </table>
        </Region>
        <p className="reality-hint">Previous responding experts: {changes.previous_experts.map(modelName).join(", ")}. Current responding experts: {changes.current_experts.map(modelName).join(", ")}. A missing response is not a zero score. Inspect generation settings when comparing the same expert identity.</p>
        {changes.settings_changed?.length > 0 && <p className="inline-warning">Model or generation settings changed for {changes.settings_changed.map(modelName).join(", ")}. This comparison also reflects those changes.</p>}
        <details className="revision-cell-changes">
          <summary>Inspect rating and reason changes ({changes.cells.length})</summary>
          {!changes.cells.length && <p>No first-round ratings or reasons changed.</p>}
          {changes.cells.map((cell, i) => <article key={i}>
            <h4>{cell.option} · {cell.criterion} · {modelName(cell.model)}</h4>
            <div className="revision-reasons">
              <div><strong>Previous: {score(cell.before)}</strong><p>{cell.before?.reason || "This expert did not provide an assessment."}</p></div>
              <div><strong>Reassessed: {score(cell.after)}</strong><p>{cell.after?.reason || "This expert did not provide an assessment."}</p></div>
            </div>
          </article>)}
        </details>
      </>}
      <details className="revision-provenance">
        <summary>Exact revision inputs and previous record</summary>
        <p>Chronological user reports, original interview and lessons, and the immutable previous assessment. Historical source references belong only to that record. Current sources are disclosed with this answer.</p>
        {revision.context.map((report, i) => <div key={i}><h4>User report {i + 1}</h4><p className="revision-report">{report}</p></div>)}
        <details><summary>Previous ratings, synthesis, sources, and settings</summary><pre>{JSON.stringify(revision.baseline, null, 2)}</pre></details>
      </details>
    </Region>
  );
}
