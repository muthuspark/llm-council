import { RegionScope } from "./Region";
import { Markdown } from "./Markdown";
import { ModelMark } from "./ModelMark";
import { MemoryRecord } from "./CouncilMemory";
import { useId, useState } from "react";
import {
  Check,
  Copy,
  Columns2,
  List,
  ArrowUpRight,
  Trophy,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

import { EvidenceRecord } from "./EvidenceRecord";
import DecisionLab from "./DecisionLab";
import { DecisionRevisionRecord } from "./DecisionRevision";
import { EvidenceContext } from "../evidence";
import { modelName, perspectiveName } from "../models";


function CopyButton({ text, onError }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onError?.(
        "Clipboard access is unavailable. Select the answer text to copy it.",
      );
    }
  }
  return (
    <button
      className="quiet-button"
      onClick={copy}
      aria-label={copied ? "Answer copied" : "Copy answer"}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function StressTestForm({ onChallenge, busy, count, id }) {
  const [open, setOpen] = useState(false);
  const [concern, setConcern] = useState("");
  return (
    <div className="stress-test-action">
      <button
        className="secondary-button"
        disabled={busy}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Stress-test this answer
      </button>
      {!open && (
        <p>Find the strongest objection. Let the experts respond and revise.</p>
      )}
      {open && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!busy)
              onChallenge(
                concern.trim() ||
                  "Find the strongest reason this recommendation could fail and how to test it.",
              );
          }}
        >
          <label htmlFor={`challenge-${id}`}>
            What should the council challenge?
          </label>
          <textarea
            id={`challenge-${id}`}
            rows={3}
            maxLength={6000}
            value={concern}
            autoFocus
            disabled={busy}
            onChange={(event) => setConcern(event.target.value)}
            placeholder="Optional: a new constraint, contrary evidence, or an assumption you doubt."
          />
          <p>
            Leave blank for an open challenge. Uses your current council,{" "}
            {count} local generations. No external fact-checking.
          </p>
          <div className="stress-test-buttons">
            <button className="primary-button" disabled={busy}>
              Run stress test
            </button>
            <button
              type="button"
              className="quiet-button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function Exchange({ objections, replies }) {
  const members = [
    ...new Set([...objections, ...replies].map((item) => item.model)),
  ];
  return (
    <div className="expert-exchange">
      <p className="review-note">
        Each expert first challenged the original independently, then read all
        objections before responding. These arguments are not verified evidence.
      </p>
      {members.map((model) => {
        const objection = objections.find((item) => item.model === model);
        const reply = replies.find((item) => item.model === model);
        return (
          <article key={model}>
            <h3>
              <ModelMark model={model} small />
              {modelName(model)}
            </h3>
            <div className="exchange-rounds">
              <div>
                <h4>Initial objection</h4>
                <Markdown>
                  {objection?.response || "No objection received."}
                </Markdown>
              </div>
              <div>
                <h4>After hearing the council</h4>
                <Markdown>{reply?.response || "No reply received."}</Markdown>
              </div>
            </div>
            <details className="generation-details">
              <summary>Generation settings</summary>
              {[objection, reply].map(
                (item, index) =>
                  item?.expert && (
                    <div key={index}>
                      <strong>{index ? "Reply" : "Objection"}</strong>
                      <p>
                        {item.expert.model} · temperature{" "}
                        {item.expert.temperature} · top-p {item.expert.top_p} ·
                        seed {item.expert.seed}
                      </p>
                      <p>{item.expert.system_prompt}</p>
                    </div>
                  ),
              )}
            </details>
          </article>
        );
      })}
    </div>
  );
}

const defaultPhases = ["Independent answers", "Peer review", "Final synthesis"];

