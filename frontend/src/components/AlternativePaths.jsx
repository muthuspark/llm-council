import { Region } from "./Region";
import { useState } from "react";
import { GitBranch } from "lucide-react";
import { api } from "../api";

export function ForkAnswer({ index, busy, onFork }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  return (
    <div className="fork-answer">
      <button
        className="secondary-button"
        disabled={busy}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <GitBranch size={15} /> Explore an alternative from this answer
      </button>
      {open && (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            try {
              await onFork(index, title.trim());
            } catch (err) {
              setError(err.message);
            }
          }}
        >
          <p>
            Start a separate path with history through this answer and its saved
            evidence and lessons. Later turns and test plans stay here.
          </p>
          <label>
            Path name
            <input
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="For example: What if we stay small?"
            />
          </label>
          <button className="primary-button" disabled={busy || !title.trim()}>
            Create alternative path
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}

export function PathSnapshots({ paths }) {
  if (!paths?.length) return null;
  return (
    <details className="path-snapshots">
      <summary>Conclusions compared ({paths.length})</summary>
      <p>
        Exact model conclusions reviewed in this run. They are arguments, not
        verified facts. Evidence and lessons belong to each path separately.
      </p>
      {paths.map((path) => (
        <details key={path.id}>
          <summary>{path.title}</summary>
          <p>
            <strong>Question:</strong> {path.question}
          </p>
          <p className="path-plain">{path.answer}</p>
          <details>
            <summary>
              Questions, evidence and lessons behind this conclusion
            </summary>
            {path.questions?.map((question, i) => (
              <p key={i}>{question}</p>
            ))}
            {path.sources.map((s) => (
              <div key={s.id}>
                <strong>
                  {s.id}: {s.title}
                </strong>
                <p className="path-plain">{s.text}</p>
              </div>
            ))}
            {path.memories.map((m) => (
              <div key={m.id}>
                <strong>{m.title}</strong>
                <p>Applies when: {m.applies_when}</p>
                <p>{m.lesson}</p>
              </div>
            ))}
            {!path.sources.length && (
              <p>No evidence sources attached to this conclusion.</p>
            )}
          </details>
        </details>
      ))}
    </details>
  );
}

export default function AlternativePaths({
  conversation,
  busy,
  canRun,
  onSelect,
  onCompare,
}) {
  const [paths, setPaths] = useState([]);
  const [selected, setSelected] = useState([]);
  const [question, setQuestion] = useState(
    "Which path should we take, and what evidence would change that choice?",
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      const records = await api.listPaths(conversation.id);
      setPaths(records);
      setSelected((old) =>
        old.filter((id) => records.some((p) => p.id === id && p.ready)),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }
  return (
    <Region className="alternative-paths" label="Alternative paths">
      <details
        onToggle={(e) => {
          if (e.currentTarget.open && !paths.length && !loading) refresh();
        }}
      >
        <summary>
          Alternative paths · explore separately, decide together
        </summary>
        <p>
          Create paths from an answer below. Return here after exploring them to
          reconvene the council and compare conclusions.
        </p>
        <button
          className="quiet-button"
          disabled={loading || busy}
          onClick={refresh}
        >
          Refresh paths
        </button>
        {loading && <p role="status">Loading paths…</p>}
        {paths.length > 0 && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onCompare(question.trim(), selected);
            }}
          >
            <fieldset disabled={busy || loading}>
              <legend>Choose 2 to 4 completed paths</legend>
              {paths.map((path) => (
                <div className="path-choice" key={path.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(path.id)}
                      disabled={
                        !path.ready ||
                        (!selected.includes(path.id) && selected.length >= 4)
                      }
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, path.id]
                            : selected.filter((id) => id !== path.id),
                        )
                      }
                    />
                    <span>
                      {path.title}
                      {path.id === conversation.id
                        ? " (this investigation)"
                        : ""}
                      <small>
                        {path.ready
                          ? path.question
                          : "Needs a completed new council answer"}
                      </small>
                    </span>
                  </label>
                  {path.id !== conversation.id && (
                    <button
                      className="quiet-button"
                      type="button"
                      onClick={() => onSelect(path.id)}
                    >
                      Open path
                    </button>
                  )}
                </div>
              ))}
            </fieldset>
            <label>
              Question for the reconvened council
              <textarea
                required
                maxLength={4000}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <button
              className="primary-button"
              disabled={
                busy ||
                loading ||
                !canRun ||
                selected.length < 2 ||
                !question.trim()
              }
            >
              Compare selected paths
            </button>
            <p>
              The council will assess each conclusion independently, review
              anonymous answers, and synthesize conditional advice. Original
              paths stay saved.
            </p>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
      </details>
    </Region>
  );
}

export function PathOrigin({ conversation, busy, onSelect }) {
  return (conversation.fork && (
        <div className="path-origin">
          <GitBranch size={16} />
          <span>
            Branched from {conversation.fork.title}, answer{" "}
            {Math.floor(conversation.fork.source_index / 2) + 1}. Explore a
            different assumption below.
          </span>
          <button
            className="quiet-button"
            disabled={busy}
            onClick={() => onSelect(conversation.fork.conversation_id)}
          >
            Return to origin
          </button>
        </div>
      ));
}
