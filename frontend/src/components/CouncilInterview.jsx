import { Region } from "./Region";
import { readStoredItem, writeStoredItem } from "../storage";
import { useState } from "react";
import { modelName } from "../models";

export function InterviewRecord({ record }) {
  return (
    <details className="interview-record">
      <summary>Council interview ({record.questions.length} questions)</summary>
      <p>User-reported answers, not independently verified.</p>
      {record.questions.map((item) => (
        <div key={item.id}>
          <strong>{item.expert?.name || modelName(item.model)}: {item.question}</strong>
          <p>{item.why}</p>
          <p>Answer: {item.answer === null ? "Unknown. Keep this uncertainty open." : item.answer}</p>
        </div>
      ))}
      {record.no_question.map((item) => <p key={item.id}>{item.expert?.name || modelName(item.model)} asked no question: {item.why}</p>)}
      {!!record.failed_models.length && <p>Unavailable: {record.failed_models.map(modelName).join(", ")}</p>}
    </details>
  );
}

export default function CouncilInterview({ record, busy, canRun, onRun }) {
  const key = `council.interview.${record.id}`;
  const [answers, setAnswers] = useState(() => {
    try {
      return JSON.parse(readStoredItem(key)) || Object.fromEntries(record.questions.filter((q) => "answer" in q).map((q) => [q.id, q.answer]));
    } catch { return {}; }
  });
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const ready = record.questions.every((q) => answers[q.id] === null || answers[q.id]?.trim());
  function update(id, value) {
    const next = { ...answers, [id]: value };
    setAnswers(next);
    writeStoredItem(key, JSON.stringify(next));
  }
  async function submit(event) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try { await onRun(answers); }
    catch (err) { setError(err.message); }
    finally { setWorking(false); }
  }
  return (
    <Region className="council-interview" label="Council interview">
      <span className="eyebrow">COUNCIL INTERVIEW</span>
      <h2>What could change the advice?</h2>
      <p className="interview-question">{record.content}</p>
      <p>Each expert looked for a missing fact before recommending a path. Answer what you know; leave uncertainty explicit. Your drafts stay in this browser.</p>
      {record.decision && <p>Includes your saved Decision Lab options and criteria.</p>}
      {!!record.failed_models.length && <p className="inline-warning">No valid response from {record.failed_models.map(modelName).join(", ")}. You can continue with the questions received or ask again.</p>}
      <form onSubmit={submit}>
        {record.questions.map((item, index) => (
          <fieldset key={item.id} disabled={busy || working}>
            <legend>{index + 1}. {item.expert?.name || modelName(item.model)}</legend>
            <label htmlFor={`interview-${item.id}`}>{item.question}</label>
            <p>{item.why}</p>
            <textarea id={`interview-${item.id}`} rows={2} maxLength={4000}
              value={answers[item.id] ?? ""} disabled={answers[item.id] === null}
              onChange={(e) => update(item.id, e.target.value)} />
            <label className="interview-unknown">
              <input type="checkbox" checked={answers[item.id] === null}
                onChange={(e) => update(item.id, e.target.checked ? null : "")} />
              I don’t know yet. Keep this uncertainty open.
            </label>
          </fieldset>
        ))}
        {record.no_question.map((item) => <p key={item.id}>{item.expert?.name || modelName(item.model)} asked no question: {item.why}</p>)}
        {!record.questions.length && <p>The responding experts identified no consequential gap. This does not verify that your brief is complete.</p>}
        {error && <p role="alert" className="inline-warning">{error}</p>}
        <button className="primary-button" disabled={!ready || busy || working || !canRun}>
          {working ? "Saving and starting…" : "Deliberate with these answers"}
        </button>
        <p className="interview-note">Uses the original question and brief above with your current council settings. To change the question or refresh changed evidence, edit the composer and choose Interview first again.</p>
      </form>
    </Region>
  );
}
