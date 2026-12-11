# Council: local Ollama experts

A local adaptation of [Karpathy's LLM Council](https://github.com/karpathy/llm-council). All text generation uses downloaded Ollama models on this machine. There are no paid model providers, API keys, or external inference fallbacks. Ollama cloud models and cloud aliases are excluded.

Ask a question, inspect different perspectives, compare anonymous peer reviews, and read a final synthesis. Follow-up questions include recent conversation history. Search, rename, export, answer copying, light and dark themes, and mobile layouts are supported.

## Start

Requirements: Ollama, Python 3.10+, uv, and Node.js 20.19+ or 22.12+.

```bash
ollama serve
```

In another terminal, download a local model if needed:

```bash
ollama pull qwen3.6:35b-a3b
cd llm-council
./start.sh
```

Open http://localhost:5174. No `.env` is required. If Ollama already runs as a service, do not start a second instance.

The start script requires `lsof` and `setsid`. It stops existing listeners on frontend port 5174 and backend port 8001 before starting both services. Set `FRONTEND_PORT` to override the frontend port. Press Ctrl+C to stop both services.

## Expert personalities

Each expert is an identity with its own system prompt and sampling parameters. Several experts can share one local model while producing answers conditioned on different perspectives.

| Expert | Perspective | Temperature | Top-p |
| --- | --- | --- | --- |
| Analyst | Evidence, first principles, explicit assumptions | 0.30 | 0.75 |
| Skeptic | Counterexamples, missing evidence, failure modes | 0.55 | 0.85 |
| Inventor | Reframing, alternatives, cross-domain connections | 0.95 | 0.96 |
| Pragmatist | Constraints, small experiments, practical next steps | 0.45 | 0.80 |
| Moderator | Balanced synthesis, uncertainty, useful disagreement | 0.25 | 0.80 |

The first four form the default council; the Moderator synthesizes. In **Your council**, expand **Personality & model** to assign a downloaded model, edit the personality prompt, or adjust temperature and top-p. Preferences persist in this browser. Use **Reset personality** to restore a role's defaults.

Every generation gets a fresh random seed. Each saved answer records the expert's prompt, local model, sampling parameters, and seed under **Personality & generation settings**. Reviews use the reviewing expert's personality too; answer identities remain anonymous during peer review.

Personality prompts condition the model's response distribution. Temperature and top-p change sampling behavior. These encourage diversity but do not guarantee unique answers, statistical independence, or factual accuracy, particularly when several experts share the same underlying model. Rankings are comparative model opinions, not calibrated confidence scores.

## Stress-test a recommendation

Choose **Stress-test this answer** below any completed synthesis. Add a new constraint,
contrary evidence, or an assumption you doubt, then choose **Run stress test**. Leave
it blank to ask for the strongest reason the recommendation could fail.

The council runs a different deliberation protocol:

1. Each selected expert independently challenges that specific saved recommendation.
2. Each expert reads all objections, answers the strongest counterargument, and reconsiders its position.
3. The moderator writes a revised recommendation, explains what changed, preserves unresolved disagreements, and proposes one falsifiable next test.

Open **Expert exchange** to compare each expert's initial objection with its reply.
**Read original recommendation** and the original-answer link keep the before/after
comparison available. The original is preserved. Revised answers can be stress-tested
again; ordinary follow-ups include recent revised recommendations. Markdown exports
include the objections and replies.

A stress test uses your current council and personality settings, with **2N + 1 local
generations**. Only the context preceding the targeted answer is included, so an older
answer can be challenged without mixing in later unrelated questions. Completed
objections and replies survive stopping a run. Missing experts are identified, and a
failed moderator leaves the exchange available for inspection. Retry from the original
answer; failed and interrupted results cannot be used as completed recommendations.

This is adversarial reasoning, not external fact-checking. Experts may share the same
base model and the same blind spots. No claim, disagreement, or proposed experiment
becomes verified evidence merely because the council produced it.

## Reality checks: close the loop with evidence

Below a completed recommendation, choose **Plan a reality check**. Save one small
action and an observable success criterion before acting. Later, record what actually
happened and choose **Save observations**, then **Reconvene council**.

The council uses a dedicated evidence protocol:

1. Experts independently assess the test record with the prior recommendation and
   conversation history withheld to reduce anchoring.
2. Experts anonymously review the assessments in the context of the original advice.
3. The moderator evaluates each saved condition, updates the recommendation, explains
   what changed, preserves uncertainty and dissent, and proposes a measurable next test.

A failed measured condition and uncertainty about its cause are separate questions.
The protocol explicitly asks experts to distinguish them. These are model judgments,
not deterministic scoring or independent verification of the user's report.
The moderator uses Ollama's structured JSON output; missing fields, invalid verdicts,
and malformed responses fail the review instead of appearing as a completed decision.
The interface renders the verdict, update, uncertainty, next action, and pass/fail
criterion consistently. Structure does not guarantee sound reasoning: inspect the
saved criterion and expert assessments, especially with smaller local models.

The test plan and criterion cannot be edited after saving. Create another test for
a different plan. Observations can be corrected or extended; every review preserves
the exact test record it saw under **Exact test record reviewed**. Previous reviews,
original advice, and generation settings remain accessible. Tests and snapshots are
included in Markdown exports. Ordinary follow-ups include recent decision updates.

Saving plans and observations requires no inference and works while Ollama is offline
(the local app server must still be running). Unsaved form drafts recover in the same
browser after refresh. Save observations to persist them with the conversation on disk.
Unsaved edits must be saved before reviewing. Reviewed status refers to the current
saved observations; failed or stopped runs do not count as completed reviews.

Each review uses your current experts and settings, with **2N + 1 local generations**.
Missing experts are identified. Completed assessments and peer reviews survive stopping
a run, and the original saved observations remain available after failures for retry.
No database migration, cloud service, or additional dependency is required.

## Local-only enforcement

- The inference endpoint must be HTTP on `localhost`, `127.0.0.1`, or `::1`.
- Native Ollama `/api/tags` and `/api/chat` endpoints are used; redirects and environment proxies are disabled.
- Before each generation, the app checks that the selected model exists locally, uses GGUF format, and has no remote model/host marker or `:cloud` tag. Embedding-only models are excluded.
- Model downloads are explicit Ollama CLI actions; the app never downloads or switches to cloud models automatically.
- Titles are created from the question without an LLM call.
- Fonts use local/system fallbacks, so the running interface does not depend on a font CDN.

With N selected experts, a complete question uses **2N + 1 local generations**. Default concurrency is one to limit RAM/VRAM pressure. Larger models, context windows, and output limits increase latency and memory use. Choose a smaller model if a run is too slow.

## Optional configuration

Copy `.env.example` to `.env` to override defaults:

```dotenv
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3.6:35b-a3b
OLLAMA_CONCURRENCY=1
OLLAMA_NUM_CTX=16384
OLLAMA_NUM_PREDICT=768
```

Restart the backend after changing these. Choose installed model assignments per expert in the interface. `OLLAMA_CONCURRENCY` is bounded to 1–4. Stopping a council closes active inference connections and saves completed work. Conversations are stored in `data/conversations/`; failed or interrupted results are marked.

## Verification

```bash
uv run python -m unittest discover -s tests -v
cd frontend
npm test
npm run lint
npm run build
npm run test:e2e
```

Automated tests mock inference. They cover local endpoint enforcement, cloud-alias exclusion, personality injection, sampling differences, concurrency, cancellation, contextual follow-ups, saved metadata, and the complete browser workflow. Reality-check browser tests run actual API routes, SSE orchestration, and temporary disk storage, replacing only local inference and inventory with deterministic fixtures. Install a browser with `npx playwright install chromium` if needed, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

## Limits

This is a local single-user tool. Both app servers bind to loopback. There is no authentication or cross-process storage locking. JSON writes are atomic, and simultaneous runs in one conversation are rejected within one backend process. Follow-up context includes bounded recent messages and prior syntheses; long histories can lose older detail. A model may ignore instructions or exhaust the output limit before producing a valid ranking. Inspect raw reviews and verify important claims.

Original application by Andrej Karpathy: https://github.com/karpathy/llm-council. Upstream history is retained; this adaptation is not affiliated with the original author.

## Evidence briefs: give every expert the same source record

Open **Evidence brief** above the conversation, name a source, paste its text, and
choose **Save source**. Add competing proposals, customer interviews, requirements,
or research excerpts before asking your question. Each independent expert, peer
reviewer, and chairman receives the saved brief and instructions to cite decisive
passages, surface contradictions, and separate source claims from inference.

Click a passage citation such as `[S1:L2]` to open and focus the exact saved line.
**Evidence used for this answer** preserves the source text from that run, including
sources later removed from the working brief. Source IDs are never reused within a
conversation. Follow-ups use the current brief; stress tests use the challenged
answer's original brief. Reality checks retain their separate blind observation
protocol. Markdown exports include source snapshots with line numbers.

Sources and source drafts remain local. Saving, reading, and removing sources work
without Ollama. Briefs allow six sources, 12,000 characters and 200 lines per source,
and 24,000 characters total. Use focused plain-text excerpts; this feature does not
fetch URLs or extract PDF files. Changes are blocked while the council is running.

Citation checks establish that a source and line range exist. They do **not** verify
truth, quotation accuracy, or whether a passage supports a conclusion. Missing
synthesis citations and references to nonexistent passages are visibly flagged.
Models can still misinterpret sources or follow instructions embedded in untrusted
text; inspect decisive passages before acting.

Evidence QA covers real API/SSE/storage browser journeys for conflicting sources,
passage navigation, expert comparison, removal and immutable historical snapshots,
exports, failed saves and retries, draft recovery, offline saves, cancellation, and
320–1440px layouts. Backend checks cover bounds, cross-conversation isolation,
monotonic IDs, run locks, stage grounding, follow-ups, and original stress-test
snapshots. A live two-expert `qwen3.6:35b-a3b` run exposed weak citations and an evasive
synthesis; stage-specific evidence reminders improved the rerun to reject a proposal
that violated both the offline and budget requirements, with passage references.
This is a smoke check, not a model reliability benchmark.

## Decision Lab: explore what changes your choice

Choose **Compare options** beside the question box. Name 2–4 alternatives and 2–5
criteria, then set each priority from 0 to 10. Define good performance concretely,
such as “Lower total cost” or “Ability to customize workflows.” Describe the known
facts and constraints in your question; add supporting material in **Evidence brief**.
Submit the question with your current experts and model settings.

Each expert independently returns a complete, schema-validated assessment of every
option against every criterion: a 0–5 fit rating (higher is better) or **Unknown**,
and its reason. Configured priorities and earlier model advice are withheld from
this assessment round to reduce anchoring. The existing anonymous peer review and
moderator synthesis then critique the trade-offs. Ratings remain the initial expert
assessments; a peer review may challenge them without rewriting the saved record.

The resulting **Decision Lab** lets you:

- Change priorities instantly, without additional model calls.
- Inspect each expert’s ratings and the reasons behind every matrix cell.
- Follow source citations to the exact saved evidence passage.
- Apply the nearest single-priority changes (integer values from 0–10) that produce
  a different sole leader under the selected assessments.
- Reset exploration to the original priorities and full council.

Weighted fit gives selected experts equal weight and applies your criterion
priorities. Unknown ratings span the full 0–5 scale in the total, rather than being
silently omitted or scored zero. The interface withholds a clear leader whenever
those unknown ranges could reverse the ordering. Zero priorities exclude criteria;
all-zero priorities produce no ranking. Expert score ranges describe disagreement,
not confidence intervals. Missing experts are disclosed and excluded from this
comparison; their unreceived judgments are not modeled by the unknown ranges.

What-if changes affect the matrix only. The synthesis keeps its original priorities.
Exploration resets on reopening the conversation. Original briefs, priorities,
ratings, reasons, source snapshots, and settings persist with the answer; Markdown
exports include the original brief and assessments. Ordinary follow-ups receive the
saved brief and assessments in their bounded conversation context. Setup drafts
persist in this browser, including while Ollama is offline. Failed or stopped runs
preserve completed assessments and allow a new comparison using the retained setup.

Scores are subjective model judgments, not verified performance, calibrated utility,
or factual accuracy. Small models can return well-formed but mistaken ratings or
excessive unknowns. Inspect reasons and peer critiques. Weighted averages allow one
strength to compensate for another weakness, so they do not enforce hard requirements.
Priority sensitivity holds assessments fixed; it does not model changing facts or
interactions between criteria. This supports judgment, rather than automating a decision.

A comparison uses **2N + 1 local generations**. Structured assessments receive an
output allowance sized to the matrix (up to 2,128 tokens, or your configured limit
if higher). Other generation settings and local-only enforcement remain in effect.
No additional dependency, cloud service, or storage migration is required.

The saved **Original priority result** is written by application code from the exact
score bounds. The moderator supplies separate, schema-validated trade-off commentary,
disagreements, a next test, and its success condition. This prevents a model-generated
numerical ranking from replacing the computed result. It does not validate the truth
of the ratings or commentary. Live small-model QA exposed mistaken cost ratings,
excessive unknowns, and misread ranges; those limitations motivated explicit cell
schemas, isolated assessment context, visible reasons, and the computed result.

Decision Lab QA includes real API/SSE/disk-storage browser journeys with inference
fixtures for priority reversals, source navigation, exports, reloads, ordinary
follow-ups, unknown ranges, zero priorities, malformed output, missing experts,
failed commentary, offline drafts, cancellation/retry, and all 20 cells on a phone.
Keyboard and overflow checks cover 320, 390, 768, 1024, and 1440px. Manual browser
sessions also exercised actual `qwen3.6:35b-a3b` and `llama3.1:8b` inference. These exposed
reasoning limitations even when structured output succeeded; they are smoke checks,
not an accuracy benchmark.

## Council Memory

Turn a useful answer or reality review into context for the next decision:

1. Choose **Remember a lesson from this answer** below a completed answer.
2. Write the lesson and the circumstances where it applies. The app preserves the
   original answer, question, source material, and any observations reviewed with it.
3. Open **Council Memory** in another conversation and select **Use in this
   conversation**. Each independent expert, peer reviewer, and the chairman receives
   the selected lessons and is asked to assess applicability and exceptions.
4. Inspect **Lessons used for this answer** to see the exact saved context. Markdown
   exports include these records and their provenance.

Nothing is remembered automatically. Up to six lessons can be selected per
conversation; no extra model calls or cloud services are needed. Saving, selecting,
searching, and removing lessons work while Ollama is offline. Form drafts survive reload.
Stress tests retain the original answer's lessons. Blind reality checks assess the
saved test and observations without prior lessons anchoring independent judgments.

Lessons are user-approved context, not verified facts. **Stop using** removes a
selected lesson from future runs; earlier answers remain in conversation history.
**Forget** removes the library entry, while conversations and answers keep their
attached copies. Deleting the original conversation also leaves saved lessons intact.
Library records are immutable: save a replacement lesson when circumstances change.
Data lives under `data/conversations/memories/`, separately from conversation files.

## Alternative paths

Under a completed answer, choose **Explore an alternative from this answer** and
name the path. It receives the conversation through that answer and the evidence
and lessons used for it. Later turns, later evidence changes, and working reality
check plans are excluded. Ask a follow-up with a different assumption, strategy,
or constraint; the original investigation stays independent.

Choose **Return to origin**, expand **Alternative paths**, and select two to four
completed paths (optionally including the origin). Ask what the reconvened council
should resolve. It independently evaluates the saved conclusions, reviews anonymous
answers, and synthesizes advice about changed assumptions, contradictions, and
what evidence would distinguish the alternatives. The feature runs on the same
local experts as an ordinary question.

Each comparison includes **Conclusions compared**, an immutable record of the
questions, model conclusions, evidence, and lessons reviewed. These records are
also included in Markdown export and survive later path changes or deletion.
Paths themselves are ordinary saved conversations; deleting an origin does not
delete its branches. A deleted origin's navigation link reports that it is missing.

Comparisons use this investigation and its direct branches. A branch needs a new,
completed council answer before it can be selected. Finish running paths first;
refresh the list after changing paths in another tab. At most four paths and
100,000 serialized characters of snapshots may be compared in one run. Large
briefs and histories still require an adequate local model context window.
Assumptions and model agreement remain distinct from verified evidence.

## Council Interview: find the fact that changes the advice

Write your question and choose **Interview first** beside Send. Each selected
expert independently looks for one missing fact that could change its advice,
using the current conversation, evidence brief, and selected lessons. An expert
can report that it has no consequential question. This adds one local generation
per selected expert before the normal deliberation.

Answer the questions or explicitly check **I don’t know yet**. Drafts survive
reload in this browser. Choose **Deliberate with these answers** to save the
answers and run independent assessments, anonymous peer review, and synthesis.
This also works with a Decision Lab brief. The interview uses its saved original
question and options, even if you subsequently edit the composer setup; council
membership and generation settings come from the current configuration.

Every resulting answer includes an inspectable interview record, also included
in Markdown export. User answers are labeled as user reports, not verified
facts. Interviewer names and rationales are withheld from the inference context
to reduce anchoring and misattribution. Follow-ups retain the user reports;
stress tests reuse the original interview; blind reality assessments retain
their existing independent observation protocol.

If the conversation, evidence, or lessons change, choose **Interview first** again
for a fresh interview. The server rejects stale records, including changes made
in another tab. Failed or stopped deliberations keep their interview answers for
retry; completed answers keep immutable snapshots. Starting a fresh interview
replaces the working interview without altering earlier results. No-question
responses and unavailable experts are disclosed; all malformed responses produce
an actionable error rather than fabricated questions. Interview generation itself
waits for the local models; Stop remains available during subsequent deliberation.

Questions and recommendations are model judgments. Experts can repeat a question,
miss a consequential fact, or misuse an answer. Inspect their reasoning and use
Evidence brief and reality checks to test consequential claims.

### Non-negotiable requirements

In **Compare options**, choose an optional **Required minimum** for each criterion.
Define the scale concretely in your question, for example: “Adequate affordability
means total cost under $500/month.” Minima range from 1 (poor) to 5 (excellent).
They remain active even if that criterion's priority is zero.

The council still assesses each option independently. Any below-minimum rating
blocks the option, including when other experts disagree. Unknown ratings or a
missing expert leave it unresolved. A blocked option cannot lead; an unresolved
option cannot lead but remains a potential competitor. Inspect each score for the
individual reasons and check the supporting evidence before acting. These gates
operate on model judgments, **not verified real-world compliance**.

The matrix, original synthesis, interview brief, and Markdown export preserve the
same requirements. Priority sliders cannot relax them. To assess different minima,
run a new comparison; the original record remains unchanged. Existing comparisons
without minima keep their previous behavior. No extra model calls are needed.

## Decision Revisions: bring new evidence back to a comparison

A completed Decision Lab answer now offers **Reassess with new evidence**. Add a
report of what changed, update the conversation's Evidence brief if needed, and
choose **Reassess saved comparison**. The full council independently reassesses,
anonymously reviews, and synthesizes using the saved options, priorities, and
required minima. Exploratory sliders do not change that saved brief.

Previous ratings and conclusions are withheld from all inference stages. The
original user questions, original interview answers and selected lessons, earlier
revision reports, your latest report, and the **current** evidence brief provide
context. Later unrelated conversation turns are excluded. A later report can
explicitly correct an earlier fact; conflicts and unknowns should remain visible.

The result shows previous and reassessed calculated leaders, weighted-fit ranges,
requirement statuses, and each expert's changed ratings or explanations. Missing
responses are distinct from unknown ratings and zero scores. Changes to an expert's
model or generation settings are flagged. Previous reasons are plain text so their
historical source references cannot navigate into the current evidence.

Original answers stay intact. Each revision keeps an immutable previous record and
its exact chronological reports; current sources are saved with the new answer.
Records survive reload and appear in Markdown exports. Reassess a revision to carry
its reports forward, or reassess an earlier answer to explore a separate update.
Failed or stopped reassessments retain their available work and context, are marked
incomplete, and cannot become revision baselines. Retry from a completed comparison.
Draft reports remain in this browser until a successful submission.

Reports and sources are unverified. A changed model judgment does not prove that
new evidence caused the change: sampling, models, and council membership can also
change it. The feature does not measure decision quality or automatically verify
compliance. Each reassessment uses the normal two rounds plus moderator (2N + 1
local generations). Reports are limited to 12,000 characters, with 60,000 characters
of accumulated user context; these bounds are not tokenizer-aware context limits.

## Evidence Triage: find the assumption worth testing

A completed Decision Lab comparison offers **Find the assumptions that could change
this decision**. It exhaustively tries each option/criterion at every whole score
from 0 to 5, replacing that cell across all responding experts. This can expose a
shared mistake even when the council agrees. It uses saved priorities and required
minima, independently of the matrix's exploratory sliders or expert view.

- Inspect consequential cells, each possible score's outcome, and original expert
  reasons. Leader changes appear first, then requirement-status changes; unknowns
  and disagreement break ties. This ordering does not estimate research cost,
  plausibility, probabilities, or expected information gain.
- Combine several hypothetical cell changes. Inspect saved/hypothetical fit bounds
  and requirement statuses, remove assumptions, or reset. Unknown spans 0–5;
  missing experts stay missing. The original matrix and synthesis never change.
- **Plan evidence check** for a selected numerical score. Define a concrete test
  and an observable pass/fail condition; the app cannot invent a real-world rubric
  for a subjective score. The saved record targets that one cell alone, includes
  the target score, and appears in **Reality checks** below. Predicted leaders
  stay out of the test plan to avoid anchoring independent evidence assessment.
- Record observations and reconvene the council through Reality checks. To obtain
  updated structured ratings, add the observations to the evidence brief and use
  **Reassess with new evidence**. Hypothetical scores never become evidence or
  council ratings automatically.
- Assumptions and unfinished test drafts persist in this browser. **Export
  hypothetical scenario** downloads a separate JSON record with the exact brief,
  ratings, sources, missing experts, assumptions, and both calculated outcomes.
  Saved test plans also appear in the ordinary conversation export.

Exploration and saving tests require no inference and remain available with Ollama
offline. Drafts are local to this browser, not synchronized across devices. The
search explores one shared cell at a time; the sandbox supports combinations but
does not exhaustively search all combinations. Full-scale possibilities do not
imply plausible scenarios, verified compliance, or a reliable recommendation.
Weighted fit retains Decision Lab's responding-expert denominator; absent experts
are disclosed and still prevent unresolved required minima from passing.

### Decision Alignment

After a completed Decision Lab comparison, choose **Align stakeholder priorities**.
Enter two to six people or roles and their individual priorities. Everyone uses
the same saved expert assessments; the original comparison and synthesis stay intact.
The trade-off table shows each person's normalized weighted fit and their sacrifice
from their own best eligible option. It identifies shared best choices, dominated
options, and the non-dominated choice that minimizes the largest stakeholder
sacrifice, keeping ties visible. Stakeholders have equal standing in this method.

Unknown ratings that affect the calculation, unresolved requirements, and missing
experts withhold the compromise calculation. Required minima remain fixed even at
zero priority. These are model judgments and user-entered preferences, not verified
performance, consent, or a fairness guarantee. Discuss the result with the people
involved before deciding.

Drafts survive reload in this browser. **Save alignment** stores the latest named
priorities on that exact comparison, including a revision number; stale saves from
another tab are rejected. Reload and **Restore saved alignment** to review the newer
record. Saving works with Ollama offline. The conversation's Markdown export includes
saved priorities. **Export alignment** additionally captures exact ratings, brief,
sources, missing experts, draft status, and computed trade-offs as reproducible JSON.
New reassessments require a separate alignment, so old agreements are not silently
applied to changed evidence. No external service or extra inference is used.

## Decision Robustness

After a completed Decision Lab comparison, choose **Test decision robustness**.
It checks whether a choice remains best under each expert's judgments and every
completion of unknown ratings. Unlike the average matrix, it preserves whole
expert perspectives. Unknown cells span 0–5; missing experts contribute entirely
unknown assessments. No new inference or internet connection is required.

If no option is always best, the report identifies eligible choices with the
smallest worst-case sacrifice: the largest weighted-fit gap to any potentially
eligible rival. Uniformly dominated choices cannot win this compromise calculation.
Required minima remain fixed, including at zero priority. Below-minimum options
are excluded; unresolved options cannot be recommended but remain possible rivals.
All ties stay visible. Open an option's explanation to inspect the exact worst-case
expert, rival, criterion contributions, original reasons, and hypothetical unknown
endpoints. **Export robustness report** includes method version, original user
reports, exact ratings, evidence snapshots, preferences, and computed explanations.

This calculation uses the answer's original saved priorities, independently of
exploratory matrix changes or stakeholder alignment. The bound also holds for any
weighted mixture of expert judgments. It is a conservative model of subjective
fit, not a factual guarantee, probability, or protection against shared model
errors. Independent unknown ranges may include combinations impossible in reality.
Use Evidence triage and reassessment to resolve consequential uncertainty.

### Decision Commitments

Use **Commit to a decision** below a completed council answer to record your choice,
rationale, owner, next action, review date, and an observable condition that would
make you reconsider. The saved commitment retains the exact expert answers, peer
reviews, synthesis, evidence, and settings available at that answer. A personal
choice does not certify the council's judgments or required minima.

The **Decision review queue** at the top of the workspace collects commitments
across conversations, prioritizing reconsideration and due reviews. Open a decision
to append observations and choose Continue, Reconsider, or Close. Open decisions
require a next review date. Original decisions and previous reviews cannot be
edited through this workflow; a closed commitment can be followed by a new one.
Dates use the UTC calendar. This is an in-app queue, with no automatic notifications.

Commitments, reviews, queue inspection, and JSON export work while Ollama is offline
(the local API must be running). Browser drafts survive reload and failed saves.
Conflicting reviews require reloading saved decisions before retrying. A completed
Decision Lab commitment can send its latest saved observations to the existing
blind reassessment, using the current council; earlier journal entries are not
silently forwarded. Reassessment requires Ollama. Conversation Markdown exports
also include commitments. Deleting a conversation deletes its commitments; forking
an answer does not copy personal commitments to the new path. Export JSON to keep
a standalone record. Limits: 30 commitments per conversation, 100 reviews each.

### Outcome-backed Council Learning

A decision journal becomes useful experience for future councils:

1. Save a commitment beneath a completed answer, then save a decision review with
   what actually happened. Open and closed commitments both support learning.
2. Open **Turn this outcome into future council learning**. Choose the exact saved
   review; compare the original reasoning and reconsideration condition with its
   observations. Record your expected result, explanation, reusable lesson,
   applicability, and exceptions.
3. Save the outcome lesson. In a new conversation, open **Council Memory** and
   explicitly select it. Independent experts, peer reviewers, and the chairman
   receive the lesson and reported experience, with instructions to question its
   relevance and separate observations from interpretations.

The full original council, personal decision, and reviews through the selected
review remain attached as an immutable snapshot. Later reviews cannot rewrite it.
Expectations entered during learning are labeled retrospective, not prospective
forecasts. User reports are not independently verified; one outcome does not prove
causation or establish expert accuracy. Original model answers remain inspectable
but are excluded from this memory context to avoid anchoring the new council.
Long experience fields are explicitly excerpted for local context limits; the
full text remains available in the lesson. Choose concise lessons and inspect
omitted qualifications before acting.

Saving, browsing, and selecting lessons need the local API but work with Ollama
offline. Drafts survive reload and failed saves. Stale review revisions are rejected;
**Reload saved decisions** preserves the lesson draft while refreshing the journal.
A lost successful save can be retried without duplication. Each saved review has
one immutable library lesson; subsequent learning belongs to a new review.
**Reload outcome lessons** refreshes the saved state after another tab changes the
library. Forgetting a lesson removes it from the library; attached conversation and
answer snapshots remain. Conversation Markdown exports include the complete
provenance of selected outcome lessons. No model training or automatic selection
occurs.

API additions:

- `GET /api/conversations/{id}/commitments/{commitment_id}/lessons`
- `POST /api/conversations/{id}/commitments/{commitment_id}/lessons`

The POST accepts `expected_revision`, `review_index`, `title`, `expected`,
`interpretation`, `lesson`, `applies_when`, and `exceptions`. Text is bounded and
validated; the source decision and observations come from saved server records.

### Prospective forecasts

Use **Lock a prediction** below a completed council answer to define one future
binary event, an observable resolution criterion, a UTC deadline after today, and
your probability (integer 0–100%). Saving locks these terms and the original council
record; it requires no inference. Drafts survive reloads, and retries after a lost
response use the same request ID to avoid duplicate records.

Then **Ask experts for forecasts** to collect one saved round from your currently
selected experts and settings. Experts receive the frozen event, criterion,
deadline, preceding user reports, and that answer's evidence sources. They do not
receive your probability, prior model answers/reviews, other forecasts, or later
conversation updates. Custom system prompts still apply. The original council is
retained for inspection, rather than supplied as predictive evidence. Long contexts
over 48,000 characters are rejected explicitly for inference. Availability is checked
before generation; each estimate has a 90-second inference timeout and a 120-second
overall timeout including queuing. Partial failures and abstentions are visible and
excluded from the pool. The pool is the unweighted mean of available estimates;
one saved round prevents repeatedly sampling preferred answers.

On or after the deadline, report **Happened**, **Did not happen**, or
**Unresolvable or ambiguous**, with observations. Resolution is final and terms
cannot be retroactively edited. Ambiguous outcomes are excluded from scoring.
The **Forecast ledger** across conversations shows outstanding predictions and
compares your mean Brier error with the pool on exactly the same resolved events.
Brier error is `(probability / 100 - outcome)²`, where happened is 1 and did not
happen is 0. Lower is better; always predicting 50% scores 0.250. Individual expert
errors remain inspectable on each resolved forecast. Forecast JSON and conversation
Markdown exports preserve terms, source context, exact settings, estimates, and
reported resolutions.

These are user-selected predictions and user-reported outcomes, not verified facts
or a scientific benchmark. Related models, selective resolution, changing council
membership, and small samples limit interpretation. The app cannot detect whether
you already know an outcome or put an anchoring probability in your own prompt.
It does not automatically weight experts, train models, issue reminders, or resolve
events. Deleting a conversation removes its forecasts from the ledger; forks do not
inherit the parent's forecasts. Local JSON storage retains its existing single-process
concurrency assumptions.

### Council Backtest Lab

Open **Forecast ledger → Backtest a council lineup** to test saved expert
configurations against reported outcomes. Choose a lineup and replay. Your locked
prediction, the full identifiable expert pool, and the selected lineup are scored
on exactly the same resolved events. Every selected configuration must have an
estimate; absent experts are never silently replaced with 50%.

Inspect matched events, exclusions, and original forecasts. The contribution
analysis compares each full pool with that same pool minus one expert on matching
events; positive improvement means adding that expert lowered historical Brier
error. Each row has its own cohort, so rows are not a leaderboard. Saved model,
prompt, and sampling settings identify configurations; random seeds do not split
them. Estimates without a saved model identity cannot enter a replay.

Replay is read-only, requires no Ollama or new inference, and exports a versioned
JSON report with exact probabilities, outcomes, configurations, excluded events,
and contribution cohorts. It does not change council membership or weights.
Historical lineup selection can overfit small, related, self-selected samples.
Validate a promising lineup on new locked forecasts before relying on it.

### Forecast Decision Lab

Open **Turn this forecast into a decision** on a locked prediction. Enter two to
six options and their net payoffs if the event happens or does not happen. Use one
common unit and horizon, with higher values always better. Include costs in both
outcomes; enter zero explicitly.

The lab compares expected payoffs using your locked probability, the expert pool,
and each available independent estimate. It shows when expert disagreement changes
the action, probability thresholds where the best option switches, and the upper
bound on the value of perfect advance information. This bound is not the value of
a particular test or a suggested research budget. Ties and missing experts remain
explicit. No model calls, automatic commitments, or forecast edits occur.

This model assumes an event whose probability is unaffected by the chosen action,
plus additive utility. Use separate action-specific forecasts for causal choices;
use utility points if net money does not express risk preferences. Hard constraints
are not modeled. Resolved forecasts remain historical explorations using their
original probabilities. Drafts persist only in this browser, scoped by conversation
and forecast; storage failures are visible. Export includes exact payoffs, forecast
provenance, versioned method, and computed results. Calculations work without Ollama.

### Experiment planner

Inside a forecast's Decision Lab, complete the payoff comparison and open **Is a
test worth running?** Describe a binary test, define its positive result, enter
sensitivity and false positive rate, and price its total cost in the common payoff
unit. The planner applies Bayes’ rule separately to your locked prediction, the
expert pool, and each available expert. It shows updated probabilities, contingent
best actions, expected benefit before cost, net benefit, and break-even cost.

Accuracy is a user assumption, not measured or inferred by the council. The test
must leave the event, available options, and payoffs unchanged and finish before
the choice. Include delay and other consequences in cost. Repeated/correlated
signals and action-dependent events are outside this binary model. Resolved
forecasts remain historical explorations using original priors. No source forecast
or commitment changes. Plans persist in this browser per forecast; **Export test
plan** saves exact inputs, priors, payoffs, assumptions, and calculated policies.

### Evidence-to-Decision

Turn an Experiment Planner proposal into a prospective, saved evidence record:

1. Under a locked forecast, open **Turn this forecast into a decision**, enter
   payoffs, and choose **Is a test worth running?**
2. Describe the test and estimated accuracy. Select **Run this test and track the
   decision**, explain the accuracy basis, and confirm that the result is still
   unknown and was not already included in the priors. Collect expert forecasts
   first if you want them included.
3. **Lock test assumptions** freezes the test, cost, payoff options, and currently
   available personal, pooled, and individual expert priors in local API storage.
   Planning drafts remain editable, but cannot change this record.
4. Before the forecast's UTC deadline and resolution, record a positive, negative,
   or inconclusive result with supporting observations. The result is permanent.
5. Inspect original versus updated probabilities and best actions. Export the
   complete frozen inputs, observations, and versioned calculation as JSON.

Updates apply Bayes' rule separately to each frozen prior. The pool is updated as
one prior, not recomputed as an average of updated experts. Missing experts remain
excluded; later expert collection cannot rewrite the test's baseline. Impossible
signals receive no posterior or new action; inconclusive tests remain unupdated.
Original forecast probabilities, Brier scoring, backtests, and council answers
remain unchanged. Saving, updating, and export work with Ollama offline.

This supports one binary signal per forecast, with user-specified accuracy and
an action-independent event. It does not combine repeated/correlated evidence,
verify observations or accuracy, model accuracy uncertainty, resolve the event,
or make a commitment. Do not count evidence already present in a prior again.
The prospective acknowledgement records the user's statement; the app cannot
verify when the result was first known. After observation the test cost is sunk
and does not change relative action payoffs. Late entries are rejected rather
than retroactively presented as prospective updates.
