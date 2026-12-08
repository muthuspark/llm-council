import { useEffect, useState } from "react";
import { api } from "../api";
import CouncilBacktest from "./CouncilBacktest";
import ForecastDecision from "./ForecastDecision";
import EvidenceUpdate from "./EvidenceUpdate";

const percent = n => `${Number(n.toFixed(1))}%`;
const score = n => n == null ? "Unscored" : n.toFixed(3);
const todayUTC = () => new Date().toISOString().slice(0, 10);
function validLedger(result) {
  const numberOrNull = n => n === null || typeof n === "number" && Number.isFinite(n);
  return typeof result?.today === "string" && Array.isArray(result.items)
    && result.items.every(r => r && ["id", "conversation_id", "title", "event", "deadline"].every(k => typeof r[k] === "string")
      && typeof r.probability === "number" && r.scores && numberOrNull(r.scores.pooled)
      && typeof r.scores.coverage === "number" && (!r.round || Array.isArray(r.round.models))
      && (!r.resolution || ["yes", "no", "void"].includes(r.resolution.outcome)))
    && result.summary && ["paired_count", "resolved_count", "void_count"].every(k => Number.isInteger(result.summary[k]))
    && ["personal_brier", "pooled_brier"].every(k => numberOrNull(result.summary[k]));
}
function useDraft(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved && Object.keys(initial).every(k => typeof saved[k] === "string") ? saved : initial;
    } catch { return initial; }
  });
  function update(next) {
    setValue(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Saving to the API remains available. */ }
  }
  return [value, update];
}
function pool(record) {
  const values = (record.round?.estimates || []).filter(e => e.probability !== null);
  return values.length ? values.reduce((sum, e) => sum + e.probability, 0) / values.length : null;
}
function brier(probability, outcome) {
  return ["yes", "no"].includes(outcome) ? (probability / 100 - (outcome === "yes" ? 1 : 0)) ** 2 : null;
}
function exportRecord(record) {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: "Council prospective forecast", version: 1, ...record }, null, 2)], { type: "application/json" }));
  const a = document.createElement("a"); a.href = url; a.download = `council-forecast-${record.id}.json`; a.click(); URL.revokeObjectURL(url);
}

