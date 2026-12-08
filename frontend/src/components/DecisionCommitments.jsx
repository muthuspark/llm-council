import { useEffect, useState } from "react";
import { api } from "../api";
import OutcomeLearning from "./OutcomeLearning";

const states = { due: "Review due", upcoming: "Upcoming", reconsider: "Needs reconsideration", closed: "Closed" };
function useDraft(key, initial) {
  const [draft, setDraft] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === "object" && Object.keys(initial).every(k => typeof value[k] === "string") ? value : initial;
    } catch { return initial; }
  });
  function update(next) {
    setDraft(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Server saving remains available. */ }
  }
  function clear() {
    setDraft(initial);
    try { localStorage.removeItem(key); } catch { /* No server data depends on the draft. */ }
  }
  return [draft, update, clear];
}
function download(record) {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ kind: "Council Decision Commitment", version: 1,
    warning: "A personal decision and user-reported observations, not verified evidence or council approval.", ...record }, null, 2)], { type: "application/json" }));
  const link = document.createElement("a"); link.href = url; link.download = `council-commitment-${record.id}.json`; link.click();
  URL.revokeObjectURL(url);
}

export function DecisionQueue({ revision, busy, onSelect }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState("open");
  useEffect(() => {
    let active = true;
    api.listCommitments().then(result => {
      if (!Array.isArray(result?.items) || typeof result.today !== "string") throw new Error("Could not read the decision queue. Refresh to try again.");
      if (active) { setData(result); setError(""); } })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [revision, reload, open]);
  const attention = data?.items.filter(i => ["due", "reconsider"].includes(i.state)).length || 0;
  return <section className="decision-queue" aria-label="Decision review queue">
    <button className="secondary-button" aria-expanded={open} onClick={() => setOpen(!open)}>
      Decision review queue{attention ? ` · ${attention} need attention` : ""}
    </button>
    {open && <>
      <h3>Bring decisions back to reality</h3>
      <p>Review your commitments across conversations. Dates use the UTC calendar; this queue refreshes when opened. No background reminders are sent.</p>
      <label>Show decisions<select aria-label="Show decisions" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="open">All open</option><option value="attention">Need attention</option><option value="closed">Closed</option><option value="all">All decisions</option>
      </select></label>
      <button className="secondary-button" onClick={() => setReload(n => n + 1)}>Refresh decision queue</button>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading saved decisions…</p>}
      {data && <>
        <p className="reality-hint">As of {data.today} (UTC). {data.items.length} saved decisions.</p>
        {!data.items.some(i => filter === "all" || (filter === "closed" ? i.state === "closed" : filter === "attention" ? ["due", "reconsider"].includes(i.state) : i.state !== "closed")) && <p>No decisions in this view. Use “Commit to a decision” below a completed council answer to save your next action and review date.</p>}
        {data.items.filter(i => filter === "all" || (filter === "closed" ? i.state === "closed" : filter === "attention" ? ["due", "reconsider"].includes(i.state) : i.state !== "closed")).map(item => <article className="commitment-queue-item" key={item.id}>
          <strong>{item.choice}</strong><span>{states[item.state]}{item.review_on ? ` · ${item.review_on}` : ""}</span>
          <p>{item.owner}: {item.action}</p><p><strong>Reconsider if:</strong> {item.tripwire}</p>
          <button className="secondary-button" disabled={busy} onClick={() => onSelect(item.conversation_id, item.id)}>Open decision in {item.title}</button>
        </article>)}
      </>}
    </>}
  </section>;
}

