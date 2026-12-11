import { readStoredItem, writeStoredItem, removeStoredItem } from "../storage";
import { useState } from "react";

export default function EvidenceBrief({ conversation, busy, onAdd, onRemove }) {
  const key = `council.evidence.draft.${conversation?.id || "new"}`;
  const [draft, setDraft] = useState(() => {
    try {
      return JSON.parse(readStoredItem(key)) || { title: "", text: "" };
    } catch {
      return { title: "", text: "" };
    }
  });
  const [open, setOpen] = useState(
    !!conversation?.sources?.length || !!draft.title || !!draft.text,
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const sources = conversation?.sources || [];
  const used = sources.reduce((sum, s) => sum + s.text.length, 0);
  function change(next) {
    setDraft(next);
    writeStoredItem(key, JSON.stringify(next));
  }
  async function add(event) {
    event.preventDefault();
    if (saving || busy) return;
    setSaving(true);
    setError("");
    try {
      await onAdd(draft);
      removeStoredItem(key);
      setDraft({ title: "", text: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <details
      className="evidence-brief"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        Evidence brief{" "}
        <span>
          {sources.length
            ? `${sources.length} sources`
            : "Give the council your source material"}
        </span>
      </summary>
      <p>
        Every expert reads this brief on your next question. Add research,
        requirements, interviews, or competing proposals. Sources stay on this
        computer.
      </p>
      {sources.map((source) => (
        <div className="brief-source" key={source.id}>
          <details>
            <summary>
              {source.id} · {source.title}
            </summary>
            <pre>{source.text}</pre>
          </details>
          <button
            type="button"
            className="quiet-button"
            disabled={busy || saving}
            aria-label={`Remove ${source.id}: ${source.title}`}
            onClick={async () => {
              setError("");
              setSaving(true);
              try {
                await onRemove(source.id);
              } catch (err) {
                setError(err.message);
              } finally {
                setSaving(false);
              }
            }}
          >
            Remove
          </button>
        </div>
      ))}
      <form onSubmit={add}>
        <label htmlFor="source-title">Source name</label>
        <input
          id="source-title"
          maxLength={120}
          value={draft.title}
          disabled={busy || saving}
          onChange={(e) => change({ ...draft, title: e.target.value })}
          placeholder="e.g. Customer interviews, November"
        />
        <label htmlFor="source-text">Source text</label>
        <textarea
          id="source-text"
          rows={5}
          maxLength={12000}
          value={draft.text}
          disabled={busy || saving}
          onChange={(e) => change({ ...draft, text: e.target.value })}
          placeholder="Paste the passages the council should consider. Include provenance and dates where available."
        />
        <p>
          {used.toLocaleString()} / 24,000 characters saved · Up to 6 sources,
          12,000 characters and 200 lines each. Removal affects future
          questions; saved answers keep their evidence.
        </p>
        {error && (
          <p className="inline-warning" role="alert">
            {error}
          </p>
        )}
        <button
          className="secondary-button"
          disabled={
            busy ||
            saving ||
            !draft.title.trim() ||
            !draft.text.trim() ||
            sources.length >= 6 ||
            used + draft.text.trim().length > 24000
          }
        >
          {saving ? "Saving source…" : "Save source"}
        </button>
      </form>
    </details>
  );
}
