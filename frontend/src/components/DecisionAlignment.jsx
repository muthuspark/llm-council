import { Region } from "./Region";
import { useState } from "react";
import { api } from "../api";
import { alignDecision, alignmentError } from "../alignment";

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fitText = (row) => Math.abs(row.high - row.low) < 1e-9
  ? row.low.toFixed(2) : `${row.low.toFixed(2)}–${row.high.toFixed(2)}`;

export default function DecisionAlignment({ brief, assessments, failed = [], saved,
  conversationId, sourceIndex, sources = [], busy, onSaved, initialOpen = false }) {
  const key = `council.alignment.${conversationId}.${sourceIndex}`;
  const defaults = () => ({ baseRevision: saved?.revision || 0,
    profiles: saved?.profiles || [
      { name: "", weights: brief.criteria.map((c) => c.weight) },
      { name: "", weights: brief.criteria.map((c) => c.weight) },
    ] });
  const [draft, setDraft] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (Number.isInteger(value?.baseRevision) && value.baseRevision >= 0 &&
        Array.isArray(value.profiles) && value.profiles.length >= 2 && value.profiles.length <= 6 &&
        value.profiles.every((p) => typeof p.name === "string" && p.name.length <= 80 &&
          Array.isArray(p.weights) && p.weights.length === brief.criteria.length &&
          p.weights.every((w) => Number.isInteger(w) && w >= 0 && w <= 10))) return value;
    } catch { /* A damaged draft must not prevent reading a saved result. */ }
    return defaults();
  });
  const [open, setOpen] = useState(initialOpen || !!saved);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  function update(next) {
    setDraft(next);
    setNotice("");
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { /* Server saving and export remain available. */ }
  }
  function edit(index, change) {
    update({ ...draft, profiles: draft.profiles.map((p, i) => i === index ? { ...p, ...change } : p) });
  }
  const validation = alignmentError(draft.profiles, brief);
  const result = alignDecision(brief, assessments, failed, draft.profiles);
  const dirty = !saved || !same(draft.profiles, saved.profiles);
  function exportRecord() {
    const record = {
      kind: "Council Decision Alignment", version: 1,
      warning: "User-entered priorities, not verified stakeholder consent. Model fit judgments, not measured utility. Equal stakeholder minimax regret among non-dominated eligible options. No probabilities or binding decision.",
      conversation_id: conversationId, source_index: sourceIndex,
      saved_revision: saved?.revision || 0, unsaved_changes: dirty,
      profiles: draft.profiles, brief, assessments, missing_experts: failed, sources, result,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `council-alignment-${sourceIndex}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
  return <Region className="decision-alignment" label="Decision Alignment">
    <button className="secondary-button" autoFocus={initialOpen} aria-expanded={open} onClick={() => setOpen(!open)}>
      Align stakeholder priorities
    </button>
    {open && <>
      <span className="eyebrow">DECISION ALIGNMENT</span>
      <h3>Find a choice people can live with</h3>
      <p>Enter each person's priorities together. Compare different values using the same saved expert judgments, without averaging away dissent.</p>
      <p className="reality-hint">Names and priorities are user reports, not verified consent. Everyone has equal standing. Global required minima stay fixed, including at zero priority. Original ratings and synthesis remain unchanged.</p>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (validation || busy || saving) return;
        setSaving(true); setError(""); setNotice("");
        try {
          const record = await api.saveAlignment(conversationId, {
            source_index: sourceIndex, expected_revision: draft.baseRevision,
            profiles: draft.profiles,
          });
          update({ profiles: record.profiles, baseRevision: record.revision });
          onSaved(record);
          setNotice("Alignment saved with this comparison. Review the trade-offs with each stakeholder before deciding.");
        } catch (err) { setError(err.message); }
        finally { setSaving(false); }
      }}>
        <div className="alignment-profiles">
          {draft.profiles.map((profile, i) => <fieldset key={i} disabled={busy || saving}>
            <legend>Stakeholder {i + 1}</legend>
            <label>Name or role
              <input aria-label={`Stakeholder ${i + 1} name`} maxLength={80} required
                value={profile.name} onChange={(e) => edit(i, { name: e.target.value })} />
            </label>
            {brief.criteria.map((criterion, c) => <label key={c}>
              <span>{criterion.name} <output>{profile.weights[c]} / 10</output></span>
              <input type="range" min="0" max="10" step="1"
                aria-label={`Stakeholder ${i + 1} ${criterion.name} priority`}
                value={profile.weights[c]} onChange={(e) => edit(i, {
                  weights: profile.weights.map((w, j) => j === c ? Number(e.target.value) : w),
                })} />
            </label>)}
            <button type="button" className="quiet-button" disabled={draft.profiles.length <= 2}
              onClick={() => update({ ...draft, profiles: draft.profiles.filter((_, j) => i !== j) })}
              aria-label={`Remove stakeholder ${i + 1}`}>Remove</button>
          </fieldset>)}
        </div>
        <button type="button" className="quiet-button" disabled={busy || saving || draft.profiles.length >= 6}
          onClick={() => update({ ...draft, profiles: [...draft.profiles,
            { name: "", weights: brief.criteria.map((c) => c.weight) }] })}>Add stakeholder</button>
        {validation && <p className="reality-hint" role="status">{validation}</p>}
        {!validation && <>
          <div role="status" aria-label="Alignment outcome" className="alignment-outcome">
            {result.ready ? result.shared.length
              ? <p><strong>Shared best fit: {result.shared.join(", ")}.</strong> These options are best or tied for every entered perspective.</p>
              : <p><strong>Smallest largest sacrifice: {result.compromises.join(", ")}.</strong> No option is best for everyone. This choice minimizes the largest gap from any stakeholder's best eligible fit.</p>
              : <p><strong>No defensible compromise calculation yet.</strong> {result.eligible.length ? "Unknown ratings, unresolved requirements, or missing experts need attention." : "No option clears the saved requirement gates."} Inspect expert reasons and gather evidence before negotiating a choice.</p>}
          </div>
          <p className="alignment-scroll-hint reality-hint">Scroll the table horizontally to compare all stakeholders.</p>
          <Region as="div" className="revision-table-scroll" role="region" label="Stakeholder trade-offs" tabIndex={0}>
            <table className="revision-table">
              <caption>Weighted fit / 5, then sacrifice from personal best / 5. Lower sacrifice is better.</caption>
              <thead><tr><th scope="col">Option</th>{draft.profiles.map((p, i) => <th scope="col" key={i}>{p.name.trim()}</th>)}<th scope="col">Assessment</th></tr></thead>
              <tbody>{brief.options.map((option, o) => {
                const row = result.views[0].result.rows[o];
                const tradeoff = result.rows?.find((r) => r.index === o);
                return <tr key={o}><th scope="row">{option}</th>
                  {result.views.map((v, i) => <td key={i}>{fitText(v.result.rows[o])}
                    <small>{tradeoff ? `Sacrifice ${tradeoff.regrets[i].toFixed(2)}` : "Sacrifice unavailable"}</small></td>)}
                  <td>{row.status === "blocked" ? "Below required minimum" : row.status === "unresolved" ? "Requirement unresolved" : brief.criteria.some((c) => c.minimum != null) ? "Meets assessed minima" : "Eligible for comparison"}
                    {result.dominated?.includes(option) && <small>Dominated: another option is at least as good for everyone and better for someone.</small>}
                    {result.compromises?.includes(option) && <small>Smallest largest sacrifice</small>}
                  </td></tr>;
              })}</tbody>
            </table>
          </Region>
          <p className="reality-hint">Each person's priorities are normalized by their own total. Sacrifice is the gap from their best eligible weighted fit, not emotional cost or a percentage. Unknown ranges are never filled with invented scores. A dominated option cannot win the compromise calculation. Ties stay visible. This method is a discussion aid, not a fairness guarantee.</p>
          {!!failed.length && <p className="inline-warning">Missing expert assessments: {failed.join(", ")}. Compromise calculation is withheld.</p>}
        </>}
        <div className="stress-test-buttons">
          <button className="primary-button" disabled={!!validation || busy || saving || !dirty}>{saving ? "Saving…" : "Save alignment"}</button>
          <button type="button" className="secondary-button" disabled={!!validation} onClick={exportRecord}>Export alignment</button>
          {saved && <button type="button" className="quiet-button" disabled={busy || saving}
            onClick={() => { update(defaults()); setError(""); }}>Restore saved alignment</button>}
        </div>
        <p className="reality-hint">{saved ? `Saved revision ${saved.revision}. ${dirty ? "You have unsaved changes." : "Matches saved priorities."}` : "Draft only until saved."} Drafts stay in this browser; saved priorities travel with the conversation and its export.</p>
        {error && <p className="inline-warning" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </form>
    </>}
  </Region>;
}