function ReviewForm({ record, conversationId, busy, onSaved }) {
  const [draft, update, clear] = useDraft(`council.commitment-review.${conversationId}.${record.id}`, { observations: "", disposition: "continue", review_on: "" });
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const closed = record.reviews.at(-1)?.disposition === "close";
  if (closed) return <p>This commitment is closed. Its original decision and reviews are retained.</p>;
  return <form onSubmit={async e => {
    e.preventDefault(); if (busy || saving || !draft.observations.trim()) return;
    setSaving(true); setError("");
    try {
      const saved = await api.reviewCommitment(conversationId, record.id, { ...draft, expected_revision: record.revision,
        review_on: draft.disposition === "close" ? null : draft.review_on });
      onSaved(saved); clear();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }}>
    <h4>Review what actually happened</h4>
    <label>Observations and reasons for your next step<textarea aria-label="Observations and reasons for your next step" required rows={3} maxLength={12000} disabled={busy || saving} value={draft.observations} onChange={e => update({ ...draft, observations: e.target.value })} /></label>
    <label>Your next step<select aria-label="Your next step" disabled={busy || saving} value={draft.disposition} onChange={e => update({ ...draft, disposition: e.target.value })}>
      <option value="continue">Continue this decision</option><option value="reconsider">Reconsider this decision</option><option value="close">Close this commitment</option>
    </select></label>
    {draft.disposition !== "close" && <label>Next review date (UTC)<input type="date" required disabled={busy || saving} value={draft.review_on} onChange={e => update({ ...draft, review_on: e.target.value })} /></label>}
    <p className="reality-hint">Appends a dated user report. Original commitments and earlier reviews stay fixed. Saving makes no model calls.</p>
    <button className="primary-button" disabled={busy || saving || !draft.observations.trim()}>{saving ? "Saving review…" : "Save decision review"}</button>
    {error && <p className="inline-warning" role="alert">{error}</p>}
  </form>;
}

export default function DecisionCommitments({ conversationId, sourceIndex, records, busy, canRun, onSaved, onReload, onReassess, onLessonSaved, options }) {
  const [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [draft, update, clear] = useDraft(`council.commitment.${conversationId}.${sourceIndex}`, { choice: "", rationale: "", owner: "", action: "", tripwire: "", review_on: "" });
  const [notice, setNotice] = useState("");
  function saved(record) {
    onSaved(record);
    setNotice(record.reviews.length ? "Decision review saved. Earlier records are unchanged." : "Decision commitment saved. Find it in the decision review queue.");
  }
  const active = records.some(r => r.reviews.at(-1)?.disposition !== "close");
  return <section className="decision-commitments" aria-label="Decision commitments">
    {records.map(record => {
      const latest = record.reviews.at(-1);
      return <article className="commitment-record" id={`commitment-${record.id}`} tabIndex={-1} key={record.id}>
        <span className="eyebrow">YOUR DECISION · {latest?.disposition === "close" ? "CLOSED" : latest?.disposition === "reconsider" ? "RECONSIDER" : "OPEN"}</span>
        <h3>{record.choice}</h3><p><strong>Why:</strong> {record.rationale}</p>
        <p><strong>Owner:</strong> {record.owner}</p><p><strong>Next action:</strong> {record.action}</p>
        <p><strong>Reconsider if:</strong> {record.tripwire}</p>
        <p><strong>{latest?.disposition === "close" ? "Closed" : "Review on (UTC)"}:</strong> {latest?.disposition === "close" ? latest.created_at.slice(0, 10) : latest?.review_on || record.review_on}</p>
        <details><summary>Original commitment and exact council record</summary>
          <p>Committed {record.created_at}. Original review date: {record.review_on}. Your choice is not a council endorsement. Historical citations belong to this snapshot.</p>
          <pre>{JSON.stringify(record.baseline, null, 2)}</pre>
        </details>
        {record.reviews.length > 0 && <details open><summary>Saved decision reviews ({record.reviews.length})</summary>
          {record.reviews.map((review, i) => <div key={i} className="commitment-review"><strong>{review.created_at.slice(0, 10)} · {review.disposition}</strong><p>{review.observations}</p>{review.review_on && <p>Next review: {review.review_on}</p>}</div>)}
        </details>}
        <ReviewForm key={`${record.id}.${record.revision}`} record={record} conversationId={conversationId} busy={busy} onSaved={saved} />
        {latest && <OutcomeLearning conversationId={conversationId} record={record} busy={busy} onSaved={onLessonSaved} />}
        {onReassess && latest && <button className="secondary-button" disabled={busy || !canRun} onClick={() => onReassess(latest.observations)}>Reassess with latest saved review</button>}
        {onReassess && latest && <p className="reality-hint">Reassessment sends only the latest saved observations to the original comparison using your current council. Earlier reviews remain in this journal.</p>}
        {onReassess && latest && !canRun && <p className="reality-hint">Start Ollama and select an expert to reassess. Saving and reviewing commitments work offline from Ollama.</p>}
        <button className="secondary-button" onClick={() => download(record)}>Export decision commitment</button>
      </article>;
    })}
    {!active && <>
      <button className="secondary-button" disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)}>Commit to a decision</button>
      {open && <form onSubmit={async e => {
        e.preventDefault(); if (saving || busy || Object.values(draft).some(v => !v.trim())) return;
        setSaving(true); setError("");
        try { saved(await api.createCommitment(conversationId, { ...draft, source_index: sourceIndex })); clear(); setOpen(false); }
        catch (err) { setError(err.message); } finally { setSaving(false); }
      }}>
        <h3>Make the decision yours</h3>
        <p>Choose an action, name what would change your mind, and set a review date. This is your commitment, not council approval or verified compliance with required minima.</p>
        {[
          ["choice", "What have you decided?", 500], ["rationale", "Why this choice, despite the trade-offs?", 4000],
          ["owner", "Who owns the next action?", 120], ["action", "What is the next concrete action?", 2000],
          ["tripwire", "What observable condition would make you reconsider?", 2000],
        ].map(([key, label, max]) => <label key={key}>{label}{key === "choice" && options ? <select aria-label={label} required disabled={busy || saving} value={draft.choice} onChange={e => update({ ...draft, choice: e.target.value })}>
          <option value="">Choose an option</option>{options.map(o => <option key={o}>{o}</option>)}
        </select> : <textarea aria-label={label} rows={key === "owner" || key === "choice" ? 1 : 2} required maxLength={max} disabled={busy || saving} value={draft[key]} onChange={e => update({ ...draft, [key]: e.target.value })} />}</label>)}
        <label>First review date (UTC)<input type="date" required disabled={busy || saving} value={draft.review_on} onChange={e => update({ ...draft, review_on: e.target.value })} /></label>
        <p className="reality-hint">The original decision and council snapshot stay fixed. Reviews append observations. Dates can be in the past when recording an existing decision. No model calls or automatic reminders.</p>
        <button className="primary-button" disabled={busy || saving || Object.values(draft).some(v => !v.trim())}>{saving ? "Saving commitment…" : "Save decision commitment"}</button>
      </form>}
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="inline-warning" role="alert">{error}</p>}
    {(error || records.length > 0) && <button className="secondary-button" disabled={busy || saving} onClick={async () => {
      setError(""); try { await onReload(); } catch (err) { setError(err.message); }
    }}>Reload saved decisions</button>}
  </section>;
}
