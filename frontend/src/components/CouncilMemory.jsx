import { Region } from "./Region";
import { readStoredItem, writeStoredItem, removeStoredItem } from "../storage";
import { useEffect, useState } from "react";
import { api } from "../api";

export function MemoryRecord({ record }) {
  return (
    <details className="memory-record">
      <summary>{record.title}</summary>
      <p>
        <strong>Applies when:</strong> {record.applies_when}
      </p>
      <p className="memory-text">{record.lesson}</p>
      {record.provenance.outcome_learning && <OutcomeRecord learning={record.provenance.outcome_learning} />}
      <details>
        <summary>Original record: {record.provenance.title}</summary>
        <p>
          Saved {new Date(record.created_at).toLocaleString()}. User-approved
          context, not independently verified.
        </p>
        <p className="memory-text">
          <strong>Question:</strong> {record.provenance.question}
        </p>
        <p className="memory-text">
          <strong>Original answer:</strong> {record.provenance.answer}
        </p>
        {record.provenance.experiment && (
          <dl>
            <dt>Test</dt>
            <dd>{record.provenance.experiment.plan}</dd>
            <dt>Success criterion</dt>
            <dd>{record.provenance.experiment.criterion}</dd>
            <dt>Reported observations</dt>
            <dd>{record.provenance.experiment.outcome}</dd>
          </dl>
        )}
        {record.provenance.sources?.map((source) => (
          <details key={source.id}>
            <summary>
              {source.id} · {source.title}
            </summary>
            <p className="memory-text">{source.text}</p>
          </details>
        ))}
      </details>
    </details>
  );
}

function OutcomeRecord({ learning }) {
  const record = learning.commitment;
  const review = record.reviews.at(-1);
  return <details className="outcome-memory-record">
    <summary>Outcome-backed lesson · user-reported experience</summary>
    <dl>
      <dt>Decision</dt><dd>{record.choice}</dd>
      <dt>Original reasoning</dt><dd>{record.rationale}</dd>
      <dt>Reconsideration condition</dt><dd>{record.tripwire}</dd>
      <dt>Expected (recorded retrospectively)</dt><dd>{learning.expected}</dd>
      <dt>Observed · {review.created_at.slice(0, 10)}</dt><dd>{review.observations}</dd>
      <dt>User interpretation</dt><dd>{learning.interpretation}</dd>
      <dt>Exceptions and limits</dt><dd>{learning.exceptions}</dd>
    </dl>
    <p>Not independently verified. One outcome does not establish causation or expert accuracy.</p>
    <p>Long experience fields are excerpted for inference and marked as incomplete. This record retains the full text.</p>
    <details><summary>Exact decision and review snapshot</summary><pre>{JSON.stringify(record, null, 2)}</pre></details>
  </details>;
}

