import { Region } from "./Region";
import { useState } from "react";
import { api } from "../api";

const number = n => n.toLocaleString("en-US", { maximumSignificantDigits: 8 });
const timestamp = value => `${value.slice(0, 19).replace("T", " ")} UTC`;
const today = () => new Date().toISOString().slice(0, 10);
function useEvidenceDraft(key, initial) {
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && Object.keys(initial).every(k => typeof saved[k] === "string")) return saved;
    } catch { /* Damaged drafts do not block saved records. */ }
    return initial;
  });
  const [error, setError] = useState("");
  function edit(next) {
    setDraft(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setError(""); }
    catch { setError("This browser could not retain your draft. Keep this tab open until it is saved to the workspace."); }
  }
  return [draft, edit, error];
}
function checked(result, id, requireObservation = false) {
  const update = result?.evidence_update, plan = update?.plan, baseline = update?.baseline;
  const text = value => typeof value === "string" && value.length > 0;
  const finite = value => typeof value === "number" && Number.isFinite(value);
  const probability = value => finite(value) && value >= 0 && value <= 100;
  const validOptions = Array.isArray(plan?.options) && plan.options.length >= 2 && plan.options.length <= 6 &&
    plan.options.every(o => o && text(o.name) && finite(o.yes) && finite(o.no));
  const validAction = action => action && Array.isArray(action.values) && action.values.length === plan.options.length &&
    action.values.every(finite) && finite(action.best) && Array.isArray(action.winners) && action.winners.length > 0 &&
    action.winners.every(i => Number.isInteger(i) && i >= 0 && i < plan.options.length);
  const observed = update?.observation;
  const validObservation = !observed ? !requireObservation : ["positive", "negative", "inconclusive"].includes(observed.outcome) &&
    text(observed.observations) && text(observed.created_at) && Array.isArray(update.analysis?.rows) &&
    update.analysis.rows.length === baseline?.priors?.length && update.analysis.rows.every(r => r && text(r.id) && text(r.name) &&
      probability(r.probability) && (r.posterior === null || probability(r.posterior)) && validAction(r.before) &&
      (r.after === null || validAction(r.after)));
  if (result?.id !== id || update?.version !== 1 || !text(update.created_at) || !validOptions ||
      !["name", "positive", "unit", "accuracy_basis"].every(k => text(plan[k])) ||
      !["sensitivity", "false_positive", "cost"].every(k => finite(plan[k])) ||
      !Number.isInteger(baseline?.coverage) || !Number.isInteger(baseline?.total) ||
      !Array.isArray(baseline?.priors) || !baseline.priors.length ||
      !baseline.priors.every(p => p && text(p.id) && text(p.name) && probability(p.probability)) || !validObservation)
    throw new Error("Could not read the saved evidence record. Reload forecasts before retrying; your draft is retained.");
  return result;
}

