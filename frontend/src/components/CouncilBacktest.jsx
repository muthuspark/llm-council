import { Region } from "./Region";
import { useEffect, useState } from "react";
import { api } from "../api";

const score = n => n == null ? "Unscored" : n.toFixed(3);
const percent = n => `${Number(n.toFixed(1))}%`;
function validReport(r) {
  const numeric = n => n === null || typeof n === "number" && Number.isFinite(n);
  return r?.method === "council-backtest-v1" && typeof r.as_of === "string"
    && ["total_count", "eligible_count", "matched_count"].every(k => Number.isInteger(r[k]))
    && ["personal_brier", "full_brier", "lineup_brier"].every(k => numeric(r[k]))
    && Array.isArray(r.configurations) && r.configurations.every(c => typeof c.id === "string" && typeof c.name === "string" && c.settings && typeof c.settings.model === "string")
    && Array.isArray(r.selected) && r.selected.every(k => r.configurations.some(c => c.id === k))
    && Array.isArray(r.events) && r.events.every(e => typeof e.id === "string" && typeof e.event === "string" && ["personal", "full_pool", "lineup"].every(k => typeof e[k] === "number" && Number.isFinite(e[k])))
    && Array.isArray(r.excluded) && r.excluded.every(e => typeof e.event === "string" && typeof e.reason === "string")
    && Array.isArray(r.contributions) && r.contributions.every(c => typeof c.configuration === "string" && Number.isInteger(c.count) && ["with_brier", "without_brier", "improvement"].every(k => numeric(c[k])));
}
function exportReport(report) {
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = `council-backtest-${report.as_of}.json`; a.click(); URL.revokeObjectURL(url);
}

