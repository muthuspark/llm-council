import { Region } from "./Region";
import { useState } from "react";
import ExperimentPlanner from "./ExperimentPlanner";
import { analyzeStakes, stakesError } from "../forecastDecision";

const emptyOption = () => ({ name: "", yes: "", no: "" });
const defaults = () => ({ unit: "", options: [emptyOption(), emptyOption()] });
const number = n => n.toLocaleString("en-US", { maximumSignificantDigits: 8 });
const pct = n => `${number(n)}%`;
export default function ForecastDecision({ record, conversationId, busy, onSaved }) {
  const key = `council.forecast-stakes.v1.${conversationId}.${record.id}`;
  const [open, setOpen] = useState(false), [storageError, setStorageError] = useState("");
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (typeof saved?.unit === "string" && Array.isArray(saved.options) && saved.options.length >= 2 && saved.options.length <= 6 &&
        saved.options.every(o => o && ["name", "yes", "no"].every(k => typeof o[k] === "string"))) return saved;
    } catch { /* Damaged local drafts must not prevent reading forecasts. */ }
    return defaults();
  });
  function update(next) {
    setDraft(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("This browser could not save your draft. Keep this tab open and export the completed analysis before leaving."); }
  }
  const validation = stakesError(draft), result = analyzeStakes(record, draft);
  const names = indices => indices.map(i => result.options[i].name).join(" / ");
  function edit(i, change) { update({ ...draft, options: draft.options.map((o, j) => j === i ? { ...o, ...change } : o) }); }
  function exportAnalysis() {
    const data = { kind: "Council Forecast Decision Lab", version: 1, exported_at: new Date().toISOString(),
      warning: "Exploration with user-entered payoffs and locked subjective probabilities. Assumes a binary event unaffected by the choice and additive utility, higher is better. Perfect information value is an upper bound, not the value of a proposed test. No commitment or verified outcome.",
      conversation_id: conversationId, forecast: record, draft, result };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `council-stakes-${record.id}.json`; a.click(); URL.revokeObjectURL(url);
  }
  return <Region className="forecast-decision" label="Forecast Decision Lab">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Turn this forecast into a decision</button>
    {open && <>
      <h4>What would you do differently?</h4>
      <p>Compare the net consequences of your options if this event happens or does not happen. Include costs in each payoff. Higher must always mean better, using the same unit and time horizon.</p>
      <p className="reality-hint">Use only when your choice does not change the event's probability. If launching changes the chance of success, create action-specific forecasts instead. Expected value assumes additive utility; use utility points when money does not capture your risk preferences or hard constraints.</p>
      {record.resolution && <p className="reality-hint">Historical exploration: this forecast is resolved. Calculations still use the original probabilities, never the known outcome.</p>}
      <label>Common payoff unit<input aria-label="Common payoff unit" maxLength={60} placeholder="e.g. net dollars over 12 months" value={draft.unit} onChange={e => update({ ...draft, unit: e.target.value })} /></label>
      <div className="stakes-options">
        {draft.options.map((o, i) => <fieldset key={i}>
          <legend>Option {i + 1}</legend>
          <label>Option name<input aria-label={`Option ${i + 1} name`} maxLength={80} value={o.name} onChange={e => edit(i, { name: e.target.value })} /></label>
          <label>Net payoff if event happens<input aria-label={`Option ${i + 1} payoff if happens`} type="number" step="any" min={-1e12} max={1e12} value={o.yes} onChange={e => edit(i, { yes: e.target.value })} /></label>
          <label>Net payoff if event does not happen<input aria-label={`Option ${i + 1} payoff if not`} type="number" step="any" min={-1e12} max={1e12} value={o.no} onChange={e => edit(i, { no: e.target.value })} /></label>
          <button className="quiet-button" disabled={draft.options.length <= 2} aria-label={`Remove option ${i + 1}`} onClick={() => update({ ...draft, options: draft.options.filter((_, j) => i !== j) })}>Remove</button>
        </fieldset>)}
      </div>
      <button className="secondary-button" disabled={draft.options.length >= 6} onClick={() => update({ ...draft, options: [...draft.options, emptyOption()] })}>Add payoff option</button>
      <p className="reality-hint">Drafts stay in this browser, scoped to this forecast. Export preserves your inputs and the exact forecast. Editing updates the analysis immediately.</p>
      {storageError && <p role="alert">{storageError}</p>}
      {validation ? <p role="status">{validation}</p> : result.error ? <p role="alert">{result.error}</p> : <>
        <h4>Choices implied by the predictions</h4>
        <p><strong>Your prediction favors: {names(result.personal.winners)}</strong> · Expected payoff: {number(result.personal.best)} {result.unit}.</p>
        <p>{result.coverage}/{result.total} expert estimates available. {result.pool ? `Pool favors: ${names(result.pool.winners)}.` : "No expert pool available; your prediction still works."}</p>
        {!!result.experts.length && <p>{result.shared.length ? `Best under every available expert: ${names(result.shared)}.` : "Expert disagreement changes the preferred choice. Inspect the individual predictions below."} Agreement is conditional on your payoffs, not proof of the best action. Missing experts are excluded.</p>}
        <Region as="div" className="decision-table-scroll" role="region" label="Expected payoff comparison" tabIndex={0}>
          <table><thead><tr><th>Prediction</th><th>Event chance</th>{result.options.map((o, i) => <th key={i}>{o.name}</th>)}<th>Best choice (ties shown)</th><th>Perfect information value, at most</th></tr></thead>
            <tbody>{[result.personal, ...(result.pool ? [result.pool] : []), ...result.experts].map(v => <tr key={v.id}>
              <th>{v.name}</th><td>{pct(v.probability)}</td>{v.values.map((n, i) => <td key={i}>{number(n)}</td>)}<td>{names(v.winners)}</td><td>{number(v.information_value)}</td>
            </tr>)}</tbody></table>
        </Region>
        <p className="reality-hint">All payoffs and information values use {result.unit}. Pool = unweighted mean of available estimates; correlated experts can share errors. Scroll the table to compare all options.</p>
        <h4>When would the decision change?</h4>
        {result.thresholds.length ? <ul>{result.thresholds.map((t, i) => <li key={i}>At {pct(t.probability)}: {names(t.winners)} tie for best.</li>)}</ul> : <p>No interior switching threshold. The same options are best throughout 0–100%.</p>}
        <ul>{result.regimes.map((r, i) => <li key={i}>Between {pct(r.low)} and {pct(r.high)}: {names(r.winners)}.</li>)}</ul>
        <p className="reality-hint">Ranges exclude their boundaries. Exactly 0% favors {names(result.endpoints[0].winners)}; exactly 100% favors {names(result.endpoints[1].winners)}. Thresholds are rounded for display; export retains calculation precision.</p>
        <details><summary>How much could better information be worth?</summary>
          <p>With your prediction, perfect advance knowledge has value at most <strong>{number(result.personal.information_value)} {result.unit}</strong>. It lets you choose the best option separately in each outcome. The difference from your current best expected payoff is an upper bound on the value of information.</p>
          <p>A real test is usually imperfect, delayed, or costly. This is not its expected value or a suggested research budget. A test only helps the modeled decision if its results can change what you choose. No test accuracy or causal effect is assumed.</p>
          <p>Expected payoff = p × payoff if happens + (1 − p) × payoff if not. Perfect information payoff = p × best happens payoff + (1 − p) × best does-not-happen payoff. Information value = perfect information payoff − current best expected payoff.</p>
          {!!result.excluded.length && <ul>{result.excluded.map((e, i) => <li key={i}>{e.model}: {e.status || "unavailable"}. {e.reason}</li>)}</ul>}
        </details>
        <button className="secondary-button" onClick={exportAnalysis}>Export decision analysis</button>
      </>}
      <ExperimentPlanner record={record} conversationId={conversationId} stakes={result} payoffDraft={draft} busy={busy} onSaved={onSaved} />
    </>}
  </Region>;
}
