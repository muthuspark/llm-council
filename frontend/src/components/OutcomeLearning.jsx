import { useEffect, useState } from "react";
import { api } from "../api";
import { MemoryRecord } from "./CouncilMemory";

const fields = [
  ["title", "Lesson name", 120],
  ["expected", "What did you expect to happen?", 2000],
  ["interpretation", "What explains the gap or confirms your expectation?", 2000],
  ["lesson", "What should the next council learn?", 3000],
  ["applies_when", "When should this lesson apply?", 1000],
  ["exceptions", "When could this lesson be wrong?", 1000],
];
const empty = Object.fromEntries(fields.map(([key]) => [key, ""]));

function LessonForm({ conversationId, record, reviewIndex, busy, onSaved }) {
  const key = `council.outcome-lesson.${conversationId}.${record.id}.${reviewIndex}`;
  const [draft, setDraft] = useState(() => {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && fields.every(([k]) => typeof value[k] === "string") ? Object.fromEntries(fields.map(([k]) => [k, value[k]])) : empty;
    } catch { return empty; }
  });
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  const [saved, setSaved] = useState(null);
  const review = record.reviews[reviewIndex];
  function update(field, value) {
    const next = { ...draft, [field]: value }; setDraft(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Saving to the server remains available. */ }
  }
  if (saved) return <>
    <p role="status">Outcome lesson saved to Council Memory. Select it in a future conversation to give every expert the lesson and its reported outcome.</p>
    <MemoryRecord record={saved} />
  </>;
  return <form className="outcome-lesson-form" onSubmit={async e => {
    e.preventDefault(); if (busy || saving || fields.some(([k]) => !draft[k].trim())) return;
    setSaving(true); setError("");
    try {
      const lesson = await api.learnFromOutcome(conversationId, record.id, { ...draft, review_index: reviewIndex, expected_revision: record.revision });
      setSaved(lesson);
      try { localStorage.removeItem(key); } catch { /* The lesson is already durable. */ }
      onSaved();
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }}>
    <dl className="outcome-comparison">
      <dt>Original decision</dt><dd>{record.choice}</dd>
      <dt>Original reasoning</dt><dd>{record.rationale}</dd>
      <dt>Reconsideration condition</dt><dd>{record.tripwire}</dd>
      <dt>Saved observations · {review.created_at.slice(0, 10)}</dt><dd>{review.observations}</dd>
    </dl>
    <p>Separate what happened from your explanation. Expectations entered here are retrospective. A single outcome cannot prove what caused it.</p>
    {fields.map(([field, label, limit]) => <label key={field}>{label}
      <textarea aria-label={label} required rows={field === "title" ? 1 : 3} maxLength={limit} disabled={busy || saving} value={draft[field]} onChange={e => update(field, e.target.value)} />
    </label>)}
    <p className="reality-hint">Saves one immutable lesson per review, with the original council and observations attached. Future councils receive your lesson and reported experience only when you select it. Long experience fields are explicitly excerpted for local context limits; full records stay attached. No model calls.</p>
    <button className="primary-button" disabled={busy || saving || fields.some(([k]) => !draft[k].trim())}>{saving ? "Saving outcome lesson…" : "Save outcome lesson"}</button>
    {error && <p role="alert" className="inline-warning">{error}</p>}
  </form>;
}

export default function OutcomeLearning({ conversationId, record, busy, onSaved }) {
  const [reviewIndex, setReviewIndex] = useState(record.reviews.length - 1);
  const [open, setOpen] = useState(false), [lessons, setLessons] = useState(null);
  const [error, setError] = useState(""), [reload, setReload] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    api.outcomeLessons(conversationId, record.id).then(result => {
      if (!Array.isArray(result) || result.some(r => !r?.provenance?.outcome_learning?.commitment)) throw new Error("Could not read saved outcome lessons. Reload lessons to try again.");
      if (active) { setLessons(result); setError(""); }
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [open, reload, conversationId, record.id]);
  const saved = lessons?.find(r => r.provenance.outcome_learning.review_index === reviewIndex);
  return <details className="outcome-learning" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>Turn this outcome into future council learning</summary>
    <h4>Close the learning loop</h4>
    <p>Carry experience into the next decision, with its evidence and limits intact.</p>
    <label>Learn from saved review<select aria-label="Learn from saved review" value={reviewIndex} disabled={busy} onChange={e => setReviewIndex(Number(e.target.value))}>
      {record.reviews.map((r, i) => <option key={i} value={i}>Review {i + 1} · {r.created_at.slice(0, 10)} · {r.disposition}</option>)}
    </select></label>
    {error && <p role="alert">{error}</p>}
    <button className="quiet-button" disabled={busy} onClick={() => setReload(n => n + 1)}>Reload outcome lessons</button>
    {!lessons && !error && open && <p role="status">Loading outcome lessons…</p>}
    {saved ? <><p role="status">Outcome lesson saved to Council Memory. Select it in a future conversation to reuse its reported experience.</p><MemoryRecord record={saved} /></> : lessons && <LessonForm key={`${record.id}.${reviewIndex}.${record.revision}`} conversationId={conversationId} record={record} reviewIndex={reviewIndex} busy={busy} onSaved={() => { setReload(n => n + 1); onSaved(); }} />}
  </details>;
}