function Backtest({ revision, onSelect, busy }) {
  const [report, setReport] = useState(null), [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(true), [error, setError] = useState(""), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    api.backtest().then(r => {
      if (!validReport(r)) throw new Error("Could not read the backtest. Reload to try again.");
      if (active) { setReport(r); setSelected(r.selected); setError(""); setLoading(false); }
    }).catch(e => { if (active) { setError(e.message); setLoading(false); } });
    return () => { active = false; };
  }, [revision, refresh]);
  const changed = report && (selected.length !== report.selected.length || selected.some(k => !report.selected.includes(k)));
  async function run() {
    setLoading(true); setError("");
    try {
      const r = await api.backtest(selected);
      if (!validReport(r)) throw new Error("Could not read the backtest. Reload to try again.");
      setReport(r);
    } catch (e) { setError(e.message); } finally { setLoading(false); }
  }
  return <div className="council-backtest">
    <h3>Which experts helped when reality answered?</h3>
    <p>Replay a council lineup against your locked, resolved forecasts. No new model calls or changes to your council settings.</p>
    <p className="reality-hint">Past outcomes do not prove future skill. Choosing a lineup after seeing results can overfit small, self-selected samples. Test promising lineups on new forecasts. Outcomes are user reported; related models can share errors.</p>
    {loading && <p role="status">Replaying saved forecasts…</p>}
    {error && <p role="alert">{error}{report && " Your last successful report and lineup are retained."}</p>}
    <button className="secondary-button" disabled={loading} onClick={() => { setLoading(true); setRefresh(n => n + 1); }}>Reload backtest and reset lineup</button>
    {report && <>
      {changed ? <p role="status">Lineup changed. Replay to update the matched comparison.</p> : <>
        <p><strong>{report.matched_count} matched resolved events</strong> of {report.total_count} saved forecasts · {report.eligible_count} eligible events · As of {report.as_of} UTC</p>
        <Region as="div" className="revision-table-scroll" role="region" label="Matched lineup scores" tabIndex={0}>
          <table className="revision-table"><caption>Mean Brier error on exactly the same events (lower is better)</caption><thead><tr><th>Prediction</th><th>Mean error</th></tr></thead>
            <tbody><tr><th>Your locked prediction</th><td>{score(report.personal_brier)}</td></tr><tr><th>Full identifiable expert pool</th><td>{score(report.full_brier)}</td></tr><tr><th>Selected lineup</th><td>{score(report.lineup_brier)}</td></tr></tbody>
          </table>
        </Region>
      </>}
      <fieldset disabled={loading}>
        <legend>Choose saved expert configurations</legend>
        <p>Scores include only events estimated by every selected configuration. Changing the lineup can change the cohort. Model, prompt, and sampling changes stay separate; random seeds do not.</p>
        {!report.configurations.length && <p>No identifiable expert forecasts yet. Lock a prediction below a completed answer, then ask experts for forecasts.</p>}
        {report.configurations.map(c => <div className="backtest-config" key={c.id}>
          <label><input type="checkbox" checked={selected.includes(c.id)} onChange={e => setSelected(e.target.checked ? [...selected, c.id] : selected.filter(k => k !== c.id))} />
            <span>{c.name} · {c.settings.model} · {c.id.slice(0, 8)}</span></label>
          <details><summary>Inspect saved settings for {c.name} ({c.id.slice(0, 8)})</summary><pre>{JSON.stringify(c.settings, null, 2)}</pre></details>
        </div>)}
        <button className="primary-button" disabled={!selected.length} onClick={run}>Replay selected lineup</button>
      </fieldset>
      {!selected.length && <p role="status">Select at least one configuration to replay a lineup.</p>}
      {!changed && <>
        {!report.matched_count && <p>No matched outcomes yet. Resolve forecasts after their deadlines, or choose configurations that estimated the same events. Missing estimates are never replaced with 50%.</p>}
        <p className="reality-hint">Brier error = (probability − outcome)². Zero is perfect; always predicting 50% scores 0.250. Pools are equal-weight means of saved, identifiable estimates. Estimates without a saved model identity are excluded; inspect event details and the export.</p>
        <details><summary>Audit matched events ({report.events.length})</summary>
          {report.events.map(e => <article className="commitment-queue-item" key={`${e.conversation_id}.${e.id}`}>
            <strong>{e.event}</strong><p>Happens if: {e.criterion}</p><p>Outcome: {e.outcome === "yes" ? "Happened" : "Did not happen"} · {e.deadline} UTC</p><p>{e.observations}</p>
            <p>You: {percent(e.personal)} · Full pool: {percent(e.full_pool)} · Selected: {percent(e.lineup)}</p>
            <p>Unidentified estimates excluded: {e.unidentified_estimates}</p>
            <button className="secondary-button" disabled={busy} onClick={() => onSelect(e.conversation_id, e.id)}>Inspect source forecast in {e.title}</button>
          </article>)}
        </details>
        <details><summary>Why forecasts were excluded ({report.excluded.length})</summary>
          {!report.excluded.length && <p>No exclusions.</p>}
          {report.excluded.map(e => <p key={`${e.conversation_id}.${e.id}`}><strong>{e.event}</strong>: {e.reason}</p>)}
        </details>
        <button className="secondary-button" disabled={loading} onClick={() => exportReport(report)}>Export backtest report</button>
      </>}
      <details><summary>Did adding each expert help the full pool?</summary>
        <p>For each configuration, compare the full pool with the same pool minus that expert, on the same events with at least two identifiable estimates. Positive improvement means adding the expert reduced error. Rows use different cohorts and must not be ranked against each other. This analysis is independent of your selected lineup.</p>
        <Region as="div" className="revision-table-scroll" role="region" label="Expert contribution scores" tabIndex={0}>
          <table className="revision-table backtest-contributions"><thead><tr><th>Saved configuration</th><th>Matched events</th><th>With expert</th><th>Without expert</th><th>Improvement from adding</th></tr></thead><tbody>
            {report.contributions.map(c => { const config = report.configurations.find(e => e.id === c.configuration); return <tr key={c.configuration}><th>{config?.name} <small>{config?.settings.model} · {c.configuration.slice(0, 8)}</small></th><td>{c.count}</td><td>{score(c.with_brier)}</td><td>{score(c.without_brier)}</td><td>{c.improvement == null ? "Unscored" : `${c.improvement > 0 ? "+" : ""}${score(c.improvement)}`}</td></tr>; })}
          </tbody></table>
        </Region>
        <p>Exact cohort IDs and per-event errors are included in the exported report. No automatic weights or claims of causality.</p>
      </details>
    </>}
  </div>;
}
export default function CouncilBacktest(props) {
  const [open, setOpen] = useState(false);
  return <Region label="Council Backtest Lab">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Backtest a council lineup</button>
    {open && <Backtest key={props.revision} {...props} />}
  </Region>;
}