export function LockEvidencePlan({ record, conversationId, test, payoffDraft, busy, onSaved }) {
  const [open, setOpen] = useState(false), [working, setWorking] = useState(false), [error, setError] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [draft, edit, storageError] = useEvidenceDraft(`council.evidence-plan.${conversationId}.${record.id}`, { basis: "" });
  if (record.evidence_update) return <p role="status">A test is locked below this decision lab. Planning edits here cannot change that saved test.</p>;
  if (record.resolution || record.deadline <= today()) return <p className="reality-hint">Prospective test locking is closed for this forecast. Historical planning remains available.</p>;
  return <Region label="Lock evidence plan">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Run this test and track the decision</button>
    {open && <form onSubmit={async e => {
      e.preventDefault(); if (busy || working || !acknowledged || !draft.basis.trim()) return;
      setWorking(true); setError("");
      try {
        const result = await api.lockEvidencePlan(conversationId, record.id, {
          name: test.name, positive: test.positive, sensitivity: Number(test.sensitivity),
          false_positive: Number(test.falsePositive), cost: Number(test.cost),
          unit: payoffDraft.unit, options: payoffDraft.options.map(o => ({ name: o.name, yes: Number(o.yes), no: Number(o.no) })),
          accuracy_basis: draft.basis, prospective: true,
        });
        onSaved(checked(result, record.id));
      } catch (err) { setError(err.message); } finally { setWorking(false); }
    }}>
      <h4>Freeze the plan before seeing the result</h4>
      <p>Locks this test, accuracy assumptions, cost, payoffs, and currently available priors in the workspace. One test per forecast; later expert estimates and planning edits will not enter this record. Return before {record.deadline} UTC to report the result.</p>
      {!record.round && <p className="inline-warning">No expert round is saved. Only your personal prior will be frozen. Collect expert forecasts first if you want their updates included.</p>}
      <label>What supports these accuracy estimates?<textarea aria-label="What supports these accuracy estimates?" required rows={3} maxLength={2000} value={draft.basis} disabled={busy || working} onChange={e => edit({ basis: e.target.value })} /></label>
      <p className="reality-hint">Include validation data or explain that these are hypothetical assumptions. Accuracy must apply to this event and population. An observation cannot validate the assumed accuracy.</p>
      <label className="evidence-ack"><input type="checkbox" checked={acknowledged} disabled={busy || working} onChange={e => setAcknowledged(e.target.checked)} />I have not seen the test result, and this evidence was not already used in these priors.</label>
      <p className="reality-hint">Use only for an action-independent event and a test that leaves the available choices and payoffs unchanged. This acknowledgement is your report, not a verified timestamp of when you learned the result.</p>
      {storageError && <p role="alert">{storageError}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="primary-button" disabled={busy || working || !acknowledged || !draft.basis.trim()}>{working ? "Locking…" : "Lock test assumptions"}</button>
    </form>}
  </Region>;
}

export default function EvidenceUpdate({ record, conversationId, busy, onSaved }) {
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  const [draft, edit, storageError] = useEvidenceDraft(`council.evidence-observation.${conversationId}.${record.id}`, { outcome: "", observations: "" });
  const update = record.evidence_update;
  if (!update) return null;
  const { plan, baseline, observation, analysis } = update;
  const personal = analysis?.rows.find(r => r.id === "personal");
  const names = indices => indices.map(i => plan.options[i].name).join(" / ");
  const closed = record.resolution || record.deadline <= today();
  function download() {
    const data = { kind: "Council Evidence-to-Decision", version: 1, conversation_id: conversationId,
      forecast_id: record.id, evidence_update: update,
      warning: "User-reported observation; probabilities conditional on unverified frozen test accuracy. One signal, no sequential or correlated evidence updates. Original forecast and scoring unchanged. No automatic action or commitment." };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `council-evidence-update-${record.id}.json`; a.click(); URL.revokeObjectURL(url);
  }
  return <Region className="forecast-decision evidence-update" label="Evidence-to-Decision">
    <span className="eyebrow">{observation ? "OBSERVATION RECORDED" : "AWAITING TEST RESULT"}</span>
    <h4>{plan.name}: from evidence to action</h4>
    <p><strong>Positive means:</strong> {plan.positive}</p>
    <p>Locked {timestamp(update.created_at)} · {baseline.coverage}/{baseline.total} expert estimates frozen.</p>
    <details><summary>Frozen assumptions and payoffs</summary>
      <p>Sensitivity: {number(plan.sensitivity)}% · False positive rate: {number(plan.false_positive)}% · Cost: {number(plan.cost)} {plan.unit}</p>
      <p><strong>Accuracy basis:</strong> {plan.accuracy_basis}</p>
      <Region as="div" className="decision-table-scroll" role="region" label="Frozen test payoffs" tabIndex={0}>
        <table><thead><tr><th>Option</th><th>Event happens</th><th>Does not happen</th></tr></thead>
          <tbody>{plan.options.map((o, i) => <tr key={i}><th>{o.name}</th><td>{number(o.yes)}</td><td>{number(o.no)}</td></tr>)}</tbody></table>
      </Region>
    </details>
    {observation ? <>
      <p><strong>Reported result: {observation.outcome}</strong> · Saved {timestamp(observation.created_at)}</p>
      <p className="evidence-observations">{observation.observations}</p>
      <h4>Does this evidence change the action?</h4>
      {personal?.after && <p role="status"><strong>{JSON.stringify(personal.before.winners) === JSON.stringify(personal.after.winners) ? "Best action unchanged" : "Best action changes"}: {names(personal.before.winners)} → {names(personal.after.winners)}</strong> using your prior, now {number(personal.posterior)}%.</p>}
      {observation.outcome === "inconclusive" && <p role="status">Inconclusive evidence: no probability update or new action calculated. The original priors remain the reference.</p>}
      <Region as="div" className="decision-table-scroll" role="region" label="Observed evidence decision changes" tabIndex={0}>
        <table><thead><tr><th>Prediction</th><th>Original chance</th><th>Updated chance</th><th>Best action before</th><th>Best action after</th></tr></thead>
          <tbody>{analysis.rows.map(r => <tr key={r.id}><th>{r.name}</th><td>{number(r.probability)}%</td><td>{r.posterior === null ? observation.outcome === "inconclusive" ? "Not updated" : "Impossible under frozen assumptions" : `${number(r.posterior)}%`}</td><td>{names(r.before.winners)}</td><td>{r.after ? names(r.after.winners) : "No action calculated"}</td></tr>)}</tbody></table>
      </Region>
      {analysis.rows.some(r => r.signal_chance === 0) && <p role="status">An impossible result contradicts a frozen prior or test assumption. Review the model; no posterior can be calculated for that row.</p>}
      <p className="reality-hint">Scroll the table to compare actions. The pool is updated as its own prior, not an average of updated experts. These are mathematical updates under your assumptions, not new expert endorsements or verified probabilities. Ties are shown.</p>
    </> : closed ? <p role="status">The forecast deadline or resolution has closed prospective observation entry. The locked plan remains inspectable.</p> : <form onSubmit={async e => {
      e.preventDefault(); if (busy || working || !draft.outcome || !draft.observations.trim()) return;
      setWorking(true); setError("");
      try { onSaved(checked(await api.observeEvidence(conversationId, record.id, draft), record.id, true)); }
      catch (err) { setError(err.message); } finally { setWorking(false); }
    }}>
      <label>Observed test result<select aria-label="Observed test result" required disabled={busy || working} value={draft.outcome} onChange={e => edit({ ...draft, outcome: e.target.value })}>
        <option value="">Choose the result</option><option value="positive">Positive</option><option value="negative">Negative</option><option value="inconclusive">Inconclusive or invalid test</option>
      </select></label>
      <label>Observations and supporting record<textarea aria-label="Observations and supporting record" required rows={3} maxLength={12000} value={draft.observations} disabled={busy || working} onChange={e => edit({ ...draft, observations: e.target.value })} /></label>
      <p className="reality-hint">Record measurements and where they can be checked. Use inconclusive if the test was invalid or ambiguous. Saving is permanent; no second signal is applied. This test result does not resolve the predicted event.</p>
      <button className="primary-button" disabled={busy || working || !draft.outcome || !draft.observations.trim()}>{working ? "Saving…" : "Save result and update decision"}</button>
    </form>}
    {storageError && !observation && <p role="alert">{storageError}</p>}
    {error && <p role="alert">{error}</p>}
    <p className="reality-hint">Original forecasts, Brier scores, and council answers stay fixed. Test cost is sunk after observation and does not change the relative action payoffs. No commitment is made. Dependent evidence must not be counted again.</p>
    <details><summary>Update method and exact record</summary>
      <p>For a positive result: posterior = p × sensitivity / [p × sensitivity + (1 − p) × false positive rate]. Negative results use complementary rates. An impossible signal has zero denominator. Choose the highest expected payoff at each prior and posterior. The same frozen accuracy assumptions apply to every prior. Accuracy uncertainty is not modeled.</p>
      <pre>{JSON.stringify(update, null, 2)}</pre>
    </details>
    <button className="secondary-button" onClick={download}>Export evidence update</button>
  </Region>;
}