export function SaveLesson({ conversationId, sourceIndex, busy, onSaved }) {
  const key = `council.lesson.${conversationId}.${sourceIndex}`;
  const [draft, setDraft] = useState(() => {
    try {
      return (
        JSON.parse(readStoredItem(key)) || {
          title: "",
          applies_when: "",
          lesson: "",
        }
      );
    } catch {
      return { title: "", applies_when: "", lesson: "" };
    }
  });
  const [open, setOpen] = useState(
    !!draft.title || !!draft.lesson || !!draft.applies_when,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const id = `lesson-${sourceIndex}`;
  function change(field, value) {
    const next = { ...draft, [field]: value };
    setDraft(next);
    setSaved(false);
    writeStoredItem(key, JSON.stringify(next));
  }
  async function save(event) {
    event.preventDefault();
    if (saving || busy) return;
    setSaving(true);
    setError("");
    try {
      await api.createMemory({
        ...draft,
        conversation_id: conversationId,
        source_index: sourceIndex,
      });
      removeStoredItem(key);
      setDraft({ title: "", applies_when: "", lesson: "" });
      setSaved(true);
      setOpen(false);
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Region className="save-lesson" label="Save a council lesson">
      <button
        className="quiet-button"
        disabled={busy || saving}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Remember a lesson from this answer
      </button>
      {saved && (
        <p role="status">
          Lesson saved to Council Memory. Select it in another conversation to
          reuse it.
        </p>
      )}
      {open && (
        <form className="memory-form" onSubmit={save}>
          <p>
            Keep what you learned, including exceptions. Your words become
            reusable context; the original answer and any reviewed observations
            stay attached.
          </p>
          <label htmlFor={`${id}-title`}>Lesson name</label>
          <input
            id={`${id}-title`}
            required
            maxLength={120}
            value={draft.title}
            disabled={busy || saving}
            onChange={(e) => change("title", e.target.value)}
            placeholder="Pilot before a broad rollout"
          />
          <label htmlFor={`${id}-when`}>When does this apply?</label>
          <textarea
            id={`${id}-when`}
            required
            maxLength={1000}
            rows={2}
            value={draft.applies_when}
            disabled={busy || saving}
            onChange={(e) => change("applies_when", e.target.value)}
            placeholder="New onboarding flows with untested completion rates"
          />
          <label htmlFor={`${id}-text`}>
            What should the council remember?
          </label>
          <textarea
            id={`${id}-text`}
            required
            maxLength={3000}
            rows={4}
            value={draft.lesson}
            disabled={busy || saving}
            onChange={(e) => change("lesson", e.target.value)}
            placeholder="Record the lesson, evidence, and circumstances where it may not hold."
          />
          {error && (
            <p role="alert" className="inline-warning">
              {error}
            </p>
          )}
          <button
            className="secondary-button"
            disabled={
              busy ||
              saving ||
              !draft.title.trim() ||
              !draft.applies_when.trim() ||
              !draft.lesson.trim()
            }
          >
            {saving ? "Saving lesson…" : "Save lesson"}
          </button>
        </form>
      )}
    </Region>
  );
}

export default function CouncilMemory({
  conversation,
  busy,
  onChange,
  revision,
}) {
  const [library, setLibrary] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [confirm, setConfirm] = useState(null);
  useEffect(() => {
    if (!revision) return;
    let active = true;
    api
      .listMemories()
      .then((records) => {
        if (active) {
          setLibrary(records);
          setLoaded(true);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [revision]);
  const selected = conversation?.memories || [];
  async function refresh() {
    setWorking(true);
    setError("");
    try {
      setLibrary(await api.listMemories());
      setLoaded(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setWorking(false);
    }
  }
  async function act(action) {
    if (busy || working) return;
    setWorking(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setWorking(false);
    }
  }
  const available = library.filter(
    (item) =>
      !selected.some((s) => s.id === item.id) &&
      `${item.title} ${item.applies_when} ${item.lesson}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <details
      className="council-memory"
      onToggle={(e) => {
        if (e.currentTarget.open && !loaded && !working) refresh();
      }}
    >
      <summary>
        Council Memory{" "}
        <span>
          {selected.length
            ? `${selected.length} ${selected.length === 1 ? "lesson" : "lessons"} selected`
            : "Bring past learning into this decision"}
        </span>
      </summary>
      <p>
        Choose up to 6 lessons for questions and comparisons. Every expert
        considers their relevance. Blind reality checks use only the test
        record; stress tests retain the original answer’s lessons.
      </p>
      {selected.map((record) => (
        <div className="memory-row" key={record.id}>
          <MemoryRecord record={record} />
          <button
            className="quiet-button"
            disabled={busy || working}
            onClick={() => act(() => onChange(record.id, true))}
            aria-label={`Stop using ${record.title}`}
          >
            Stop using
          </button>
        </div>
      ))}
      <div className="memory-library-heading">
        <h3>Lesson library</h3>
        <button
          className="quiet-button"
          disabled={working || busy}
          onClick={refresh}
        >
          Refresh lessons
        </button>
      </div>
      <label htmlFor="memory-search">Find a lesson</label>
      <input
        id="memory-search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search lessons and when they apply"
      />
      {working && <p role="status">Updating lessons…</p>}
      {error && (
        <p role="alert" className="inline-warning">
          {error}
        </p>
      )}
      {loaded && !library.length && (
        <p>
          Save a lesson below any completed answer. Nothing is remembered
          automatically.
        </p>
      )}
      {loaded && library.length > 0 && !available.length && (
        <p>No other lessons match. Selected lessons appear above.</p>
      )}
      {available.map((record) => (
        <div className="memory-row" key={record.id}>
          <MemoryRecord record={record} />
          <div className="memory-actions">
            <button
              className="secondary-button"
              disabled={busy || working || selected.length >= 6}
              onClick={() => act(() => onChange(record.id, false))}
              aria-label={`Use lesson: ${record.title}`}
            >
              Use in this conversation
            </button>
            {confirm === record.id ? (
              <>
                <p>
                  Remove from the library? Conversations and saved answers keep
                  their attached copies.
                </p>
                <button
                  className="quiet-button"
                  disabled={working || busy}
                  onClick={() =>
                    act(async () => {
                      await api.deleteMemory(record.id);
                      setLibrary((items) =>
                        items.filter((item) => item.id !== record.id),
                      );
                      setConfirm(null);
                    })
                  }
                >
                  Remove from library
                </button>
                <button
                  className="quiet-button"
                  disabled={working || busy}
                  onClick={() => setConfirm(null)}
                >
                  Keep lesson
                </button>
              </>
            ) : (
              <button
                className="quiet-button"
                disabled={busy || working}
                onClick={() => setConfirm(record.id)}
                aria-label={`Forget ${record.title}`}
              >
                Forget
              </button>
            )}
          </div>
        </div>
      ))}
      <p>
        Lessons stay on this computer. Stop using removes the selected lesson
        from future runs. Earlier answers remain in conversation history.
      </p>
    </details>
  );
}
