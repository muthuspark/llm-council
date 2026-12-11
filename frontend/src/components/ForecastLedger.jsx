import { Region } from "./Region";
import { useEffect, useState } from "react";
import { api } from "../api";
import { lazy, Suspense } from "react";
const CouncilBacktest = lazy(() => import("./CouncilBacktest"));
const percent = n => `${Number(n.toFixed(1))}%`;
const score = n => n == null ? "Unscored" : n.toFixed(3);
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

export default function ForecastLedger({ revision, busy, onSelect }) {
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
  return <Region className="decision-queue forecast-ledger" label="Forecast ledger">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Forecast ledger</button>
    {open && <>
      <Suspense fallback={<p role="status">Loading backtest tools…</p>}><CouncilBacktest revision={revision} busy={busy} onSelect={onSelect} /></Suspense>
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
  </Region>;
}

