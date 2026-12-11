import { Region } from "./Region";
import { useState } from "react";
import { LockEvidencePlan } from "./EvidenceUpdate";
import { analyzeExperiment, experimentError } from "../experimentValue";

const initial = () => ({ name: "", positive: "", sensitivity: "", falsePositive: "", cost: "" });
const num = n => n.toLocaleString("en-US", { maximumSignificantDigits: 8 });
export default function ExperimentPlanner({ record, conversationId, stakes, payoffDraft, busy, onSaved }) {
  const key = `council.experiment-value.v1.${conversationId}.${record.id}`;
  const [open, setOpen] = useState(false), [storageError, setStorageError] = useState("");
  const [draft, setDraft] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (saved && Object.keys(initial()).every(k => typeof saved[k] === "string")) return saved;
    } catch { /* A damaged draft cannot block the underlying decision. */ }
    return initial();
  });
  function edit(field, value) {
    const next = { ...draft, [field]: value }; setDraft(next);
    try { localStorage.setItem(key, JSON.stringify(next)); setStorageError(""); }
    catch { setStorageError("This browser could not save your test plan. Keep this tab open and export before leaving."); }
  }
  const error = experimentError(draft), result = analyzeExperiment(stakes, draft);
  const names = indices => indices.map(i => stakes.options[i].name).join(" / ");
  function download() {
    const data = { kind: "Council Experiment Planner", version: 1, exported_at: new Date().toISOString(),
      conversation_id: conversationId, forecast: record, payoff_draft: payoffDraft, stakes, test: draft, result,
      assumptions: "Hypothetical user-estimated test accuracy, constant across priors. Binary event and signal; action does not change event or test accuracy. Test arrives before choosing and does not change available options or payoffs. Cost includes delay and all consequences in the common additive utility unit. No observed result, verified accuracy, commitment, or forecast update." };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `council-experiment-${record.id}.json`; a.click(); URL.revokeObjectURL(url);
  }
  const unit = stakes.unit || "the common payoff unit";
  if (stakes.error && !open) return null;
  return <Region className="forecast-decision" label="Experiment planner">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>Is a test worth running?</button>
    {open && <>
      <h4>Price the evidence before collecting it</h4>
      <p>Describe one test with a positive or negative result. Estimate its accuracy from validation data or explore plausible assumptions. These numbers are your assumptions, not expert-verified accuracy.</p>
      <p className="reality-hint">The result must arrive before you choose, leave these options and payoffs available, and leave the event unchanged. Include delay and all test costs in {unit}. The same accuracy assumptions apply to every expert prior. Repeated or correlated tests need a different model.</p>
      {record.resolution && <p className="reality-hint">Historical exploration only: this event is resolved. This plan uses the original priors.</p>}
      <label>Test name<input aria-label="Test name" maxLength={300} value={draft.name} onChange={e => edit("name", e.target.value)} /></label>
      <label>What counts as a positive test result?<textarea aria-label="What counts as a positive test result?" rows={2} maxLength={300} value={draft.positive} onChange={e => edit("positive", e.target.value)} /></label>
      <div className="stakes-options">
        <label>Positive result when event happens (%)<input aria-label="Positive result when event happens (%)" type="number" min={0} max={100} step="any" value={draft.sensitivity} onChange={e => edit("sensitivity", e.target.value)} /><span className="reality-hint">Sensitivity: of cases where the event happens, how many test positive?</span></label>
        <label>Positive result when event does not happen (%)<input aria-label="Positive result when event does not happen (%)" type="number" min={0} max={100} step="any" value={draft.falsePositive} onChange={e => edit("falsePositive", e.target.value)} /><span className="reality-hint">False positive rate: of cases where it does not happen, how many test positive?</span></label>
      </div>
      <label>Total test cost ({unit})<input aria-label="Total test cost" type="number" min={0} max={1e12} step="any" value={draft.cost} onChange={e => edit("cost", e.target.value)} /></label>
      <p className="reality-hint">Draft stays in this browser for this forecast. Editing payoffs or assumptions recalculates immediately. Export preserves the complete plan.</p>
      {storageError && <p role="alert">{storageError}</p>}
      {error || result.error ? <p role="status">{error || result.error}</p> : <>
        <p role="status"><strong>{result.rows[0].net > 0 ? "Positive modeled net value" : result.rows[0].net < 0 ? "Test cost exceeds modeled benefit" : "Test breaks even in this model"}: {num(result.rows[0].net)} {unit}</strong> using your locked prediction.</p>
        <p>Before costs, this test adds {num(result.rows[0].gross)} {unit} over acting now. That is its break-even cost under your assumptions, not a spending recommendation.</p>
        <Region as="div" className="decision-table-scroll" role="region" label="Test value by prediction" tabIndex={0}>
          <table><thead><tr><th>Prediction</th><th>Act now</th><th>Benefit before cost</th><th>Net benefit after cost</th><th>Perfect information bound</th></tr></thead>
            <tbody>{result.rows.map(r => <tr key={r.id}><th>{r.name}</th><td>{names(r.current_winners)}</td><td>{num(r.gross)}</td><td>{num(r.net)}</td><td>{num(r.perfect_information_bound)}</td></tr>)}</tbody></table>
        </Region>
        <p className="reality-hint">All values use {unit}. Missing experts remain excluded. Scroll tables to inspect all columns.</p>
        {result.rows.map(r => <details key={r.id} open={r.id === "personal"}>
          <summary>Contingent actions: {r.name}</summary>
          <Region as="div" className="decision-table-scroll" role="region" label={`Test result actions: ${r.name}`} tabIndex={0}>
            <table><thead><tr><th>Test result</th><th>Chance of result</th><th>Updated event chance</th><th>Best action (ties shown)</th></tr></thead>
              <tbody>{r.branches.map(b => <tr key={String(b.positive)}><th>{b.positive ? "Positive" : "Negative"}</th><td>{num(b.chance * 100)}%</td><td>{b.posterior === null ? "Impossible under these assumptions" : `${num(b.posterior)}%`}</td><td>{b.posterior === null ? "No action calculated" : names(b.winners)}</td></tr>)}</tbody></table>
          </Region>
        </details>)}
        <details><summary>Calculation and limits</summary>
          <p>Bayes’ rule updates each prior separately: positive posterior = p × sensitivity / [p × sensitivity + (1 − p) × false positive rate]. Negative results use the complementary rates. Impossible results have no posterior and contribute zero.</p>
          <p>Test-informed payoff is the chance-weighted best payoff after each result. Benefit before cost subtracts the best payoff available now; net benefit also subtracts the test cost. Perfect information bounds the benefit before cost. Information has no decision value when it cannot improve the action. An inverted signal can still be informative.</p>
          <p>Changing assumptions can reverse the result. This is hypothetical planning, not observed evidence or a causal inference. No forecast, council judgment, or commitment is changed.</p>
        </details>
        <button className="secondary-button" onClick={download}>Export test plan</button>
        <LockEvidencePlan record={record} conversationId={conversationId} test={draft} payoffDraft={payoffDraft} busy={busy} onSaved={onSaved} />
      </>}
    </>}
  </Region>;
}
