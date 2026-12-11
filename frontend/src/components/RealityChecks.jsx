import { Region } from "./Region";
import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { api } from "../api";

function useDraft(key, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return typeof saved === "string" ? saved : fallback;
    } catch {
      return fallback;
    }
  });
  return [
    value,
    (next) => {
      setValue(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Saving to the server remains available if browser storage is full. */
      }
    },
    () => {
      try {
        localStorage.removeItem(key);
      } catch {
        /* Storage may be unavailable. */
      }
    },
  ];
}

function Experiment({
  experiment,
  reviews,
  busy,
  canRun,
  onSave,
  onReview,
  conversationId,
}) {
  const [outcome, setOutcome, clearDraft] = useDraft(
    `council.reality.${conversationId}.${experiment.id}`,
    experiment.outcome,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = outcome.trim() !== experiment.outcome;
  const latest = reviews.at(-1);
  const reviewed =
    latest?.message.metadata.experiment.outcome === experiment.outcome;
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await onSave(experiment.id, outcome.trim());
      setOutcome(outcome.trim());
      clearDraft();
      setNotice("Observations saved. Reconvene when you’re ready.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <article
      className="reality-experiment"
      aria-label={`Reality check: ${experiment.plan}`}
    >
      <div className="reality-status">
        <span>
          {!experiment.outcome
            ? "Awaiting observations"
            : reviewed
              ? "Reviewed by council"
              : "Ready for council review"}
        </span>
        <time dateTime={experiment.created_at}>
          {new Date(experiment.created_at).toLocaleDateString()}
        </time>
      </div>
      <h4>{experiment.plan}</h4>
      <p className="reality-criterion">
        <strong>Success criterion</strong>
        {experiment.criterion}
      </p>
      <form onSubmit={save}>
        <label htmlFor={`outcome-${experiment.id}`}>
          What actually happened?
        </label>
        <textarea
          id={`outcome-${experiment.id}`}
          rows={3}
          required
          maxLength={12000}
          value={outcome}
          disabled={busy || saving}
          onChange={(event) => {
            setOutcome(event.target.value);
            setNotice("");
          }}
          placeholder="Record measurements, sample size, timeframe, and anything that did not go as expected. Inconclusive results count."
        />
        <div className="stress-test-buttons">
          <button
            className="secondary-button"
            disabled={
              busy ||
              saving ||
              !outcome.trim() ||
              (!dirty && !!experiment.outcome)
            }
          >
            {saving ? "Saving…" : "Save observations"}
          </button>
          <button
            type="button"
            className="primary-button"
            disabled={busy || saving || !canRun || dirty || !experiment.outcome}
            onClick={() => onReview(experiment)}
          >
            {reviewed ? "Review again" : "Reconvene council"}
          </button>
        </div>
        <p className="reality-hint">
          {dirty
            ? "Save your observations before reconvening."
            : !canRun
              ? "Local Ollama and a selected expert are needed to reconvene. You can still save observations."
              : "The council assesses your report; it does not independently verify it."}
        </p>
        {error && (
          <p role="alert" className="inline-warning">
            {error}
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
      </form>
      {reviews.length > 0 && (
        <div className="reality-history" aria-label="Past reality reviews">
          {reviews.map(({ index, message }, number) => (
            <a key={index} href={`#answer-${index}`}>
              Review {number + 1}
              {message.metadata.failed_models?.length ||
              message.metadata.failed_reviewers?.length
                ? " (partial council)"
                : ""}{" "}
              ↗
            </a>
          ))}
          {!reviewed && (
            <span>Saved observations have changed since the last review.</span>
          )}
        </div>
      )}
    </article>
  );
}

export default function RealityChecks({
  conversation,
  sourceIndex,
  busy,
  canRun,
  onSaved,
  onReview,
  count,
}) {
  const draftKey = `council.reality.${conversation.id}.${sourceIndex}`;
  const [plan, setPlan] = useDraft(`${draftKey}.plan`, "");
  const [criterion, setCriterion] = useDraft(`${draftKey}.criterion`, "");
  const [open, setOpen] = useState(!!plan || !!criterion);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const experiments = (conversation.experiments || []).filter(
    (item) => item.source_index === sourceIndex,
  );
  async function create(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await api.createExperiment(conversation.id, {
        source_index: sourceIndex,
        plan: plan.trim(),
        criterion: criterion.trim(),
      });
      onSaved(saved);
      setOpen(false);
      setPlan("");
      setCriterion("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Region className="reality-checks" label="Reality checks">
      <div className="reality-heading">
        <FlaskConical size={18} />
        <h3>Put this advice to the test</h3>
      </div>
      <p>
        Save a small test before you act. Bring back the results and let the
        council update its recommendation.
      </p>
      {experiments.map((experiment) => (
        <Experiment
          key={experiment.id}
          experiment={experiment}
          conversationId={conversation.id}
          reviews={conversation.messages.flatMap((message, index) =>
            message.metadata?.mode === "reality_check" &&
            message.metadata.experiment?.id === experiment.id &&
            message.stage3?.response?.trim() &&
            !message.phase &&
            !message.metadata.error &&
            !message.metadata.interrupted
              ? [{ message, index }]
              : [],
          )}
          busy={busy}
          canRun={canRun}
          onReview={onReview}
          onSave={async (id, outcome) => {
            const saved = await api.recordOutcome(conversation.id, id, outcome);
            onSaved(saved);
          }}
        />
      ))}
      <button
        type="button"
        className="secondary-button"
        aria-expanded={open}
        disabled={busy || saving}
        onClick={() => setOpen(!open)}
      >
        {open
          ? "Close test planner"
          : experiments.length
            ? "Plan another test"
            : "Plan a reality check"}
      </button>
      {open && (
        <form className="reality-planner" onSubmit={create}>
          <label htmlFor={`plan-${sourceIndex}`}>What will you test?</label>
          <textarea
            id={`plan-${sourceIndex}`}
            rows={2}
            required
            maxLength={4000}
            autoFocus
            disabled={busy || saving}
            value={plan}
            onChange={(event) => setPlan(event.target.value)}
            placeholder="Example: Offer the new onboarding to 20 customers for one week."
          />
          <label htmlFor={`criterion-${sourceIndex}`}>
            What result would count as success?
          </label>
          <textarea
            id={`criterion-${sourceIndex}`}
            rows={2}
            required
            maxLength={2000}
            disabled={busy || saving}
            value={criterion}
            onChange={(event) => setCriterion(event.target.value)}
            placeholder="Example: At least 12 of 20 finish onboarding without help, with no critical errors."
          />
          <p className="reality-hint">
            The saved plan and criterion stay fixed. Compare them with the
            council’s reasoning. Saving uses no model calls; reviewing uses{" "}
            {count} local generations.
          </p>
          <button
            className="primary-button"
            disabled={busy || saving || !plan.trim() || !criterion.trim()}
          >
            {saving ? "Saving…" : "Save test plan"}
          </button>
          {error && (
            <p role="alert" className="inline-warning">
              {error}
            </p>
          )}
        </form>
      )}
    </Region>
  );
}