export function ForecastLedger({ revision, busy, onSelect }) {
  const [open, setOpen] = useState(false), [data, setData] = useState(null), [error, setError] = useState("");
  const [reload, setReload] = useState(0), [filter, setFilter] = useState("open");
  useEffect(() => {
    if (!open) return;
    let active = true;
    api.listForecasts().then(result => {
      if (!validLedger(result)) throw new Error("Could not read forecasts. Refresh to try again.");
      if (active) { setData(result); setError(""); }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [open, revision, reload]);
  const items = data?.items.filter(r => filter === "all" || (filter === "open" ? !r.resolution : !!r.resolution)) || [];
  return <section className="decision-queue forecast-ledger" aria-label="Forecast ledger">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Forecast ledger</button>
    {open && <>
      <CouncilBacktest revision={revision} busy={busy} onSelect={onSelect} />
      <h3>Does the council improve your predictions?</h3>
      <p>Lock a forecast below a completed answer, return after its deadline, and report what happened. Unresolved and unresolvable forecasts never earn a score.</p>
      {data && <>
        <p><strong>{data.summary.paired_count} matched resolved events</strong> · Your mean Brier error: {score(data.summary.personal_brier)} · Expert pool: {score(data.summary.pooled_brier)}</p>
        <p className="reality-hint">Brier error = (probability − outcome)²; lower is better, 0 is perfect. Always predicting 50% scores 0.250. Both means use only the same resolved events with an expert estimate. {data.summary.resolved_count} scored outcomes, {data.summary.void_count} unresolvable. Small, self-selected samples and related local models do not establish expert skill. Outcomes are user reported.</p>
        <label>Show forecasts<select aria-label="Show forecasts" value={filter} onChange={e => setFilter(e.target.value)}><option value="open">Unresolved</option><option value="resolved">Resolved</option><option value="all">All forecasts</option></select></label>
        <p className="reality-hint">As of {data.today} (UTC). Refresh after a deadline passes. No background notifications.</p>
        {!items.length && <p>No forecasts in this view.</p>}
        {items.map(r => <article className="commitment-queue-item" key={r.id}>
          <strong>{r.event}</strong><p>{r.resolution ? `Resolved: ${r.resolution.outcome === "void" ? "unresolvable" : r.resolution.outcome === "yes" ? "happened" : "did not happen"}` : `${r.deadline <= data.today ? "Ready to resolve" : "Awaiting deadline"} · ${r.deadline} UTC`}</p>
          <p>You: {r.probability}% · Pool: {r.scores.pooled === null ? "No estimate" : percent(r.scores.pooled)} · Coverage: {r.scores.coverage}/{r.round?.models.length || 0}</p>
          <button className="secondary-button" disabled={busy} onClick={() => onSelect(r.conversation_id, r.id)}>Open forecast in {r.title}</button>
        </article>)}
      </>}
      {!data && !error && <p role="status">Loading forecasts…</p>}
      {error && <p role="alert">{error}</p>}
      <button className="secondary-button" onClick={() => setReload(n => n + 1)}>Refresh forecast ledger</button>
    </>}
  </section>;
}

function ForecastRecord({ record, conversationId, busy, canRun, onSaved, onCollect }) {
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const [draft, update] = useDraft(`council.forecast-resolution.${conversationId}.${record.id}`, { outcome: "", observations: "" });
  const [today, setToday] = useState(todayUTC);
  const pooled = pool(record), outcome = record.resolution?.outcome;
  async function act(operation) {
    if (working || busy) return;
    setWorking(true); setError("");
    try { onSaved(await operation()); } catch (err) { setError(err.message); } finally { setWorking(false); }
  }
  return <article className="commitment-record" id={`forecast-${record.id}`} tabIndex={-1}>
    <span className="eyebrow">LOCKED FORECAST · {record.resolution ? "RESOLVED" : "OPEN"}</span>
    <h3>{record.event}</h3>
    <p><strong>Happens if:</strong> {record.criterion}</p>
    <p><strong>Deadline:</strong> {record.deadline} (UTC) · Saved {record.created_at.slice(0, 10)}</p>
    <p><strong>Your prediction:</strong> {record.probability}%{pooled !== null && <> · <strong>Expert pool:</strong> {percent(pooled)}</>}</p>
    {record.round ? <>
      <p className="reality-hint">{record.round.estimates.filter(e => e.probability !== null).length}/{record.round.models.length} estimates available. Pool is their unweighted mean. Shared models can make errors together. The round is fixed; unavailable experts are excluded.</p>
      <details><summary>Independent expert probabilities and reasons</summary>
        {record.round.estimates.map(e => <div className="commitment-review" key={e.model}>
          <strong>{e.expert?.name || e.model}: {e.probability === null ? e.status === "abstained" ? "Abstained" : "Unavailable" : `${e.probability}%`}</strong>
          {e.expert?.model && <p className="reality-hint">{e.expert.model}</p>}<p>{e.reason}</p>
          {outcome && e.probability !== null && <p>Brier error: {score(brier(e.probability, outcome))}</p>}
        </div>)}
      </details>
    </> : !record.resolution && today < record.deadline && <>
      <p>Ask your currently selected experts to estimate independently from the frozen user reports and evidence. Your probability, prior council answers, and other estimates are withheld. Custom expert prompts still apply. One saved round per forecast.</p>
      <button className="secondary-button" disabled={busy || working || !canRun} onClick={() => act(() => onCollect(record.id))}>{working ? "Collecting independent forecasts…" : "Ask experts for forecasts"}</button>
      {!canRun && <p className="reality-hint">Start Ollama and select an expert to collect estimates. Forecast saving and resolution work without Ollama.</p>}
    </>}
    <ForecastDecision record={record} conversationId={conversationId} busy={busy || working} onSaved={onSaved} />
    <EvidenceUpdate record={record} conversationId={conversationId} busy={busy || working} onSaved={onSaved} />
    {record.resolution ? <>
      <p><strong>Outcome:</strong> {outcome === "void" ? "Unresolvable (excluded from scores)" : outcome === "yes" ? "Happened" : "Did not happen"}</p>
      <p>{record.resolution.observations}</p>
      <p>Your Brier error: {score(brier(record.probability, outcome))} · Pool: {pooled === null ? "Unscored" : score(brier(pooled, outcome))}</p>
    </> : today >= record.deadline ? <form onSubmit={e => {
      e.preventDefault(); if (!draft.outcome || !draft.observations.trim()) return;
      act(() => api.resolveForecast(conversationId, record.id, draft));
    }}>
      <h4>Resolve against the original criterion</h4>
      <label>Observed outcome<select aria-label="Observed outcome" required value={draft.outcome} disabled={busy || working} onChange={e => update({ ...draft, outcome: e.target.value })}>
        <option value="">Choose an outcome</option><option value="yes">Happened</option><option value="no">Did not happen</option><option value="void">Unresolvable or ambiguous</option>
      </select></label>
      <label>What happened, and what supports this outcome?<textarea aria-label="What happened, and what supports this outcome?" required rows={3} maxLength={12000} disabled={busy || working} value={draft.observations} onChange={e => update({ ...draft, observations: e.target.value })} /></label>
      <p className="reality-hint">The resolution will be fixed. Check the original terms; use unresolvable when evidence is missing or ambiguous. These are your reports, not independently verified facts.</p>
      <button className="primary-button" disabled={busy || working || !draft.outcome || !draft.observations.trim()}>{working ? "Saving…" : "Save final resolution"}</button>
    </form> : <p className="reality-hint">Resolution opens on {record.deadline} UTC. <button className="secondary-button" onClick={() => setToday(todayUTC())}>Check deadline</button></p>}
    {error && <p role="alert">{error}</p>}
    <details><summary>Frozen terms, context, and generation settings</summary><pre>{JSON.stringify(record, null, 2)}</pre></details>
    <button className="secondary-button" onClick={() => exportRecord(record)}>Export forecast</button>
  </article>;
}

export default function Forecasts({ conversationId, sourceIndex, records, busy, canRun, onSaved, onReload, onCollect }) {
  const [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const initial = () => ({ event: "", criterion: "", deadline: "", probability: "50", client_id: crypto.randomUUID() });
  const [draft, update] = useDraft(`council.forecast.${conversationId}.${sourceIndex}`, initial());
  return <section className="decision-commitments forecasts" aria-label="Prospective forecasts">
    {records.map(record => <ForecastRecord key={`${record.id}.${record.round?.created_at || ""}.${record.resolution?.created_at || ""}`} record={record} conversationId={conversationId} busy={busy} canRun={canRun} onSaved={onSaved} onCollect={onCollect} />)}
    <button className="secondary-button" aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Lock a prediction</button>
    {open && <form onSubmit={async e => {
      e.preventDefault(); if (busy || saving || !draft.event.trim() || !draft.criterion.trim()) return;
      setError("");
      if (draft.deadline <= todayUTC()) { setError("Choose a resolution date after today (UTC)."); return; }
      setSaving(true);
      try {
        onSaved(await api.createForecast(conversationId, { ...draft, source_index: sourceIndex, probability: Number(draft.probability) }));
        update(initial()); setOpen(false);
      } catch (err) { setError(err.message); } finally { setSaving(false); }
    }}>
      <h3>Make uncertainty measurable</h3>
      <p>Before acting, name one observable future event. Lock your own probability before seeing independent expert estimates. Terms and probabilities cannot be edited later.</p>
      <label>What future event are you predicting?<textarea aria-label="What future event are you predicting?" required rows={2} maxLength={1000} disabled={busy || saving} value={draft.event} onChange={e => update({ ...draft, event: e.target.value })} /></label>
      <label>Exactly what would count as happened?<textarea aria-label="Exactly what would count as happened?" required rows={2} maxLength={2000} placeholder="Example: At least 4 of 5 invited users finish the pilot unaided, according to the completion log." disabled={busy || saving} value={draft.criterion} onChange={e => update({ ...draft, criterion: e.target.value })} /></label>
      <label>Resolution deadline (UTC)<input aria-label="Resolution deadline (UTC)" required type="date" disabled={busy || saving} value={draft.deadline} onChange={e => update({ ...draft, deadline: e.target.value })} /></label>
      <label>Your probability (%)<input aria-label="Your probability (%)" required type="number" min={0} max={100} step={1} disabled={busy || saving} value={draft.probability} onChange={e => update({ ...draft, probability: e.target.value })} /></label>
      <p className="reality-hint">Choose a date after today (UTC). 0% means impossible; 50% equally likely; 100% certain. Saving makes no model calls. Predictions about already known outcomes defeat this exercise.</p>
      <button className="primary-button" disabled={busy || saving || !draft.event.trim() || !draft.criterion.trim()}>{saving ? "Saving…" : "Save locked forecast"}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {(records.length > 0 || error) && <button className="secondary-button" disabled={busy || saving} onClick={async () => { setError(""); try { await onReload(); } catch (err) { setError(err.message); } }}>Reload forecasts</button>}
  </section>;
}