export default function CouncilResult({
  message,
  models = [],
  onError,
  onChallenge,
  busy,
  messageIndex,
  sourceResponse,
  children,
}) {
  const outputId = useId();
  const [view, setView] = useState("final");
  const [selected, setSelected] = useState(0);
  const [compare, setCompare] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const {
    stage1 = [],
    stage2 = [],
    stage3,
    metadata = {},
    phase,
    progress = [],
  } = message;
  const stress = metadata.mode === "stress_test";
  const reality = metadata.mode === "reality_check";
  const phases = reality
    ? ["Evidence assessments", "Peer review", "Decision update"]
    : stress
      ? [
          "Independent objections",
          "Expert cross-examination",
          "Revised recommendation",
        ]
      : defaultPhases;
  const running = Boolean(phase);
  const active =
    phase === "stage1"
      ? 0
      : phase === "stage2"
        ? 1
        : phase === "stage3"
          ? 2
          : metadata.error || metadata.interrupted
            ? stage2.length
              ? 2
              : stage1.length
                ? 1
                : 0
            : 3;
  const rankings = metadata.aggregate_rankings || [];
  const current = stage1[Math.min(selected, stage1.length - 1)];
  const review = stage2[Math.min(reviewIndex, stage2.length - 1)];
  const preferredView =
    running && !stage3 && view === "final"
      ? stage1.length
        ? "answers"
        : "final"
      : view;

  const outputTabs = [
    { id: "final", name: reality ? "Decision update" : stress ? "Revised answer" : "Answer", enabled: Boolean(stage3) },
    { id: "answers", name: reality ? "Evidence assessments" : stress ? "Objections" : "Perspectives", enabled: stage1.length > 0 },
    { id: "reviews", name: stress ? "Expert exchange" : "How they compared", enabled: stress ? stage1.length > 0 : stage2.length > 0 },
  ];
  const availableTabs = outputTabs.filter(tab => tab.enabled);
  const resolvedView = availableTabs.find(tab => tab.id === preferredView)?.id || availableTabs[0]?.id || "final";
  function navigateTabs(event, id) {
    const index = availableTabs.findIndex(tab => tab.id === id);
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % availableTabs.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + availableTabs.length) % availableTabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = availableTabs.length - 1;
    else return;
    event.preventDefault();
    const tab = availableTabs[next];
    setView(tab.id);
    document.getElementById(`${outputId}-tab-${tab.id}`)?.focus();
  }

  return (
    <RegionScope label={`answer ${Math.floor(messageIndex / 2) + 1}`}>
    <EvidenceContext.Provider
      value={
        metadata.sources
          ? { sources: metadata.sources, scope: `evidence-${messageIndex}` }
          : null
      }
    >
      <section
        id={`answer-${messageIndex}`}
        className={`council-result ${running ? "is-running" : "is-settled"}`}
        aria-label={
          `${reality ? "Council reality review" : stress ? "Council stress test" : "Council response"}, answer ${Math.floor(messageIndex / 2) + 1}`
        }
      >
        <h2 className="sr-only">Council answer {Math.floor(messageIndex / 2) + 1}</h2>
        <div className="result-heading">
          <span className="council-avatar">
            <span />
            <span />
            <span />
            <span />
          </span>
          <strong>
            {reality
              ? "Council reality review"
              : stress
                ? "Council stress test"
                : "The council"}
          </strong>
          <span className="subtle">
            {running
              ? "Deliberating"
              : metadata.interrupted
                ? "Stopped"
                : metadata.error
                  ? "Needs attention"
                  : "Answer ready"}
          </span>
          {metadata.timings?.total != null && (
            <span className="duration">{metadata.timings.total}s</span>
          )}
        </div>
        {(stress || reality) && (
          <div className="stress-test-source">
            <a
              href={`#answer-${reality ? metadata.source_index : metadata.challenge_of}`}
            >
              Original answer{" "}
              {Math.floor(
                (reality ? metadata.source_index : metadata.challenge_of) / 2,
              ) + 1}
            </a>
            {sourceResponse && (
              <details>
                <summary>Read original recommendation</summary>
                <Markdown>{sourceResponse}</Markdown>
              </details>
            )}
            {reality && metadata.experiment && (
              <p className="reality-criterion">
                <strong>Saved success criterion</strong>
                {metadata.experiment.criterion}
              </p>
            )}
            {reality && metadata.experiment && (
              <details className="reality-snapshot">
                <summary>Exact test record reviewed</summary>
                <dl>
                  <dt>Test</dt>
                  <dd>{metadata.experiment.plan}</dd>
                  <dt>Success criterion</dt>
                  <dd>{metadata.experiment.criterion}</dd>
                  <dt>Reported observations</dt>
                  <dd>{metadata.experiment.outcome}</dd>
                  <dt>Observations saved</dt>
                  <dd>
                    {new Date(metadata.experiment.updated_at).toLocaleString()}
                  </dd>
                </dl>
                <p>
                  User-reported observations. The council has not independently
                  verified them.
                </p>
              </details>
            )}
          </div>
        )}
        <DecisionRevisionRecord
          revision={metadata.revision}
          changes={metadata.revision_changes}
          provisional={running || metadata.error || metadata.interrupted}
        />
        {(running || metadata.error || metadata.interrupted) && <div className="phase-track" aria-label="Deliberation progress">
          {phases.map((name, index) => (
            <div
              className={`phase-item ${index < active ? "done" : ""} ${index === active ? "current" : ""}`}
              key={name}
            >
              <span className="phase-number">
                {index < active ? <Check size={12} /> : `0${index + 1}`}
              </span>
              <span>{name}</span>
              {index === active && running && <span className="pulse-dot" />}
            </div>
          ))}
        </div>}
        {running && (
          <div className="run-status" role="status">
            <span className="working-dot" />
            <span>
              {phase === "stage1"
                ? `${progress.length} of ${models.length} experts have responded`
                : phase === "stage2"
                  ? stress
                    ? "Each expert is answering the council’s objections"
                    : "The experts are reviewing anonymous answers"
                  : reality
                    ? "The moderator is updating the decision against your saved criterion"
                    : stress
                      ? "The moderator is revising the recommendation"
                      : "Your chairman is bringing the findings together"}
            </span>
          </div>
        )}
        {running && phase === "stage1" && (
          <div className="member-progress">
            {models.map((model) => {
              const result = progress.find((item) => item.model === model);
              return (
                <span key={model}>
                  <ModelMark model={model} small />
                  {modelName(model)}
                  {result ? (
                    result.success ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <AlertCircle size={14} />
                    )
                  ) : (
                    <span className="pending-dot" />
                  )}
                </span>
              );
            })}
          </div>
        )}
        {(stage1.length > 0 || stage3) && (
          <>
            {metadata.decision && stage1.some((a) => a.ratings) && (
              <DecisionLab
                brief={metadata.decision}
                assessments={stage1.filter((a) => a.ratings)}
                failed={metadata.failed_models}
                renderReason={(reason) => <Markdown>{reason}</Markdown>}
              />
            )}
            <div
              className="result-tabs"
              role="tablist"
              aria-label="Council outputs"
            >
              {outputTabs.map(({ id, name, enabled }) => (
                <button
                  key={id}
                  role="tab"
                  id={`${outputId}-tab-${id}`}
                  aria-controls={`${outputId}-panel-${id}`}
                  aria-selected={resolvedView === id}
                  tabIndex={resolvedView === id ? 0 : -1}
                  onKeyDown={(event) => navigateTabs(event, id)}
                  disabled={!enabled}
                  className={resolvedView === id ? "active" : ""}
                  onClick={() => setView(id)}
                >
                  {name}
                  {id === "answers" && <span>{stage1.length}</span>}
                  {id === "reviews" && <span>{stage2.length}</span>}
                </button>
              ))}
            </div>
            <div className="result-panel" role="tabpanel" id={`${outputId}-panel-final`} aria-labelledby={`${outputId}-tab-final`} hidden={resolvedView !== "final"} tabIndex={0}>
              {resolvedView === "final" && stage3 && (
                <div className="final-answer">
                  <div className="answer-byline">
                    <span className="eyebrow">
                      {reality
                        ? "REALITY CHECK"
                        : stress
                          ? "STRESS-TESTED RECOMMENDATION"
                          : "YOUR ANSWER"}
                    </span>
                    <span>
                      <ModelMark model={stage3.model} small />
                      {modelName(stage3.model)}

                    </span>
                  </div>
                  <Markdown>{stage3.response}</Markdown>
                  <div className="answer-footer">
                    <CopyButton text={stage3.response} onError={onError} />
                    <span>
                      {stress
                        ? `${stage1.length} objections · ${stage2.length} replies`
                        : `Considered ${stage1.length} answers · ${stage2.length} reviews`}
                    </span>
                  </div>
                </div>
              )}
            </div>
            <div className="result-panel" role="tabpanel" id={`${outputId}-panel-answers`} aria-labelledby={`${outputId}-tab-answers`} hidden={resolvedView !== "answers"} tabIndex={0}>
              {resolvedView === "answers" && (
                <div className="answers-view">
                  <div className="answer-controls">
                    <div className="model-selectors">
                      {stage1.map((answer, index) => (
                        <button
                          key={answer.model}
                          className={selected === index ? "selected" : ""}
                          onClick={() => setSelected(index)}
                        >
                          <ModelMark model={answer.model} small />
                          {modelName(answer.model)}
                        </button>
                      ))}
                    </div>
                    <button
                      className={`icon-button ${compare ? "selected" : ""}`}
                      title={compare ? "Read one answer" : "Compare all answers"}
                      aria-label={
                        compare ? "Read one answer" : "Compare all answers"
                      }
                      onClick={() => setCompare(!compare)}
                    >
                      {compare ? <List size={17} /> : <Columns2 size={17} />}
                    </button>
                  </div>
                  <div className={compare ? "comparison-grid" : ""}>
                    {(compare ? stage1 : current ? [current] : []).map(
                      (answer) => (
                        <article className="individual-answer" key={answer.model}>
                          <div className="answer-byline">
                            <span>
                              <ModelMark model={answer.model} small />
                              <strong>{modelName(answer.model)}</strong>
                            </span>
                            <span className="subtle">{perspectiveName(answer.model)}</span>
                          </div>
                          <Markdown>{answer.response}</Markdown>
                          {answer.expert && (
                            <details className="generation-details">
                              <summary>Personality & generation settings</summary>
                              <dl>
                                <div>
                                  <dt>Local model</dt>
                                  <dd>{answer.expert.model}</dd>
                                </div>
                                <div>
                                  <dt>Temperature</dt>
                                  <dd>{answer.expert.temperature}</dd>
                                </div>
                                <div>
                                  <dt>Top-p</dt>
                                  <dd>{answer.expert.top_p}</dd>
                                </div>
                                <div>
                                  <dt>Sampling seed</dt>
                                  <dd>{answer.expert.seed}</dd>
                                </div>
                              </dl>
                              <p>{answer.expert.system_prompt}</p>
                            </details>
                          )}
                          <CopyButton text={answer.response} onError={onError} />
                        </article>
                      ),
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="result-panel" role="tabpanel" id={`${outputId}-panel-reviews`} aria-labelledby={`${outputId}-tab-reviews`} hidden={resolvedView !== "reviews"} tabIndex={0}>
              {resolvedView === "reviews" && stress && (
                <Exchange objections={stage1} replies={stage2} />
              )}
              {resolvedView === "reviews" && !stress && (
                <div className="reviews-view">
                  {rankings.length > 0 && (
                    <div className="ranking-summary">
                      <div className="ranking-intro">
                        <Trophy size={19} />
                        <div>
                          <strong>How the answers ranked</strong>
                          <p>
                            Average position across peer reviews. Lower is better.
                          </p>
                        </div>
                      </div>
                      {rankings.map((rank, index) => (
                        <div className="rank-row" key={rank.model}>
                          <span className="rank-position">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <ModelMark model={rank.model} small />
                          <span>{modelName(rank.model)}</span>
                          <div className="rank-bar">
                            <span
                              style={{
                                width: `${Math.max(8, 100 * (1 - (rank.average_rank - 1) / Math.max(stage1.length, 1)))}%`,
                              }}
                            />
                          </div>
                          <strong>{rank.average_rank.toFixed(1)}</strong>
                          <span className="rank-votes">
                            {rank.rankings_count} reviews
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="review-note">
                    Experts saw anonymous labels, not personality names. These are
                    comparative opinions, not verified accuracy scores.
                  </p>
                  <div className="model-selectors">
                    {stage2.map((item, index) => (
                      <button
                        key={item.model}
                        className={reviewIndex === index ? "selected" : ""}
                        onClick={() => setReviewIndex(index)}
                      >
                        <ModelMark model={item.model} small />
                        {modelName(item.model)}
                        <ArrowUpRight size={13} />
                      </button>
                    ))}
                  </div>
                  {review && (
                    <>
                      <div className="anonymous-key">
                        {Object.entries(metadata.label_to_model || {}).map(
                          ([label, model]) => (
                            <span key={label}>
                              {label}
                              <span>→</span>
                              {modelName(model)}
                            </span>
                          ),
                        )}
                      </div>
                      <Markdown>{review.ranking}</Markdown>
                    </>
                  )}
                </div>
              )}
            </div>
          </>
        )}
        {stage3 &&
          !running &&
          !metadata.error &&
          !metadata.interrupted &&
          onChallenge && (
            <StressTestForm
              id={messageIndex}
              onChallenge={onChallenge}
              busy={busy}
              count={models.length * 2 + 1}
            />
          )}
        {metadata.memories?.length > 0 && (
          <details className="memory-snapshot">
            <summary>
              Lessons used for this answer ({metadata.memories.length})
            </summary>
            <p>
              Exact context selected for this run. User-approved lessons, not
              verified facts.
            </p>
            {metadata.memories.map((record) => (
              <MemoryRecord key={record.id} record={record} />
            ))}
          </details>
        )}
        {metadata.sources && (
          <EvidenceRecord
            sources={metadata.sources}
            scope={`evidence-${messageIndex}`}
            audit={metadata.citation_audit?.synthesis}
          />
        )}
        {children}
        {metadata.failed_models?.length > 0 && (
          <p className="inline-warning">
            <AlertCircle size={15} />
            {metadata.failed_models.map(modelName).join(", ")} could not answer.
            The council continued with available models.
          </p>
        )}
        {metadata.failed_reviewers?.length > 0 && (
          <p className="inline-warning">
            <AlertCircle size={15} />
            {metadata.failed_reviewers.map(modelName).join(", ")}{" "}
            {stress
              ? "could not reply. The revision uses the available exchange."
              : "could not review."}
          </p>
        )}
        {metadata.interrupted && (
          <p className="inline-warning">
            This council was stopped. Completed answers are saved.
          </p>
        )}
      </section>
    </EvidenceContext.Provider>
    </RegionScope>
  );
}
