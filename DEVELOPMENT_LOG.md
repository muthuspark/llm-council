# Development log

## Iteration 1 · 2026-12-08 · Council Memory

**Final status: COMPLETE**

### Discovery and selection

Reviewed the current working tree, recent commits, product/design context, API,
local providers, orchestration, persistence, result views, existing tests, and
README. No development log existed. Recent committed history covered the original
three-stage council and progressive updates; the substantial pre-existing working
tree already contained local expert configuration, stress tests, evidence briefs,
reality checks, and Decision Lab. These features were preserved, not reimplemented.

Candidates considered:

- Automated external research: valuable, but adds retrieval quality and external
  service dependencies, and the app already accepts inspectable evidence briefs.
- Disagreement-directed debate: promising, but overlaps substantially with existing
  objections, expert replies, and revised recommendations in stress tests.
- **Reusable learning across decisions:** selected. Reality checks already connect
  recommendations to reported outcomes, but a new conversation starts without those
  lessons. Explicit, provenance-preserving memory closes that gap without extra
  inference, external infrastructure, or implicit promotion of model claims to facts.

Expected user impact: less repeated explanation, fewer repeated mistakes, and a
council that can carry the user's learning into subsequent decisions. Expected
business impact: cumulative personal value and stronger reasons to return to the
workspace. These are hypotheses; neither retention nor a quantitative 10x gain has
been measured by this iteration.

### Acceptance criteria and results

1. Save a user-written lesson and applicability from a completed synthesis or
   reality review, including immutable source provenance. **PASS:** bounds,
   invalid/failed/interrupted sources, whitespace, original question/answer, sources,
   and reviewed observations tested. Saving also works with Ollama offline.
2. Select a lesson in another conversation; independent answers, anonymous review,
   synthesis, and Decision Lab receive the same curated context. **PASS:** API
   prompt assertions, actual SSE browser journey, and real local-model smoke test.
3. Inspect exact lesson snapshots for each answer; removing library entries or
   selections cannot rewrite history. **PASS:** reload, detach, delete, export,
   source-conversation deletion, and original-context stress tests tested.
4. Require explicit selection, distinguish context from verification, and preserve
   blind reality assessments. **PASS:** no automatic recall; six-lesson limit;
   applicability and exception protocol; reality checks omit prior lessons.
5. Complete browser QA, failure recovery, mobile checks, regression checks, lint,
   build, and automated tests. **PASS:** results below.

### Implementation

- Added immutable JSON lesson records in a separate `memories/` subdirectory using
  atomic writes, so conversation listing remains compatible with existing data.
- Added list/create/delete library endpoints and idempotent conversation selection
  and removal endpoints. Conversation changes respect active-run locks. All
  record operations work independently of model availability.
- Lesson provenance preserves the original final answer and question, source
  records, and exact reality-review experiment snapshot where available. Deleting
  the original conversation does not destroy the lesson's provenance.
- Only curated lesson text and applicability enter inference, avoiding automatic
  reinjection of old model outputs. Each stage receives instructions to assess
  relevance, changed circumstances, conflicting evidence, and exceptions. The
  current question and evidence take precedence over previous lessons.
- Stress tests reuse the original answer's selected lessons. Blind reality reviews
  retain their existing evidence protocol without prior lessons anchoring them.
- Added an inline searchable library, explicit selection, provenance disclosure,
  confirmed library removal, an inline lesson form, reload-safe drafts, actionable
  errors, success feedback, and automatic library refresh after save.
- Added per-answer lesson disclosure and Markdown export of exact snapshots.
  Clarified retention behavior in conversation deletion copy and documentation.

Files added: `backend/memory.py`, `frontend/src/components/CouncilMemory.jsx`,
`tests/test_memory.py`, `tests/serve_memory_e2e.py`,
`frontend/e2e/memory.spec.js`, `DEVELOPMENT_LOG.md`.

Files updated: `backend/main.py`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`,
`frontend/src/components/CouncilResult.jsx`, `README.md`, `DESIGN.md`.
Other pre-existing changes in the working tree were left in place. No deployment,
push, production infrastructure change, or destructive database operation occurred.

### Adversarial browser QA: actual results

Ran Chromium through Playwright against Vite and temporary API/storage servers.
The reproducible fixture replaces only inventory/inference; API validation, SSE,
request handling, persistence, and the React interface are real.

- Planned a 20-person pilot, saved 5 completions against a 12-completion criterion,
  reconvened the council, saved a lesson from the review, created a new conversation,
  searched/selected the lesson, and inspected its original observations. **PASS.**
- Reloaded selection, ran a new council, inspected independent expert answers and
  peer review, and verified nine inference prompts contained the selected context.
  Detached and forgot the lesson, reloaded, and verified historical snapshots and
  exported provenance still included the earlier observations. **PASS.**
- Whitespace input disabled submission; unsaved lesson drafts survived reload;
  injected HTTP 503 save errors preserved drafts and allowed retry. **PASS.**
- Saved by keyboard with Ollama offline; injected a selection HTTP 503, checked
  that selection did not change, then retried successfully. **PASS.**
- Checked overflow at 320, 390, 768, and 1024 pixels. Inspected phone and desktop
  screenshots, including dark theme. **PASS.**
- Successful memory journey captured zero page JavaScript errors and zero HTTP
  responses with status >=400. Intentional failure tests displayed their expected
  errors. **PASS.**
- Existing critical journeys: conversation management, configuration, themes,
  generation errors, cancellation, stress-test exchanges, evidence citation
  navigation, source removal, reality-check revisions, Decision Lab priority
  changes, unknown ratings, and export. **PASS: 21/21 full-suite scenarios.**

Real inference smoke test, beyond the controlled fixture:

- Isolated API on port 8017 with temporary storage, actual local Ollama `ornith:9b`,
  two experts (Analyst and Skeptic), and Moderator. Generated original advice,
  saved "Pilot completion gate", reused it in a new conversation, generated a new
  deliberation, and inspected its exact memory snapshot. **PASS.**
- The second synthesis explicitly referenced the earlier 5/20 result and recommended
  another targeted pilot before broad launch. Zero page JavaScript errors. This is
  evidence that context reaches real inference, not proof that memory always
  improves judgment or that model-generated claims are verified.
- An initial smoke attempt was interrupted when its temporary API process ended
  after generation; saving reported "Failed to fetch". It was not counted as a
  pass. Repeated the entire journey with the server and browser managed by one
  runner; the repeat completed successfully.

Local QA artifacts: `/tmp/council-memory-live.log`,
`/tmp/council-memory-live.png`, `/tmp/council-memory-mobile.png`,
`/tmp/council-memory-desktop.png`, `/tmp/council-browser-tests.log`,
`/tmp/council-python-tests.log`. Temporary artifacts are not committed app data.

### Automated checks

- `.venv/bin/python -m unittest discover -s tests -v`: **54 passed**, including four
  new memory tests covering lifecycle, provenance, all-stage context, comparisons,
  active-run locks, limits, history isolation, and blind reviews.
- `cd frontend && npm test`: **8 passed**.
- `cd frontend && npm run test:e2e -- --workers=2`: **21 passed**.
- Repeated the two memory browser journeys after additional selection-failure,
  dark-theme, and stable phone-screenshot checks: **2 passed**.
- `npm run lint`: **PASS**. `npm run build`: **PASS**.
- `git diff --check`: **PASS**.

### Bugs discovered and fixed

- Creating a conversation during first lesson selection remounted and closed the
  memory panel. Kept the global library component mounted while conversation props
  change; verified the selection and provenance journey again.
- Reusing the evidence panel's class made existing evidence selectors ambiguous.
  Gave memory its own identity and shared styles through CSS `:is`; reran all
  regression scenarios successfully.
- Initial styling referenced nonexistent border/text tokens. Corrected to the
  existing line/ink tokens and inspected the resulting screenshots.
- Clarified lesson-removal semantics and explicitly distinguished historical
  lesson mentions from current selections in inference prompts.
- Corrected singular selection copy and waited for the navigation transition
  before capturing a phone screenshot.

### Remaining limitations

- Selection and lesson writing are deliberately manual. There is no semantic
  retrieval, autonomous lesson extraction, or automatic truth verification.
- Records are immutable. To revise learning, save a replacement lesson and change
  selections. Library deletion leaves attached conversation and answer snapshots
  intact, as explained in the interface; it is not a purge of historical copies.
- Models may misuse or disregard context. Prior advice remains in conversation
  history, so stopping a selection cannot make a model forget previous answers.
- Bounded lesson text reduces context growth, but long histories, evidence briefs,
  and six large lessons still consume the model's available context window.
- Real inference was smoke-tested on one installed local model. Broader decision
  quality and retention gains require evaluation with real users over time.

All stated acceptance criteria are met. No unresolved functional blocker remains.

## Iteration 2 · 2026-12-08 · Alternative Paths

### Discovery and selection

Reviewed iteration 1, the dirty working tree, recent commits, product/design
context, three-stage orchestration, API/persistence, expert settings, result views,
Decision Lab, stress tests, evidence, reality checks, memory, and test fixtures.
Preserved existing work. Recent commits cover the original progressive council;
iteration 1 added explicit, provenance-preserving Council Memory.

Candidates considered:

- Targeted expert follow-ups: useful, but mostly improves the existing conversation.
- Evidence-gap planning: overlaps with existing stress tests and reality checks.
- Automated external research: introduces retrieval dependencies into a local-only
  app that already supports evidence briefs.
- **Alternative Paths:** selected. Users can now explore incompatible assumptions
  without mixing them into one history, then ask the full council to reconcile the
  resulting conclusions. This creates collective intelligence across investigations,
  in addition to perspectives within one answer.

Expected user impact: less anchoring, safer exploration, clearer conditional choices,
less copying context, and durable records of why a recommendation changed. Expected
business impact: more valuable multi-session investigations and a stronger reason
to return. These are product hypotheses, not measured retention or a claimed 10x
improvement.

### Acceptance criteria

1. Fork a completed answer, preserving exactly its history cutoff and saved evidence
   and lessons; exclude later turns and working observations.
2. Persist independent paths and origin links; changing or deleting one conversation
   must not rewrite the other.
3. Compare two to four completed paths through independent expert answers, anonymous
   peer review, and synthesis, with explicit instructions to distinguish assumptions,
   contradictions, evidence, and unresolved differences.
4. Save and expose exact comparison snapshots that survive changes/deletion and
   appear in Markdown exports.
5. Validate complete browser journeys, errors/retry, reload, mobile layouts, console
   and network activity, regression flows, Python/frontend tests, lint, and build.

### Implementation summary

- Added atomic fork creation with strict completed-answer validation. Forks copy
  historical messages through the selected answer and only that answer's evidence
  and memory snapshots. Working reality-check plans are not copied; historical
  observations already in messages remain part of the historical record.
- Added direct-path discovery, readiness checks, and explicit selection. New branch
  conclusions are required; failed, stopped, running, unrelated, duplicate, missing,
  oversized, and invalid-count selections are rejected before inference/writes.
- Recheck snapshots after awaited inventory validation to prevent a concurrent run
  from slipping into the comparison. Comparisons reuse existing run locks and SSE.
- All three stages receive the same saved path context. Independent comparison
  assessments omit ordinary history to avoid silently privileging the origin's
  latest answer. Review instructions distinguish hypothetical conditions from
  observations, require conditional advice and distinguishing evidence, and forbid
  treating historical source IDs as current evidence.
- Snapshot provenance includes each path's title/ID, answer index, questions, final
  conclusion, evidence, and lessons. Snapshots are independent of live path records.
- Added inline fork naming, branch navigation, readiness labels, a refreshable path
  selector, reconvening question, snapshot disclosures, and Markdown export.

Files modified: `backend/main.py`, `frontend/src/App.jsx`, `frontend/src/App.css`,
`frontend/src/api.js`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.
Files added: `frontend/src/components/AlternativePaths.jsx`, `tests/test_paths.py`,
`tests/serve_paths_e2e.py`, `frontend/e2e/paths.spec.js`.

### Browser QA and fixes

Used Chromium with Playwright against Vite and real API/SSE/temporary storage.
The reproducible fixture substitutes inventory/inference only.

- Asked an original question and later follow-up; forked the earlier answer and
  verified the later turn was excluded. Reloaded the fork, explored a new assumption,
  returned to the origin, and verified the original history remained intact.
- Selected original and branch, reconvened all stages, inspected independent answers
  and anonymous peer review, and verified at least nine inference prompts received
  path-review context. Inspected saved conclusions; deleted the branch, reloaded,
  and verified immutable disclosure and Markdown export.
- Tested whitespace names, injected fork HTTP 503 with retained input and keyboard
  retry, disabled incomplete paths, failed discovery with refresh/recovery, and
  failed comparison with preserved selections/question followed by retry.
- Successful journey captures page errors, console errors, and HTTP >=400 responses.
  Expected failures are injected only in dedicated recovery scenarios.
- Checked horizontal overflow at 320, 390, 768, and 1024 pixels. Inspected phone
  light-theme and desktop dark-theme screenshots. Waited for the navigation drawer
  transition before capturing the phone screenshot.
- Screenshot review caught duplicate Evidence brief panels after navigation. Cause:
  the new sibling panel reused the evidence component's React key. Assigned a
  distinct paths key, then repeated journeys with an assertion that exactly one
  evidence panel exists and with console-error capture. **Fixed and revalidated.**
- Corrected new muted text styles to use the existing `--muted` token. Made fork and
  reconvene actions use the established secondary/primary button styles.
- Early browser attempts failed because the test incorrectly expected the empty
  composer's Send button to be enabled and used the initial textbox label for a
  follow-up. Corrected the test to wait for completed actions and use the actual
  accessible follow-up label. These attempts were not counted as passes.

### Real local-model smoke test

Ran a separate temporary API on port 8019 and Vite on port 3000 with actual local
Ollama `ornith:9b`, Analyst and Skeptic, and Moderator. No inference substitution.

- Asked whether two engineers with six weeks should build a platform or run a
  concierge pilot. The council recommended a pilot.
- Created "Committed enterprise buyer" and introduced the alternative assumption
  that a signed contract requires audit logs and SSO. The branch recommended
  prioritizing delivery and renegotiating if scope is unmanageable.
- Returned to the original and reconvened both paths. The synthesis explicitly
  recognized differing assumptions, treated contract existence as the branching
  condition, proposed conditional advice, and named contract-term verification
  as the next distinguishing observation.
- Inspected the saved two-path disclosure and screenshot. **PASS. Zero page
  JavaScript errors.** This verifies actual local inference integration, not
  universal reasoning quality or truth of model-generated advice.
- An earlier smoke runner ended after its first real answer and did not complete
  the path journey. It was not counted as a pass. Repeated the complete flow in a
  single runner; the repeated journey passed. Temporary servers were stopped.

Artifacts: `/tmp/council-paths-live.log`, `/tmp/council-paths-live.png`,
`/tmp/council-paths-mobile.png`, `/tmp/council-paths-dark.png`,
`/tmp/council-paths-browser-final.log`, `/tmp/council-paths-python.log`.

### Final automated results

- `.venv/bin/python -m unittest discover -s tests -v`: **58 passed**. Four new
  path tests cover cutoff isolation, offline forks, original-context snapshots,
  independent mutation, active-run locks, source failures, unrelated/duplicate/
  missing paths, two- and four-path comparisons, five-path rejection, snapshot
  size limits, all-stage prompts, blind comparison history, and deletion retention.
- `cd frontend && npm test`: **8 passed**.
- `cd frontend && npm run test:e2e -- --workers=2`: **24 passed**, including three
  path journeys plus all existing decision, evidence, memory, reality-check,
  configuration, conversation management, error, cancellation, and stress-test flows.
- Targeted path journeys repeated after the React-key fix with console capture:
  **PASS**. The subsequent full suite includes the added comparison-retry journey.
- `npm run lint`: **PASS**. `npm run build`: **PASS**.
- `git diff --check`: **PASS**.

### Remaining limitations and final status

- Comparisons select the latest completed conclusion in the origin or its direct
  children, not arbitrary historical answers or descendants in one flat selector.
  A branch of a branch can be compared at its own origin.
- Refresh is explicit; there is no cross-tab live subscription. Server validation
  protects against stale selections, missing records, and running/failed paths.
- Context is bounded by four paths and 100,000 serialized characters, not an exact
  tokenizer budget. Large briefs and histories can still exceed a particular local
  model's effective context. Choose fewer paths or use a larger context window.
- Forks preserve historical messages and context, not working test plans or the
  browser's model configuration. Users can change the currently selected experts.
- Deleting an origin leaves independent branches and their frozen origin label;
  navigating to a deleted origin returns the normal missing-conversation error.
  Deleting a branch does not erase comparison snapshots or exported copies.
- Model conclusions remain fallible. Real inference was smoke-tested with one
  installed local model; broader decision-quality gains need evaluation with users.

**Final status: COMPLETE.** All acceptance criteria are met. No unresolved functional
blocker remains. No deployment, remote push, production infrastructure change,
credential exposure, or destructive database operation was performed.

## Iteration 3 · 2026-12-08 · Council Interview

### Discovery and selection

Reviewed the existing dirty working tree, recent committed history, both previous
iteration records, product/design context, local providers, orchestration, API,
storage, result views, and browser/automated fixtures. Preserved prior additions:
Council Memory, Alternative Paths, Decision Lab, evidence briefs, stress tests,
reality checks, and local expert configuration. No deployment, push, infrastructure
change, credential exposure, or destructive data operation was performed.

Candidates considered:

- Automatic external research: could improve factual grounding, but adds retrieval
  quality/dependencies to a local application that already accepts evidence.
- More rounds of debate: overlaps with stress tests and alternative-path reviews;
  additional arguments cannot supply a missing user constraint.
- Outcome-based expert weighting: potentially useful, but existing outcomes are too
  sparse and confounded to justify accuracy weights or apparent calibration.
- **Council Interview:** selected. Before the council commits to advice, experts
  independently ask what missing fact could change their recommendation. Users
  supply that information or mark it unknown. Improving the shared input benefits
  every downstream perspective and comparison, rather than adding more reasoning
  around an incomplete brief.

Expected user impact: fewer confident answers to underspecified questions, useful
clarification without writing a perfect brief, and a traceable connection between
user constraints and advice. Expected business impact: stronger first-session
value and more trustworthy decision workflows. These are hypotheses; this work
does not establish a measured 10x gain or a retention lift.

### Acceptance criteria

1. Selected local experts independently generate at most one structured question
   and consequence rationale, or explicitly abstain. Invalid responses are never
   rendered as questions; partial availability is disclosed.
2. Users can answer or explicitly mark unknown, with reload-safe drafts and no
   deliberation until every question has a valid answer/status.
3. Questions and Decision Lab both use the original interview question/brief.
   All three reasoning stages receive the same clearly attributed user reports.
4. Completed/failed answers preserve immutable, inspectable interview snapshots in
   local storage and Markdown exports. Follow-ups and original-context stress tests
   retain reports; blind reality assessments retain their existing protocol.
5. Changed conversation/evidence/lessons invalidate the interview, including changes
   during awaited model validation. Failed/stopped attempts can retry without
   regenerating questions or losing answers; failures preserve actionable recovery.
6. Verify complete live-browser journeys, errors, responsive light/dark layouts,
   console/network activity, existing critical workflows, automated tests, lint,
   build, and a separate actual-local-model smoke journey.

### Implementation summary

- Added `backend/interview.py` with independent schema-constrained questions,
  bounded validation, explicit abstentions, per-expert failure reporting, and a
  user-report context compiler. Question generation uses existing local-only
  provider validation, selected identities, settings, evidence, lessons, and history.
- Added interview generation and answer-saving endpoints with existing active-run
  locks and atomic conversation persistence. SHA-256 context signatures avoid
  duplicating entire histories while detecting stale input. Validation is repeated
  after model-inventory I/O before inference begins.
- Interviews preserve the original question and optional Decision Lab brief. All
  normal deliberation stages receive the saved user reports; expert identities
  and question rationales are deliberately withheld from inference to reduce
  anchoring and misattribution. Exact original records remain inspectable.
- Saved results preserve snapshots. Follow-up user context retains reports even
  in flows that withhold prior model advice. Stress tests reuse original reports;
  blind reality reviews are unchanged.
- Added inline expert questions, consequence explanations, answer fields, explicit
  unknowns, reload-safe browser drafts, save/retry errors, generation status, and a
  secondary composer action. Uses existing theme, focus, and responsive controls.
- Failed/stopped attempts remain saved but do not consume an interview. Only failed
  pairs from the exact interview may be ignored when rechecking its original basis;
  other history or evidence changes still invalidate it. Retry excludes those
  failed attempts from inference history while preserving their audit records.

Files added: `backend/interview.py`,
`frontend/src/components/CouncilInterview.jsx`, `tests/test_interview.py`,
`tests/serve_interview_e2e.py`, `frontend/e2e/interview.spec.js`.

Files modified: `backend/main.py`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`, `README.md`, `DESIGN.md`,
`DEVELOPMENT_LOG.md`. Other pre-existing working-tree changes were preserved.

### Browser QA and actual findings

Ran Chromium through Playwright against Vite and temporary API/storage. Controlled
fixtures replace only model inventory/inference; requests, validation, persistence,
SSE, and the React application are real.

- Generated questions from Analyst and Skeptic, rejected blank/whitespace answers,
  filled a runway answer, explicitly marked demand unknown, reloaded drafts,
  deliberated, inspected independent answers and peer review, and checked that all
  five inference requests contained the saved user reports. Followed up, reloaded,
  inspected the original record, and downloaded Markdown with explicit null answers.
  Successful journey captured zero page/console errors and zero HTTP >=400 responses.
- Injected interview HTTP 503 and answer-save HTTP 503; verified retained inputs,
  visible errors, and keyboard retry. Changed evidence outside the page, observed
  stale-record rejection, then generated a fresh interview successfully.
- Tested all malformed responses (honest 502, no fabricated panel) and all experts
  asking no question (explicit caveat, valid deliberation).
- Tested Decision Lab with interview, changed the working option name afterwards,
  and verified the result used the saved original options and supplied answers.
- Failed inference after the server accepted the run, verified saved answers and
  unknown status survived reload, retried without regenerating questions, and
  inspected both the failed attempt's record and the successful result.
- Checked horizontal overflow at 320, 390, 768, and 1024 pixels. Inspected desktop
  light, desktop dark, and phone screenshots. Added spacing around field rationales.
  A phone top screenshot was initially captured during navigation's responsive
  transition; added an explicit transition-completion wait before recapturing.
- Existing regression suite exercised conversation management, configuration,
  themes, generation errors, stopping runs, stress-test exchanges, evidence
  navigation/removal, reality-check revisions, Decision Lab, Memory, and paths.

Bugs and corrections:

- Initial test helper named `run` shadowed unittest's lifecycle method. Renamed the
  helper; this was a test harness error, not an application pass.
- First browser attempt counted final-answer panels while the prior result was on
  its Peer review tab. Corrected the assertion to count result sections; reran.
- Recovery review exposed consumed interviews after failed generation. Added safe
  retry handling and both API and browser regression coverage.
- Fresh interview initially merged into stale client-side evidence after an external
  edit. Refresh the saved conversation after generation; backend context validation
  remains authoritative.
- Actual local inference exposed attribution confusion between user answers and
  interviewer identities. Removed expert identities/rationales from inference
  reports and made unknown user answers explicit. Historical records keep both.
- Corrected an undefined background token during implementation before browser QA.

### Final verification results

- `.venv/bin/python -m unittest discover -s tests -q`: **64 passed**.
  Six new tests cover independent questions, strict response validation, abstention,
  partial availability, original brief/evidence, answer validation, active-run locks,
  stale-context races, immutable snapshots, all-stage reports, follow-up history,
  failed-attempt retry, and rejection after a completed deliberation.
- `cd frontend && npm test`: **8 passed**.
- `npm run test:e2e -- --workers=2`: **29 passed**, including all existing critical
  workflows and five new interview scenarios. After final user-report prompt and
  spacing changes, reran all five interview browser scenarios: **5 passed**.
- `npm run lint`: **PASS**. `npm run build`: **PASS**.
- `git diff --check`: **PASS**.

Actual inference beyond fixtures:

- Used temporary API/storage on port 8022, Vite on port 3000, actual local Ollama
  `ornith:9b`, Analyst and Skeptic, and Moderator. Browser filled the question,
  generated two expert questions, supplied runway/customer/timeline facts in one
  answer, explicitly marked the other unknown, ran all three stages, inspected
  the immutable record, and checked persistence. **PASS; zero page JS errors.**
- Initial run recommended a pilot using the six-week runway but introduced weakly
  supported customer assumptions and an illustrative request-volume threshold.
  Strengthened the unknown/report instructions. A repeat still confused user
  answers with expert reports. The final compiler therefore omits interviewer
  identities/rationales and explicitly labels the input as user reports.
- Repeated the complete real-browser journey with that final compiler. Experts
  asked about time to value and data integration; the synthesis recommended a
  manual pilot, cited the supplied six-week runway and one-week pilot timeline,
  and retained the unanswered integration uncertainty. **PASS.** Real-model
  reasoning remains advisory; these runs do not prove universal factual accuracy.
- One repeat tried to start Vite on an already occupied port 3000. It used the
  existing Vite process from the same smoke runner/workspace and completed. The
  final runner explicitly reused that server. Temporary API processes stopped;
  the task-owned Vite process was stopped after validation.

Artifacts: `/tmp/council-interview-live.log`,
`/tmp/council-interview-live.png`, `/tmp/council-interview-desktop.png`,
`/tmp/council-interview-mobile.png`, `/tmp/council-interview-mobile-top.png`,
`/tmp/council-interview-dark.png`. Playwright traces/screenshots are retained for
failed attempts in the existing ignored test-results directory.

### Remaining limitations and final status

- Question quality depends on local models. Experts may ask overlapping or
  redundant questions, miss a crucial fact, or misread an answer. Independent
  generation is not independent evidence. No semantic deduplication, automatic
  fact verification, or claimed expert calibration is introduced.
- User reports remain unverified. The app preserves unknowns and source attribution
  explicitly in records/prompts, but cannot guarantee every model respects them.
  Earlier real-model runs exposed precisely this limitation; inspect recommendations
  and use evidence briefs and reality checks for consequential decisions.
- Interview generation adds one local inference per selected expert and waits for
  them to finish. It has no per-expert streaming or separate Stop action. Existing
  Stop remains available during the resulting normal deliberation.
- Working interviews are replaced by fresh interviews. Saved result snapshots are
  immutable; unsent answer drafts are local to the browser. Changed evidence or a
  successful intervening conversation turn requires a new interview.
- Context still shares the local model's finite window with history, sources, and
  lessons. Bounds are character-based, not a tokenizer-aware budget. Additional
  interview questions are not generated automatically after each answer.
- Broader decision-quality improvement and business impact need real-user outcome
  evaluation. No quantitative 10x result is claimed.

All functional acceptance criteria are met. No unresolved functional blocker remains.

**Final status: COMPLETE.**

## Iteration 4 · 2026-12-08 · Non-negotiable requirements

### Discovery and selection

Reviewed all three previous iteration records, recent committed history, the dirty
working tree, product/design context, three-stage orchestration, Decision Lab,
interviews, memory, alternative paths, evidence, reality checks, persistence,
exports, and existing browser/API tests. Preserved previous work. Recent commits
still represent the original council; previous iterations exist in the working tree.

Candidates considered:

- Automatic external research: useful grounding, but retrieval quality and external
  dependencies add scope to this local application, which already accepts evidence.
- Additional debate rounds: overlaps with stress tests and path reconciliation.
- Outcome-based expert weighting: sparse, confounded observations cannot justify
  accuracy weights or calibrated confidence.
- **Non-negotiable requirements:** selected. Decision Lab explicitly warned that
  weighted averages could conceal failed requirements, yet offered no enforcement.
  Making feasibility precede preference directly changes which options can lead,
  preserves dissent, and makes missing evidence actionable without extra inference.

Expected user impact: avoid choosing an attractive option that violates an essential
constraint; distinguish trade-offs from requirements and expose unresolved gates.
Expected business impact: more useful comparisons for consequential decisions and
stronger trust in inspectable conclusions. These remain hypotheses; no measured
10x improvement or business outcome is claimed.

### Acceptance criteria

1. Optional minimum fit per criterion, validated as integer 1–5, persists through
   drafts, interview snapshots, results, reloads, and Markdown exports. Existing
   comparisons without minima retain their behavior.
2. Any below-minimum expert rating blocks the option, even if the mean passes.
   Unknown ratings and missing experts cannot silently satisfy a requirement.
   The browser and saved synthesis calculate consistent gates and unique leaders.
3. Priority changes, including setting the requirement's priority to zero, cannot
   bypass a saved minimum. Blocked options cannot lead. Unresolved options cannot
   lead but remain potential competitors. Individual reasons remain inspectable.
4. Distinguish assessed feasibility from verified real-world compliance; show
   explicit below-minimum, unresolved, and meets-assessed-minima states. Preserve
   the original result during exploratory priorities and expert views.
5. Complete live-browser journeys, failure/unknown cases, responsive/theme checks,
   existing critical regression scenarios, automated tests, lint, and build.

### Implementation summary

- Added optional strictly bounded `minimum` to decision criteria. Absent/null
  minima are omitted from normalized API snapshots for backward compatibility.
- Added conservative per-criterion gates using individual ratings rather than
  averages. Missing experts leave otherwise passing requirements unresolved.
  Zero-priority requirements remain active. Weighting still expresses preferences;
  it cannot compensate for a blocked requirement.
- Filter blocked options out of potential competitors; require a leader to satisfy
  its assessed minima and beat all remaining possible options across unknown fit
  bounds. Preserve eligible ties and prevent excluded unknowns hiding those ties.
- Moderator receives deterministic gate records and instructions to discuss what
  evidence resolves uncertainty. The saved original verdict and requirement report
  are calculated by code, independently of the moderator's prose.
- Independent rating prompts withhold numeric minima with priorities to reduce
  anchoring; user-authored questions can still contain requirements. Review,
  synthesis, and interview generation receive the original brief.
- Added native selects under criteria, scale-definition guidance, per-option gate
  labels, per-cell failure/unknown counts, and requirement explanations in existing
  reason disclosures. Saved minima remain fixed during exploration. All controls
  use existing theme tokens, keyboard focus, and responsive table behavior.
- Existing persistence/export paths preserve the added brief fields without a new
  storage system, migration, provider, model call, or external service.

Files modified in this iteration: `backend/decision_lab.py`, `backend/main.py`,
`frontend/src/decision.js`, `frontend/src/decision.test.js`,
`frontend/src/components/DecisionBrief.jsx`,
`frontend/src/components/DecisionLab.jsx`, `frontend/src/App.css`,
`frontend/e2e/decision.spec.js`, `frontend/e2e/interview.spec.js`,
`tests/test_decision_lab.py`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.
Many of these were already untracked/modified before this iteration; unrelated
working-tree changes remain in place. No deployment, push, production infrastructure
change, credential exposure, or destructive database operation was performed.

### Adversarial browser QA

Ran Chromium through Playwright against Vite and real FastAPI routes, SSE,
validation, atomic persistence, and exports, using temporary storage. Controlled
fixtures replace model inventory/inference only.

- Set a flexibility minimum, reloaded the draft, compared options, and verified
  the weighted winner (3.60/5) was blocked while the feasible option (2.40/5) led.
  Set flexibility priority to zero; the requirement still vetoed the original
  winner. Inspected the individual below-minimum reasons. **PASS.**
- Downloaded Markdown and checked both the saved `minimum` and computed blocked
  record. Reloaded and verified the original requirement and synthesis. Captured
  zero page errors, console errors, or HTTP responses >=400 in this journey.
- Required 5/5 with expert disagreement; every option was blocked and no leader
  was invented. Repeated with a missing expert and verified unresolved status and
  no eligible leader. Unknown required ratings remained unresolved rather than
  inheriting the mean of known ratings. **PASS.**
- Set a minimum before an interview, then removed it from the working draft. The
  resulting comparison retained the interview's original minimum and blocked both
  3/5 options against its 4/5 requirement. **PASS.**
- Checked horizontal overflow at 320, 390, 768, and 1024 pixels. Inspected desktop,
  phone table, and dark-theme screenshots. Requirement statuses use visible text,
  and the phone matrix scrolls within the established region. **PASS.**
- Existing regression journeys cover configuration, conversation management,
  themes, independent answers, peer review, follow-ups, evidence citation navigation,
  missing/malformed models, failed synthesis, cancellation, retry, memory,
  alternatives, reality reviews, and interview recovery. **PASS: 32/32 scenarios.**
- After extending the interview snapshot assertion, reran all five interview
  browser scenarios: **5/5 passed.**

### Bugs and QA corrections

- Review found that unknown ratings on an already blocked option could obscure a
  tie between eligible options. Calculate completeness only among possible options;
  added a three-option regression test.
- First new multi-comparison browser attempt used a helper that matched both result
  headings. Scoped it to the latest result and repeated the full suite successfully.
  This was a test-selector failure, not an application pass.
- Initial cross-language parity assertion treated the server's `clear_leader` as a
  tie list; the browser intentionally exposes ties separately. Corrected the test
  to compare unique leaders, statuses, and exact bounds over 512 input combinations.
- Actual local output exposed fenced JSON and alternate data shapes. Accept exactly
  one complete JSON fence while retaining duplicate-key, exact-cell, type, and
  bound validation. Nested cells, bare scores without reasons, extra prose, and
  incomplete output still fail. Added strict parser regression coverage and
  explicit flat-key/object-shape examples in the independent assessment prompt.
  Improved malformed-output recovery copy to suggest a model with reliable JSON.
- Initial actual-model runner used port 5175 outside the application's allowed
  origins. It could not submit and was not counted as a pass. Repeated on an
  allowed local origin; no production CORS configuration was changed.

### Automated results

- `.venv/bin/python -m unittest discover -s tests -q`: **68 passed**, including
  strict minimum validation, dissent vetoes, unknown/missing experts, saved
  synthesis/snapshots, and 512 browser/server calculation parity cases.
- `cd frontend && npm test`: **10 passed**, including vetoes at zero priority,
  unknown gates, missing experts, sensitivity, and eligible ties.
- `npm run test:e2e -- --workers=2`: **32 passed**.
- Extended interview scenarios: **5 passed** after the final interview assertions.
- `npm run lint`: **PASS**. `npm run build`: **PASS**.
- `git diff --check`: **PASS**.

### Actual local inference beyond controlled fixtures

Ran the full browser journey against a temporary API on port 8024, Vite on allowed
origin port 3000, actual downloaded Ollama `ornith:9b`, Analyst and Skeptic, and
Moderator. Inference was not substituted. A timing wrapper called the real
provider unchanged. The successful isolated run used an 8192-token context and
1024-token output setting; application defaults were not changed.

- Compared a feature-rich hosted tool that uploads documents with a limited local
  tool that never transmits them. Required on-device data fit of at least 4/5,
  weighted privacy at 1 and features at 10. Both independent experts returned the
  explicit privacy/feature ratings: hosted 0/5 and 5/5, local 5/5 and 1/5.
- Hosted tool's weighted fit was 4.55/5 versus 1.36/5 for local. The deterministic
  gate blocked hosted, and local led. Completed anonymous peer review and original
  synthesis, set privacy priority to zero, verified the veto still applied,
  reloaded, and checked the saved minimum. **PASS. Zero page errors or HTTP failures.**
- Early attempts were not counted as passes: one used an unsupported browser
  origin; another waited only for success after saved assessment validation had
  already failed. The diagnostic repeat showed nested/fenced JSON; after the
  fence fix a further repeat returned bare scores without reasons. Those outputs
  were rejected honestly. Added an explicit object-shape example; the next complete
  real-model journey passed with two valid independent assessments.
- The first successful moderator report proposed a generic offline-access question
  despite privacy already determining eligibility. Tightened the next-test prompt
  to check the original requirement directly without introducing a new requirement
  or asking facts already supplied. Model prose remains advisory; code preserves
  the original gates independently of that prose.
- Repeated the complete real-model browser journey with the final prompt. **PASS:**
  both experts again returned the correct cell shapes and stated ratings, the
  blocked 4.55/5 option could not displace the eligible 1.36/5 option, zero priority
  could not bypass the minimum, and reload retained the original minimum. No page
  errors or failed HTTP requests. The moderator still suggested checking whether
  limited features were acceptable rather than directly testing data transmission;
  this is a remaining advisory-prose limitation, not a change to the calculated gate.

### Remaining limitations

- Gates are deliberately conservative rules over subjective model ratings. One
  mistaken dissent can block an otherwise sound option; inspect its reason and
  evidence, revise the brief, and rerun. Agreement and a passing gate never verify
  actual compliance. Real-world enforcement and automated document verification
  are outside this feature.
- Minima use the existing 1–5 fit scale, not a typed budget/deadline expression
  language. Users must define meaningful thresholds in the question. Zero-priority
  criteria still need a nonzero priority somewhere else for a weighted comparison.
- A missing expert prevents requirements from clearing. Expert views are exploratory;
  changing the view can change dissent among responding experts, while missing
  council assessments remain unresolved. The original full-council synthesis is
  preserved independently of these exploratory views.
- Some local models disregard structured-output instructions. A single JSON fence
  is accepted; incorrect shapes, missing reasons, duplicate keys, or invalid values
  still fail honestly. There is no fabricated-score fallback or automatic retry loop.
- Moderator prose can remain generic or introduce an unrequested follow-up even
  after explicit instructions. The original verdict and gate report are deterministic
  and cannot be overridden by that prose. Real inference was tested with one
  downloaded model and two expert identities; this does not establish universal
  model quality, independent evidence, or calibrated confidence.

Artifacts: `/tmp/council-requirements-desktop.png`,
`/tmp/council-requirements-phone.png`, `/tmp/council-requirements-dark.png`,
`/tmp/council-requirements-live.png`, `/tmp/council-requirements-live.log`,
`/tmp/council-requirements-live-final.log`,
`/tmp/council-requirements-python-final.log`,
`/tmp/council-requirements-browser-verified.log`.
Actual-model temporary servers were stopped after each run. No production data
was used for any test.

### Final revalidation and status

After the real-model findings, repeated the entire Python suite: **68 passed**.
Frontend unit tests (**10 passed**), lint, and production build also passed. A
repeated browser wrapper returned signal status 143 after printing its 32-pass
summary; that wrapper status was not treated as a clean command pass. Ran the
full browser suite again on its own: **32 passed in 37.1s, exit code 0**. The
final actual-model journey passed with the final prompt and persisted records.
`git diff --check` passed after documentation updates.

Acceptance criteria 1–5 are met. Remaining limitations concern the fallibility of
model judgments/prose and deliberately conservative gate semantics, as disclosed
in the interface and above. No unresolved functional blocker remains.

**Final status: COMPLETE.**

## Iteration 5 · 2026-12-09 · Decision Revisions

### Discovery and selection

Reviewed all four iteration records, recent committed history, the existing dirty
working tree, product/design context, local providers, orchestration, request/run
locks, persistence, Decision Lab, interviews, evidence, reality checks, memory,
alternative paths, exports, and API/browser fixtures. Previous iterations are
primarily uncommitted working-tree changes; they were preserved. The latest
commits concern the original progressive council, not the prior iteration work.

Candidates considered:

- More debate rounds: overlaps with existing stress tests and cross-examination.
- Automatic external research: valuable grounding, but introduces retrieval and
  external-service dependencies into the local application.
- Evidence-priority analysis: could direct research, but is limited by the existing
  subjective rating scale and overlaps with priority sensitivity and next tests.
- **Decision Revisions:** selected. The existing matrix explores preferences, but
  cannot directly reassess its saved decision when facts change and show exactly
  which judgments or requirements moved. Ordinary follow-ups and reality reviews
  produce prose, losing the structured comparison. Revisions connect investigation
  back to the actual decision without re-entering options or weakening requirements.

Expected user impact: make ongoing investigations actionable, reduce anchoring to
old recommendations, distinguish changed evidence from changed preferences, and
retain inspectable reasoning over time. Expected business impact: stronger repeat
use as decisions evolve, with compounding value from saved research. These are
hypotheses; no retention measurement or quantitative 10x improvement is claimed.

### Acceptance criteria and evidence

1. Reassess a completed comparison using its saved options, priorities, and minima,
   regardless of exploratory sliders or draft briefs. **PASS:** API snapshots,
   browser priority manipulation, unchanged original records, and real inference.
2. Use independent structured ratings, anonymous review, and synthesis, withholding
   previous ratings/conclusions. Include chronological user reports, current
   sources, original interview/lessons, and exclude later unrelated turns. **PASS:**
   assertions over all five prompts with two experts, source replacement, retained
   interview/lesson context, and chained updates.
3. Display deterministic previous/reassessed outcomes, fit bounds, gate statuses,
   individual score/reason changes, unknown/missing assessments, and configuration
   changes without claiming causal attribution or measured improvement. **PASS:**
   browser eligibility reversal, missing expert, explicit unknown, temperature
   change notice, and source/settings provenance disclosures.
4. Preserve originals and exact revision records through chaining, reload, and
   export; reject failed/stopped baselines and conflicting modes. Retain drafts on
   failure, support Stop and retry, and reject invalid inputs before writes. **PASS:**
   API validation/race/cancellation tests and complete browser failure journeys.
5. Validate in a live browser, inspect responsiveness/themes, console and requests,
   regress existing workflows, and run relevant automated checks. **PASS:** results
   below, including a separate actual local-model browser journey.

### Implementation summary

- Added an optional strict `revise_of` index to the existing message and SSE APIs.
  Validation enforces a completed Decision Lab baseline, exclusive modes, active-run
  protection, and rechecks source readiness after awaited inventory validation.
- Snapshot copies only the selected previous brief, first-round ratings/settings,
  synthesis, sources, lessons, interview, and missing experts. It never nests the
  prior revision's full metadata. Chronological user reports carry forward separately.
- New inference uses current evidence and the original curated lessons/interview;
  previous ratings, model conclusions, historical sources, and unrelated later
  turns are omitted. Instructions preserve unchanged constraints and explicitly
  distinguish updates, conflicting reports, and unverified observations.
- Reused the existing structured assessment parser, requirement gates, peer-review
  pipeline, synthesis, atomic conversation persistence, SSE, and cancellation.
  No new provider, external service, storage migration, or background process.
- Calculated changes reuse `original_comparison` for both records, with the same
  saved priorities and minima. Individual changes distinguish absent assessments
  from null scores and retain reasons even when numerical scores stay unchanged.
  Model/personality/sampling-setting changes are detected separately from seeds.
- Added an inline, keyboard-accessible, reload-safe report form; success alone
  clears its draft. Existing run errors remain actionable and preserve the report.
- Added before/after outcomes, fit and gate table, expert reasons, chronological
  inputs, and exact previous provenance. Historical reasons render as plain text
  so their citations cannot resolve into new source records. Original and current
  sources remain separately inspectable. Incomplete runs are explicitly labeled.
- Added Markdown export of revision inputs and calculated changes. Ordinary
  follow-up history retains the revision's user reports for continuity.

Files added: `backend/decision_revision.py`,
`frontend/src/components/DecisionRevision.jsx`, `tests/test_decision_revision.py`.

Files modified for this iteration: `backend/main.py`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`,
`frontend/src/components/CouncilResult.jsx`, `tests/serve_decision_e2e.py`,
`frontend/e2e/decision.spec.js`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.
Other pre-existing working-tree changes remain in place.

### Adversarial browser QA and actual results

Used Chromium through Playwright with Vite, real FastAPI validation/routes, SSE,
atomic persistence, temporary storage, and controlled inference fixtures.

- Required affordability of 4/5, generated a comparison, changed an exploratory
  priority to zero, replaced the source quote, and reassessed using a price update.
  Keep current tool originally led; Build in-house led after reassessment. The
  revision retained priority 7 and minimum 4, while the original result and source
  remained intact. Inspected individual old/new ratings. **PASS.**
- Chained a second revision, inspected both reports, exported the baseline and
  calculated changes, reloaded, and retained both revisions. **PASS.**
- Whitespace disabled submission. Draft survived reload and an injected HTTP 503;
  retry completed without losing the report. Success cleared only that form's
  draft. Partial council left requirements unresolved; missing responses displayed
  as "No assessment", not zero. **PASS.**
- Changed Analyst temperature through the actual expert controls, reran with a
  null rating, and inspected "Unknown", the configuration-change notice, and the
  old 0.3 temperature in provenance. **PASS.**
- Failed moderator retained ratings, the revision record, and an incomplete status.
  Such answers offered no reassessment action. Stopping another revision preserved
  its context and draft through reload; retry from the original succeeded. **PASS.**
- Checked document overflow at 320, 390, 768, and 1024 pixels. Inspected desktop,
  phone, dark-theme, and actual-model reason screenshots. Tables scroll in a named,
  focusable region; reason columns stack on phones. **PASS.**
- Successful main journey captured zero page errors, zero console errors, and zero
  HTTP responses >=400. Injected failure scenarios produced their expected errors.
- Existing critical journeys: configuration, conversation management, themes,
  independent answers, review, follow-ups, stress tests, evidence citation scopes,
  failed generations, Stop/retry, reality checks, memory, interviews, alternative
  paths, decision sensitivity, unknowns, minima, and exports. **PASS.**

### Actual local inference, beyond controlled fixtures

Used temporary storage/API on port 8025, Vite on allowed port 3000, actual installed
Ollama `ornith:9b`, Analyst and Skeptic, and Moderator. No inference or inventory
substitutions. The isolated process used an 8192-token context and 1024-token output
setting; application defaults were unchanged.

- Original supplied facts: Hosted tool uploads documents but has full features;
  Local tool keeps documents on-device but has limited features. Privacy minimum
  4/5, privacy priority 1, features priority 10. Supplied fit rubric: privacy 0/5
  versus 5/5, feature coverage 5/5 versus 1/5. Both experts returned these ratings.
- Hosted's 4.55/5 weighted fit was blocked; Local's 1.36/5 led. Reported that Hosted
  now processes entirely on-device, updating its previous upload behavior while
  feature coverage stays fixed. Full reassessment returned privacy 5/5 for both.
- Hosted became eligible at 5.00/5 and led; Local stayed 1.36/5. Original result
  continued to lead with Local. Inspected per-expert 0→5 privacy changes and reasons,
  persisted records, and reload. **PASS: zero page/console errors or HTTP failures.**
- This is a functional smoke test using explicit supplied facts and a scoring
  rubric, not a blind evaluation of real-world decision quality or independent
  verification that a product changed. The report remains unverified in the UI.
- Task-owned API and Vite processes stopped after the runner completed. No
  production data, infrastructure, deployment, or remote push was involved.

### Bugs discovered and QA corrections

- Review caught that appending original interview answers after newer reports could
  restore an outdated fact. Added explicit chronology/conflict instructions and
  tested interview and original lesson preservation across all inference stages.
- Reusing the ordinary run function could clear the unrelated composer draft or
  restore the revision report into it on an HTTP rejection. Excluded revisions
  from composer mutations; the inline report owns its draft and clears on success.
- A generic current-memory instruction contradicted preserving original lessons
  during reassessment. Excluded revisions from that instruction and tested against
  changed working lessons.
- Initial browser attempt used a moving `.last()` locator to assert the original
  result after adding a revision. It selected the new result and failed. Scoped
  the assertion to the first matrix and repeated the entire journey successfully.
  This was a test-selector failure, not an application pass.
- Initial phone screenshot caught the existing sidebar transition mid-animation.
  Waited for its actual hidden position and recaptured the stable phone UI.
- Do not call missing historical settings a settings change. Compare configurations
  only where both saved expert profiles are available; seeds are excluded because
  every run intentionally samples a new seed. Exact profiles remain inspectable.

### Remaining limitations

- Changes reflect model judgments, not measured decision quality, calibrated
  confidence, factual verification, or proof that evidence caused a change.
  Changed membership/settings and ordinary sampling can affect outcomes.
- Reassessment preserves the saved decision definition. To change alternatives,
  criteria, priorities, or minima, start another comparison. No autonomous updates,
  document retrieval, or automatic truth promotion is introduced.
- Current sources replace the historical source set for inference. Keep still-valid
  material in the current brief and identify superseded facts in the report.
  Historical source text remains inspectable but is not silently reintroduced.
- Original interviews and lessons remain fixed; a later report can explicitly
  correct an interview fact. Models may still mishandle contradictions or context.
- New reports are bounded at 12,000 characters and accumulated user reports at
  60,000. These limits are not a tokenizer-aware budget; sources/interview/lessons
  also share the selected local model's finite context window.
- Each run uses 2N+1 local generations. No automatic retries fabricate or repair
  malformed ratings. Failed/stopped runs require retry from a completed baseline.
- Scope is completed Decision Lab comparisons. Ordinary prose recommendations
  retain their existing reality-check and stress-test workflows.

### Automated checks and final revalidation

- `.venv/bin/python -m unittest discover -s tests -q`: **75 passed**, including
  seven new revision tests for full orchestration/context, immutable originals,
  chained reports, invalid modes/bounds, partial/failed runs, active locks,
  inventory races, cancellation, original interview/lessons, unknowns, and settings.
- `cd frontend && npm test`: **10 passed**.
- `npm run lint`: **PASS**. `npm run build`: **PASS**.
- `npm run test:e2e -- --workers=2`: **35 passed in 42.8s, exit code 0**.
- Extended the revision recovery journey to change Analyst temperature, inspect
  unknowns and previous settings, then reran all three revision browser journeys:
  **3 passed**. Repeated these against the final settings-comparison guard:
  **3 passed in 13.7s, exit code 0**.
- Separate actual-model Chromium journey: **PASS**, as detailed above.
- `git diff --check`: **PASS** after implementation and documentation updates.

Local artifacts: `/tmp/council-revision-desktop.png`,
`/tmp/council-revision-dark.png`, `/tmp/council-revision-phone.png`,
`/tmp/council-revision-live.png`, `/tmp/council-revision-live.log`,
`/tmp/council-revision-live-record.json`,
`/tmp/council-revision-browser-final.log`. Temporary API/storage runners were used;
no production data was modified. No deployment, remote push, destructive database
operation, credential exposure, or unrelated file deletion occurred.

Acceptance criteria 1–5 are met. No unresolved functional blocker remains.

**Final status: COMPLETE.**

## Iteration 6 · 2026-12-09 · Evidence Triage

### Discovery and selection

Reviewed all five prior iteration records, product/design context, recent commits,
the pre-existing dirty working tree, orchestration, Decision Lab calculations,
revisions, evidence, memory, alternative paths, interviews, reality checks,
persistence, exports, and browser/API fixtures. Prior iterations mostly live in
uncommitted working-tree files; all were preserved. Recent commits describe the
original council, not those iteration outcomes.

Candidates considered:

- More expert debate: overlaps with existing stress tests and cross-examination.
- Automatic external research: potentially useful, but adds retrieval reliability
  and external-service dependencies to a local inference workspace.
- More preference sensitivity: already covered by priority sliders and reversal
  controls, and cannot detect a shared error in the council's assessments.
- **Evidence Triage:** selected. The app can reassess new observations but does not
  systematically show which observations could matter. This connects a structured
  comparison to a targeted investigation: shared-assumption analysis, hypothetical
  combinations, prospective evidence checks, reported observations, council review,
  and structured reassessment through the existing workflow.

Expected user impact: direct scarce research effort toward consequential assumptions,
expose shared mistakes despite apparent consensus, and distinguish preference
changes from uncertain performance judgments. Expected business impact: strengthen
multi-session decision investigations and reasons to return with observations.
These are hypotheses, not measured retention or a quantitative 10x claim.

### Acceptance criteria and results

1. Exhaustively try every option/criterion at all six whole scores, using the saved
   priorities, fixed required minima, and full responding council. Surface leader
   changes before requirement changes; preserve unknowns and missing experts.
   **PASS:** unanimous shared-error reversal, ties, all-blocked and empty outcomes,
   zero-priority requirements, unknown bounds, and partial-council tests.
2. Provide a clearly hypothetical multi-assumption sandbox, original expert reasons,
   saved/hypothetical fit bounds and gate statuses, reset/removal, reload-safe
   drafts, and a provenance-bearing export. Original assessments/synthesis and
   matrix exploration must remain independent. **PASS:** browser priority and
   expert-view changes, combined overrides, source-record inspection, JSON export,
   reload, unit immutability assertions, and actual local-model smoke test.
3. Require a user-defined observable test and pass/fail condition, save its exact
   cell/target score into existing Reality checks, and complete observation,
   independent-review, and structured-reassessment journeys. Retain drafts on
   rejection, isolate them by target, and support offline saving. **PASS:** real
   API/SSE/disk-storage browser journeys, whitespace rejection, injected 503,
   score-specific drafts, offline retry, council expert/review tabs, and revisions.
4. Inspect desktop/phone/themes, browser console/network activity, regress critical
   existing journeys, and pass relevant automated checks. **PASS:** results below.

### Implementation summary

- Added a bounded deterministic search: at most 20 cells × 6 scores. A hypothetical
  cell replaces that score across responding experts to test a potential shared
  assumption; absent experts are never fabricated. Search and sandbox reuse the
  existing requirement and unknown-range calculation without changing its semantics.
- Ordered cells by leader-status changes, requirement-status changes, unknowns,
  then disagreement, with stable option/criterion ordering. Labels explicitly
  distinguish possibility from plausibility, research cost, probability, expected
  information gain, or causal attribution.
- Added an inline disclosure after completed comparisons, cell selection, original
  reasons, six single-cell outcomes, numeric/unknown/restored judgments, combined
  scenarios, original/hypothetical fit and gates, removal/reset, and JSON export.
  Historical reasons are plain text so old source references cannot resolve into
  a different evidence scope. Scenario export includes original brief, ratings,
  exact source snapshots, missing experts, source conversation/index, assumptions,
  and both full calculations.
- Stored sandbox drafts per conversation/answer. Validated restored keys and scores;
  malformed values are discarded. Test drafts are additionally isolated by cell
  and target score. No model calls, provider additions, storage migration, or
  background jobs are needed for exploration or test saving.
- Reused the existing experiment API, active-run validation, atomic persistence,
  app update callback, observation forms, council review, and conversation export.
  Required observable plans/criteria remain user-written. Hypothetical scores are
  never silently promoted into observations or updated council ratings.
- Saved evidence plans identify the target assumption without predicted leaders,
  preserving the independent evidence-assessment protocol. Multi-cell sandbox
  assumptions are explicitly excluded from a single-cell evidence test.
- Added a controlled reality-review response to the existing isolated Decision Lab
  fixture so the complete evidence-to-reassessment loop is reproducible without
  requiring an installed local model. Actual API, SSE, storage, and UI remain real.

Files added: `frontend/src/triage.js`, `frontend/src/triage.test.js`,
`frontend/src/components/EvidenceTriage.jsx`, `frontend/e2e/triage.spec.js`.

Files modified this iteration: `frontend/src/App.jsx`, `frontend/src/App.css`,
`tests/serve_decision_e2e.py`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.
All other pre-existing changes remain in place.

### Adversarial browser QA and actual results

Ran Chromium using Playwright with Vite, real FastAPI routes, SSE, and temporary
storage. Controlled fixtures replace inference/inventory only.

- Generated a comparison; changed the matrix's exploratory priority and selected
  Skeptic only. Verified triage still used original priorities and the full council.
  Inspected saved Analyst reasons; hypothetically corrected affordability to zero
  and reversed the leader. Combined a second assumption, exported both calculations
  and exact original ratings, and restored the scenario after reload. **PASS.**
- Saved a concrete price-quote check targeting one cell, verified the other sandbox
  assumption was absent from the plan, recorded 250 dollars against a 100-dollar
  budget, reconvened, inspected independent assessment and peer-review tabs, and
  reassessed the original structured comparison. Reload retained observations,
  original comparison, hypothetical scenario, and new structured result. **PASS.**
- Whitespace disabled saving. Test drafts survived reload and an injected HTTP 503;
  retry while Ollama was offline saved successfully. Switching target scores opened
  a separate draft; returning restored the earlier target's exact text. **PASS.**
- Unknown restored a full-range scenario with unresolved requirements. Missing
  Skeptic assessments could not be filled by hypothetical scores or clear required
  minima. Reset recovered the original outcome. **PASS.**
- Checked document overflow at 320, 390, 768, and 1024 pixels. Inspected desktop,
  phone, dark-theme, and actual-model screenshots. Outcome controls stack on phones;
  the fit table has a named keyboard-focusable scroll region. **PASS.**
- Successful complete journey captured zero page errors, console errors, or HTTP
  responses >=400. Intentional failure tests showed the expected actionable error.
- Existing configuration, conversation management, follow-ups, themes, cancellation,
  error recovery, stress tests, evidence citations, memory, paths, interviews,
  reality reviews, decision sensitivity, minima, revisions, and exports regressed
  successfully. **Full suite: 38/38 passed in 48.0 seconds, exit 0.**

### Actual local-model smoke test

Used isolated API port 8027, Vite port 3000, temporary conversation storage,
actual Ollama `ornith:9b`, Analyst and Skeptic, and Moderator. No inventory or
inference substitution. Isolated inference used 8192 context and 1024 output;
application defaults were unchanged.

- Supplied explicit facts/rubrics: Current tool free and fixed (affordability 5,
  flexibility 1); Custom build costs 10,000 dollars and is customizable (1, 5).
  Both independent experts returned these ratings. Original priorities 7/3 led
  with Current tool. Shared affordability correction to zero led with Custom build.
- Inspected actual expert reasons, saved an evidence test, reloaded, and verified
  hypothetical state plus the unchanged original matrix. Persisted the actual
  conversation record and inspected the screenshot. All scenario assertions
  completed; the runner logged **PASS** and zero page/console/HTTP errors.
- The runner's npm child left Vite alive after assertions; stopped that task-owned
  Vite process explicitly. The wrapper then reported exit 143 during shutdown.
  This is not reported as a clean runner exit; the scenario's completed assertions,
  PASS log, screenshot, and persisted record are the smoke-test evidence.
- Final removal of predicted leader text from saved plans was revalidated by the
  isolated API/browser fixture, including explicit absence assertions. No inference
  protocol or provider was changed by this fix.
- This smoke test checks functional integration with real model output using an
  explicit rubric, not unprompted decision quality or factual verification.

### Bugs discovered and fixed

- Initial browser run used incorrect existing reassessment control labels and
  timed out. Corrected selectors to the actual labels, then repeated the complete
  workflow successfully; the failed attempt was not counted as a pass.
- Draft review found score changes could reuse a test drafted for a different
  hypothesis. Added target-score isolation and tested switching/restoring drafts.
- Initial phone screenshot captured the navigation transition. Waited for the
  sidebar's actual hidden position and recaptured/inspected the stable layout.
- Corrected singular assumption copy and added before/after fit/gate rows so users
  can inspect consequences beyond the leader label. Repeated browser journeys.
- Final adversarial review found that putting predicted original/hypothetical
  leaders in the saved plan could anchor independent evidence assessment. Removed
  predictions from the plan; target assumption, user test, criterion, and original
  source link remain. Added a browser assertion and repeated the full new journey.

### Automated results and final revalidation

- `.venv/bin/python -m unittest discover -s tests -q`: **75 passed in 4.885s**.
- `npm --prefix frontend test`: **14 passed**, including four new triage tests.
- `npm --prefix frontend run lint`: **PASS**.
- `npm --prefix frontend run build`: **PASS**.
- Full Playwright suite: **38 passed**, including three new triage scenarios.
- New browser journeys repeated after adding fit/gate rows, stable phone capture,
  and score-specific draft assertions: **3 passed**. Final plan-blinding recheck
  is recorded below.
- `git diff --check`: **PASS** before this log entry; checked again at finalization.

Artifacts: `/tmp/council-triage-desktop.png`, `/tmp/council-triage-dark.png`,
`/tmp/council-triage-phone.png`, `/tmp/council-triage-live.png`,
`/tmp/council-triage-live.log`, `/tmp/council-triage-live-record.json`.

### Remaining limitations

- Search enumerates one shared cell at a time across six whole scores, not all
  combinations or individual-expert corrections. The sandbox supports multiple
  assumptions, but no claim of exhaustive global robustness is made.
- Full-scale scenarios may be implausible. Cell ordering is not a recommendation to
  research a topic regardless of its cost, feasibility, or likelihood of changing.
- Scores and gate statuses remain model judgments. A user must define an observable
  rubric and gather evidence; the application does not turn a fit score into a
  measured fact or independently verify observations.
- Weighted fit preserves existing responding-expert semantics; absent experts do
  not receive fabricated weighted scores. They remain disclosed and prevent
  required minima from clearing. Correlated model errors can still remain unseen.
- Sandbox/test drafts live in browser storage and are not synchronized across
  devices. Browser storage loss clears drafts; saved tests remain on the local
  server and exports remain separate artifacts.
- Test planning targets one cell alone, explicitly excluding other sandbox changes.
  Structured reassessment requires the existing explicit report action and current
  evidence brief; there is no autonomous inference or automatic evidence promotion.

No deployment, remote push, production infrastructure change, credential exposure,
destructive database operation, or unrelated deletion occurred.

Final plan-blinding browser recheck: **3 passed in 11.6 seconds, exit code 0**,
including target-score draft isolation, excluded predicted leaders, HTTP failure
recovery, offline saves, and the entire evidence/reassessment loop. Final lint,
build, and whitespace checks were repeated after the last implementation edit.

Acceptance criteria 1–4 are met. No unresolved functional blocker remains.

**Final status: COMPLETE.**

## Iteration 7 · 2026-12-09 · Decision Alignment

### Discovery and selection

Reviewed all six previous iteration records, product/design context, recent git
history, pre-existing uncommitted work, three-stage orchestration, Decision Lab,
interviews, alternative paths, evidence, memory, reality checks, reassessment,
triage, storage, exports, and browser/API fixtures. Existing work was preserved.
Recent commits still describe the original council; previous iterations live in
the working tree.

Candidates considered:

- Autonomous external research: valuable but introduces retrieval dependencies and
  trust problems into a local workspace already supporting evidence briefs.
- Execution commitments and outcome tracking: substantial overlap with Reality
  checks and the evidence-to-reassessment loop.
- More exhaustive uncertainty search: extends triage, but still assumes one person's
  priorities and risks turning this iteration into another matrix enhancement.
- **Decision Alignment:** selected. The council can disagree about performance, but
  people also disagree about values. A single averaged priority vector hides whose
  interests are sacrificed. Named, independent preferences over shared assessments
  turn the existing expert council into a practical multi-stakeholder decision aid.

Expected user impact: reveal shared best choices, expose who compromises and by how
much, find balanced alternatives that no individual initially favors, and preserve
an inspectable discussion record. Expected business impact: expand use from personal
research to team/family/project decisions, increasing value per investigation and
reasons to revisit it. These are hypotheses, not measured retention or a 10x claim.

### Acceptance criteria and results

1. Enter two to six named stakeholder perspectives with independent whole-number
   priorities, requiring distinct names and at least one positive priority each.
   **PASS:** UI, six-perspective save, strict API bounds, invalid/duplicate/blank
   names, zero-only priorities, booleans, fractions, strings, and dimension tests.
2. Use the same original expert assessments, normalize each stakeholder's priorities,
   expose per-person fit and sacrifice, identify shared best choices and Pareto
   dominance, and compute equal-stakeholder minimax regret over the frontier.
   Preserve ties and the original synthesis/ratings. **PASS:** balanced third-option
   compromise, exact sacrifices, ties, shared best, dominated max-regret ties,
   scale invariance, immutability, matrix/expert-view isolation, browser exports.
3. Preserve required minima even at zero priority; show unknown fit bounds and
   withhold compromise when relevant unknowns, unresolved gates, missing experts,
   empty assessments, or no eligible options prevent a complete calculation.
   **PASS:** unit and live-browser unknown/partial/gated scenarios.
4. Save/reload named preferences per completed comparison, retain drafts on errors,
   reject stale writes, work with Ollama offline, and export reproducible inputs and
   calculations. **PASS:** real API/disk storage, HTTP 503 retry, offline save,
   concurrent-save conflict, retained stale draft, explicit restore, revisioned
   six-perspective save, JSON and conversation Markdown exports, invalid-source
   rejection and active-run locks.
5. Validate complete browser journeys, responsive layouts/themes, console/network
   activity, real local inference integration, regressions, tests, lint and build.
   **PASS:** actual results below.

### Implementation summary

- Added a deterministic alignment module that reuses the existing decision evaluator.
  Each perspective uses the full responding council and its own normalized weights.
  Sacrifice is personal best eligible fit minus candidate fit on the common 0–5
  scale. Pareto-dominated options cannot be compromise candidates; frontier options
  minimizing the maximum personal sacrifice are presented with ties intact.
- Added a progressive inline workflow with labeled native sliders, two-to-six
  stakeholder fieldsets, transparent trade-off table, requirement statuses, explicit
  uncertainty, save feedback, error recovery, restore, and export. Fieldsets stack
  on phones; the table scrolls in a named, keyboard-focusable region with a phone
  scroll hint. Existing light/dark tokens and focus styles are reused.
- Added a strict, bounded PUT endpoint on completed Decision Lab answers. Atomic
  conversation persistence stores the latest profiles, method version, timestamp,
  and monotonically increasing revision in answer metadata. Expected revisions
  reject stale writes before storage. Active council runs cannot be edited.
- Drafts retain their base revision, so reload cannot silently convert a conflicting
  draft into permission to overwrite a newer record. Reload plus explicit Restore
  saved alignment reviews the newer baseline. Original expert judgments never change.
- JSON exports include the exact brief, expert ratings/reasons/settings, source
  snapshots, missing experts, profiles, saved revision, unsaved-change flag, and
  full result. Conversation Markdown exports include saved named preferences.
- Preferences are explicitly user-entered reports. No human consent, factual
  verification, probability, measured utility, or fairness guarantee is inferred.
  No extra inference, external account, schema migration, or background task is used.

Files added: `backend/alignment.py`, `frontend/src/alignment.js`,
`frontend/src/alignment.test.js`, `frontend/src/components/DecisionAlignment.jsx`,
`frontend/e2e/alignment.spec.js`, `tests/test_alignment.py`.

Files modified this iteration: `backend/main.py`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`, `tests/serve_decision_e2e.py`,
`README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`. Other pre-existing edits remain intact.

### Adversarial browser QA: actual results

Used Chromium with Playwright against Vite, FastAPI, real SSE and temporary JSON
storage. Reproducible fixtures substitute inventory/inference only; the implemented
feature itself is deterministic and uses no inference calls.

- Generated a four-option comparison and inspected expert answers and anonymous
  peer reviews. Finance preferred affordability and Product preferred flexibility.
  Hybrid pilot minimized the largest sacrifice at 2.00 each; Legacy rebuild was
  shown as dominated. Changed exploratory matrix priorities and expert selection;
  alignment retained the original full-council judgments. **PASS.**
- Saved, reloaded, changed priorities to reveal a shared best option, restored the
  saved perspectives, downloaded JSON, and checked exact original scores, weights,
  compromise, and unsaved flag. Downloaded conversation Markdown and checked saved
  stakeholder names and method version. **PASS.**
- Blank/duplicate names and zero-only priorities prevented saving. Draft survived
  reload and injected HTTP 503. Retry saved with Ollama offline. An external second
  save incremented the revision; stale save was rejected, draft survived reload,
  and explicit restore recovered the newer stakeholder name. Added and saved six
  named stakeholders, verified the limit, then removed one. **PASS.**
- Unknown ratings preserved ranges and withheld compromise. Missing expert
  assessments withheld compromise. A required affordability gate blocked the build
  even for Product's zero affordability priority. **PASS.**
- Checked document overflow at 320, 390, 768, and 1024 pixels, including six profiles
  at 320. Inspected desktop light, desktop dark, and stable phone screenshots.
  Added an explicit horizontal-scroll hint and replaced the no-requirements status
  with "Eligible for comparison" after visual review. **PASS.**
- Successful complete journey captured zero page errors, console errors, or HTTP
  responses >=400. Dedicated failure journeys rendered their expected errors.
- Full regression suite covered configuration, conversation management, follow-ups,
  cancellation/errors, stress tests, evidence, memory, paths, interviews, reality
  reviews, Decision Lab, minima, revisions, triage, and exports.
  **41/41 passed in 57.4 seconds, exit 0.**

### Actual local inference smoke test

Ran an isolated API on port 8029 with temporary storage, Vite on port 3000,
actual local Ollama `ornith:9b`, Analyst and Skeptic, and Moderator. No inference or
inventory substitution. Isolated test context/output caps were 8192/1024; application
defaults were unchanged.

- Submitted explicit affordability/flexibility facts and rubrics for Current tool
  and Custom build. Both real experts returned 5/1 versus 1/5 ratings.
- Entered opposing Finance and Product priorities, inspected the actual trade-off
  table, saved alignment, reloaded, and confirmed Finance's named preferences.
- Both options tied in maximum sacrifice at 4.00. The application kept the tie;
  it did not fabricate a single winning compromise. **PASS.**
- Saved screenshot and exact conversation record. Zero page/console/HTTP errors.
  The runner logged PASS, exited 0, and stopped its task-owned API/Vite processes.
- This demonstrates functional integration with actual model outputs, not empirical
  evidence of improved group decision quality or consent.

Artifacts: `/tmp/council-alignment-desktop.png`,
`/tmp/council-alignment-dark.png`, `/tmp/council-alignment-phone.png`,
`/tmp/council-alignment-live.png`, `/tmp/council-alignment-live.log`,
`/tmp/council-alignment-live-record.json`.

### Bugs discovered, fixes, and automated results

- Initial browser tests used incorrect labels for the existing Synthesis tab and
  New conversation control. Corrected selectors and repeated all three journeys.
  These failed attempts are not counted as passes.
- Adversarial analysis caught the risk that a dominated option can tie on maximum
  sacrifice. The calculation filters the Pareto frontier first; a dedicated unit
  test verifies that the dominated tied candidate is excluded.
- Draft base revisions persist independently of the latest saved revision, preventing
  a reload from accidentally bypassing stale-write protection. Browser-tested the
  rejection, retained draft, and explicit recovery.
- First shell setup used unavailable `python`; repeated with `python3` before any
  dependent integration proceeded. No incomplete mutation from that command remained.
- Python suite: **78 passed in 5.041s** (75 existing + 3 alignment API tests).
- Frontend unit suite: **18 passed** (14 existing + 4 alignment calculation tests).
- ESLint: **PASS**. Production build: **PASS**.
- Full Playwright suite: **41 passed**, as recorded above.
- Targeted journeys repeated after copy/scroll/export additions: **3 passed**.
  A later six-stakeholder extension also completed **3/3** assertions, but its npm
  wrapper reported exit 143 during shutdown. This is not counted as a clean process
  exit; a direct Playwright revalidation follows below.
- `git diff --check`: **PASS**, rechecked at finalization.

### Remaining limitations

- This is a local facilitated discussion, not a multi-user voting service or an
  authenticated stakeholder approval system. People/roles and preferences are
  supplied by the user; direct participation and consent are not verified.
- Common expert ratings may contain correlated mistakes. Per-stakeholder fit is
  a weighted subjective judgment, not measured wellbeing or cardinal utility.
- Equal-stakeholder minimax regret is one explicit negotiation rule. It cannot
  guarantee fairness, capture every value, or account for interpersonal differences
  in the meaning of a 0–5 score. Dominance applies to the entered preferences only.
- Relevant unknowns and missing experts deliberately withhold the compromise rather
  than attempting robust or probabilistic optimization. Evidence triage and existing
  reassessment remain available to resolve them.
- Saved alignment is the latest record for an answer, not an append-only agreement
  history. JSON exports preserve separate snapshots. New reassessments do not
  silently inherit earlier preferences; align the new comparison explicitly.
- Drafts remain in browser storage. Saved profiles live on the local server and
  travel with the answer; cross-device draft sync and live cross-tab updates are
  not implemented. Server revision checks protect conflicting saves.

No deployment, push, production infrastructure change, credential exposure,
destructive database operation, or unrelated file deletion occurred.

### Final revalidation and status

- Direct Playwright revalidation after the six-stakeholder save/320px extension:
  **3 passed in 12.3 seconds, exit 0**. The earlier npm shutdown status did not recur.
- Waited for the Add stakeholder control's actual theme transition to finish before
  taking the dark screenshot; repeated the complete successful journey:
  **1 passed in 5.7 seconds, exit 0**. Inspected the stable dark capture.
- Final lint and whitespace validation: **PASS**.

All acceptance criteria are met. **Final status: COMPLETE.**

## Iteration 8 · 2026-12-09 · Decision Robustness

### Discovery and selection

Reviewed the existing council architecture, saved conversation flow, iteration
history (Memory, Alternative Paths, Interview, Required Minima, Revisions, Evidence
Triage, and Alignment), product/design context, current dirty working tree, recent
commits, decision evaluation, persistence, result actions, and API/browser fixtures.
Earlier iterations remain in the working tree; the latest commits still describe
the original council. Existing changes and functionality were preserved.

Candidates considered:

- Decision receipts and execution commitments: useful, but significant overlap
  with existing Reality checks, observations, and reassessment.
- Automatic external research: potentially valuable, but adds retrieval and trust
  dependencies to the local workspace and requires a separate evidence strategy.
- Targeted expert debate: overlaps with the existing adversarial stress-test cycle.
- **Decision Robustness:** selected. The average matrix can hide conflicting whole
  expert perspectives, while unknown ratings can make ordinary ranking inconclusive.
  Users need to know whether they can make a defensible choice despite disagreement,
  and exactly what scenario makes a choice lose. This extends the council's collective
  intelligence without another inference call or new infrastructure.

Expected user impact: distinguish choices that survive all modeled judgments from
choices with a bounded worst-case sacrifice; preserve minority perspectives; reveal
consequential uncertainties and avoid unnecessary extra deliberation. Expected
business impact: stronger trust, faster decisions, and repeat use for consequential
comparisons. These are hypotheses; no empirical 10x improvement, retention increase,
or factual guarantee is claimed.

### Acceptance criteria and actual results

1. Keep original priorities and each expert's complete judgments intact. Cover
   each expert and any convex mixture of judgments, expanding independent unknown
   cells over the full 0–5 scale. **PASS:** exhaustive 0–5 completions, sampled
   mixtures, immutable-input assertions, original-priority isolation in browser,
   missing experts, and actual two-expert local-model integration.
2. Identify never-worse choices or eligible minimax-regret compromises with ties
   preserved. Never recommend below-minimum/unresolved options; retain unresolved
   rivals and enforce minima even at zero priority. Exclude uniformly dominated
   choices from compromise recommendations. **PASS:** unit/API/browser checks for
   compromise, guaranteed best, ties, dominated ties, self-comparison, unknowns,
   missing experts, zero-priority gates, and no eligible option.
3. Show per-expert fit bounds, gates, exact worst-case expert/rival and criterion
   contributions, original reasons, and hypothetical endpoints. Export reproducible
   method, saved inputs, user reports, evidence, and results. **PASS:** browser
   inspection, keyboard disclosure, JSON assertions, witness sum assertions, and
   exact baseline retention. Historical reasons render as plain text.
4. Work offline from Ollama with real saved comparisons, recover from API errors,
   reject invalid/incomplete sources, preserve existing data, and reload consistently.
   **PASS:** HTTP 503 retry, offline inspection, invalid/failed/interrupted sources,
   read-only storage equality, fixture reload, and actual local-model reload.
5. Complete live-browser QA, responsive/theme inspection, console/network checks,
   critical regressions, automated tests, lint, and build. **PASS:** results below.

### Implementation summary

- Added a pure deterministic backend calculation. Linear weighted fit allows exact
  worst-case regret to be computed over expert/option pairs: unknown rival cells
  take their high endpoint and candidate cells their low endpoint. Self-comparison
  contributes zero. The bound also covers convex mixtures because pairwise gaps
  are linear. No scenario sampling or invented probabilities are used by the app.
- Missing experts become entirely unknown assessments. Required minima remain
  conservative full-council gates, independent of weights. Blocked rivals are
  excluded; unresolved rivals remain potential alternatives. Only options meeting
  all saved gates can be recommended. Uniform interval dominance filters the
  compromise frontier before selecting the smallest maximum regret.
- Added a read-only endpoint validating completed Decision Lab sources through the
  existing revision snapshot mechanism. Reports retain method version, original
  user reports, exact baseline judgments/settings/sources, and all tied positive
  worst-case witnesses. No migration, mutable record, inference, or dependency added.
- Added a progressive inline result with loading/error/retry, per-expert table,
  missing/gated/dominated labels, keyboard disclosures, criterion contributions,
  plain-text reasons, hypothetical endpoint labels, method disclosure, and JSON
  export. Existing light/dark styles, phone scroll regions, and focus styles reused.
- Matrix exploration and stakeholder alignment never change this report's saved
  priorities. Existing evidence triage and reassessment are named next steps.

Files added: `backend/robustness.py`,
`frontend/src/components/DecisionRobustness.jsx`,
`tests/test_robustness.py`, `frontend/e2e/robustness.spec.js`.

Files updated: `backend/main.py`, `frontend/src/api.js`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `tests/serve_decision_e2e.py`, `README.md`, `DESIGN.md`,
`DEVELOPMENT_LOG.md`. Unrelated pre-existing working-tree changes remain intact.

### Adversarial browser QA: actual results

Used Chromium through Playwright against Vite, FastAPI, actual SSE orchestration,
and temporary JSON storage. Controlled fixtures replace only inference/inventory;
the implemented robustness calculation and API are real.

- Completed a four-option council, retaining opposing expert perspectives. Hybrid
  pilot had worst sacrifice 1.00 versus 2.00 for Current tool and Custom build.
  Opened the worst-case explanation and inspected Skeptic's rival and original
  criterion reasons. Changed exploratory matrix priorities and selected a different
  expert view; the robustness report retained the saved full council and priorities.
- Exported JSON and checked exact method, original user report, original weights,
  compromise, and worst-case expert. Reloaded and obtained the same calculation.
  Expert answer and peer review tabs continued to work.
- Used keyboard Enter to open an option's witness; inspected method disclosure.
  Checked horizontal document overflow at 320, 390, 768, and 1024 pixels. Inspected
  desktop light, desktop dark, and stable phone screenshots. Comparison-table
  overflow remains in its named, focusable region with a phone scroll hint.
- Injected HTTP 503, saw the actionable error, disabled Ollama in the fixture,
  retried, and inspected the existing saved report successfully. A separate best-fit
  scenario showed a never-worse option. Unknown cells showed full fit intervals and
  hypothetical low endpoints. A missing expert left requirements unresolved;
  below-minimum options stayed excluded and no recommendation was fabricated.
- Successful journey recorded **zero page errors, console errors, and HTTP >=400
  responses**. Expected failure responses were confined to dedicated recovery tests.
- Full regression suite: **43 passed in 59.9 seconds, exit 0**. Covered conversation
  management, settings, cancellation/errors, follow-ups, stress tests, evidence,
  memory, paths, interviews, reality reviews, comparisons, minima, revisions,
  triage, alignment, and exports.
- After final method-disclosure/frontier improvements: **2 feature journeys passed
  in 9.4 seconds, exit 0**. After adding keyboard and original-report export assertions:
  **2 passed in 9.3 seconds, exit 0**. Refreshed screenshots were inspected.

### Actual local-model browser smoke test

Ran an isolated API on port 8031 with temporary storage and Vite on port 5176,
actual local Ollama `ornith:9b`, Analyst and Skeptic, and Moderator. Inference and
inventory were not substituted. Test-only model/context/output settings were
supplied to the isolated process; application defaults were unchanged.

- Entered a free fixed-workflow tool and an $80,000 customizable build with explicit
  affordability/flexibility rubrics, then ran the actual three-stage council.
- Both actual experts returned opposing 5/1 versus 1/5 criterion scores, yielding
  equal 3.00 weighted fits. The report correctly retained both options as never
  worse within those judgments, with zero sacrifice. It did not invent a winner.
- Inspected both original expert snapshots, reloaded, and obtained the same report.
  Saved screenshot and report. **PASS, exit 0; zero page/console/HTTP errors.**
- An initial smoke-run setup used an unavailable cached Chromium path and failed
  before browser interaction. Corrected it to an installed browser; the complete
  repeated journey above passed. The failed setup is not counted as a pass.
- Task-owned API/Vite processes stopped; checked that ports 8031/5176 had no listener.
  Actual model integration is not proof of empirical decision-quality improvement.

Artifacts: `/tmp/council-robustness-desktop.png`,
`/tmp/council-robustness-dark.png`, `/tmp/council-robustness-phone.png`,
`/tmp/council-robustness-live.png`, `/tmp/council-robustness-live-record.json`,
`/tmp/council-robustness-live.log`, `/tmp/council-robustness-python.log`.
These are isolated QA artifacts, not user application data.

### Bugs discovered and fixed; automated results

- Adversarial review found that a uniformly dominated option can tie on maximum
  regret. Added conservative interval-dominance filtering and an explicit regression
  test demonstrating the tied dominated option is excluded. Revalidated in tests
  and browser after the fix.
- Initial exact-float test compared 3.0999999999999996 with 3.1 using equality.
  Corrected the test to use numerical tolerance. The exhaustive integer-completion
  oracle and mixture bounds pass; application tie logic already uses tolerance.
- Visual review found excessive method text ahead of the result table. Moved details
  into a native disclosure, shortened the visible explanation, and refreshed desktop,
  dark, and phone captures. No visual or functional blocker remains.
- Python suite: **83 passed in 5.143 seconds**, including five new robustness tests.
  Final targeted API/calculation revalidation after user-report export addition:
  **5 passed in 0.043 seconds**.
- Frontend unit suite: **18 passed**.
- ESLint: **PASS**. Production build: **PASS**.
- Full Playwright suite and final targeted repetitions: **PASS**, as detailed above.
- `git diff --check`: **PASS**.

### Remaining limitations and final status

- Bounds cover supplied subjective expert judgments, not truth or unmodeled errors.
  Shared model mistakes remain possible even when a choice is never worse in the
  modeled envelope. Weighted fit is not measured utility or a probability.
- Independent unknown ranges are deliberately conservative and may include jointly
  impossible combinations. Correlation constraints and distributional forecasts are
  not inferred. Minimax regret is one explicit decision rule, not a fairness guarantee.
- Original priorities stay fixed. Stakeholder alignment and exploratory weights are
  separate tools; this iteration does not optimize simultaneously over arbitrary
  human preferences or create an authenticated approval workflow.
- Reports are computed from durable saved answers and include a method version;
  they are not separately persisted mutable records. Export JSON to retain a
  standalone snapshot. Ollama can be offline, but the local API must be running.
- Positive worst-case ties retain every witness. A zero bound needs no adverse
  witness, and blocked options have no regret recommendation. Unresolved option
  bounds are diagnostic; only options meeting all saved gates can be selected.

No deployment, push, production infrastructure change, credential exposure,
destructive database operation, or unrelated file deletion occurred.

All acceptance criteria are met. **Final status: COMPLETE.**

## Iteration 9 · 2026-12-09 · Decision Commitments

### Discovery and selection

Reviewed the original commit history, current dirty working tree, iteration 8 and
prior feature records, product/design context, council orchestration, saved answers,
Reality checks, decision revisions, memory, alignment, robustness, exports, and
browser fixtures. Earlier iterations are uncommitted in this workspace; their
changes were preserved. No deployment or remote push was performed.

Candidates considered:

- Automatic external research: valuable, but introduces retrieval quality and new
  service dependencies into a deliberately local workspace.
- More targeted expert debate: overlaps with existing stress tests, anonymous
  review, evidence triage, and robustness analysis.
- Portable decision reports: useful for sharing, but primarily improves delivery
  of reasoning the application already produces.
- **Decision Commitments: selected.** Earlier iterations greatly improve the
  recommendation, but a recommendation can still disappear into conversation
  history. A prospective human choice, explicit reconsideration condition, and
  cross-conversation review queue connect collective reasoning to actual action.
  This complements Reality checks: a commitment records what the person chose and
  owns; experiments continue to test hypotheses against fixed success criteria.

Expected user impact: act on recommendations, remember why a trade-off was accepted,
notice when reality contradicts the plan, and feed observations back into blind
reassessment. Expected business impact: return visits for ongoing decisions and
stronger trust through preserved provenance. These are product hypotheses; no
empirical 10x improvement, retention increase, or decision-quality gain is claimed.

### Acceptance criteria

1. Save a commitment against any completed synthesis with a choice, rationale,
   owner, action, observable reconsideration condition, and calendar review date.
   Preserve the exact council output and original user reports without editing them.
2. Surface due, upcoming, reconsideration, and closed decisions across conversations;
   prioritize attention, filter the queue, and open the correct focused record.
3. Append dated observations with Continue, Reconsider, or Close; preserve original
   decisions and previous reviews, require the next date for open records, prevent
   stale writes and duplicate open commitments, and retain closed history.
4. Keep browser drafts on reload and save failure; recover from stale tabs and
   queue errors. Save/review/export while Ollama is offline. Hand the latest saved
   observations to existing Decision Lab reassessment without changing the original.
5. Validate complete journeys in a live browser, inspect console/network failures,
   themes, mobile sizes, expert/review workflows, exports, and critical regressions;
   pass Python/JavaScript tests, lint, build, and whitespace checks.

### Implementation summary

- Added bounded, validated commitment/review request models and pure queue-state
  classification. Calendar dates reject invalid dates, epoch numbers/strings, and
  datetime strings rather than silently interpreting them as review dates.
- Added creation, append-review, and global queue endpoints using existing atomic
  conversation storage and run locks. Review revisions reject stale tabs. Up to
  one open commitment per answer, 30 records per conversation, and 100 reviews per
  record. Closed commitments allow a new commitment without rewriting history.
- Retained deep copies of the original assistant record (expert answers, reviews,
  synthesis, decision brief, settings, sources, and other metadata) and preceding
  user reports. Branches do not inherit personal commitments. No migration needed.
- Added a progressive inline commitment form, saved record, original snapshot
  disclosure, observation journal, explicit save status, offline review, closure,
  and standalone versioned JSON export. Markdown conversation exports also retain
  the full records. Choice remains explicitly personal, not council approval or
  verified compliance with required minima.
- Added the workspace-wide queue with attention count, filters, date ordering,
  refresh, error recovery, and focused navigation. Renaming/deleting a conversation
  refreshes the queue. Dates explicitly use UTC, and the UI states that no automatic
  reminders are sent.
- Decision Lab records can reassess using only the latest saved observations and
  the original comparison through the existing blind reassessment pipeline. The
  button and help text identify this boundary; older journal entries are retained
  locally rather than silently forwarded or exceeding existing request limits.
- All new drafts are scoped by conversation, answer, or commitment. Explicit reload
  obtains newer records after conflict while preserving typed observations. Forms
  use stable accessible names, existing tokens, native controls, focus styles, and
  responsive wrapping. Dark date controls use the native dark color scheme.

Files added: `backend/commitments.py`,
`frontend/src/components/DecisionCommitments.jsx`, `tests/test_commitments.py`,
`frontend/e2e/commitments.spec.js`.

Files updated: `backend/main.py`, `frontend/src/api.js`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/e2e/workspace.spec.js`, `README.md`, `DESIGN.md`,
`DEVELOPMENT_LOG.md`.

### Adversarial QA and fixes

Live Chromium journeys run against Vite, actual FastAPI routes, SSE orchestration,
and temporary JSON storage. Controlled fixtures substitute inference/inventory only;
commitment persistence, revisions, queue calculations, exports, and reassessment
orchestration are real. No production/user conversation data was used.

- Completed a multi-expert comparison, filled a commitment, reloaded the draft,
  saved, and found its overdue date in the global queue. Started a new conversation
  and reopened the correct decision with keyboard focus on its record.
- Appended reconsideration observations and a future review date. Queue retained
  attention because reconsideration takes precedence over date. Inspected original
  peer reviews and expert identities in the snapshot; exported JSON and checked
  original date, new date, exact options, full council, and review disposition.
- Started reassessment from the latest saved review. Checked that its saved revision
  context contains the exact observations and that the commitment baseline remains
  byte-for-byte equal as parsed JSON. Reload retained the commitment and reviews.
- Successful comparison journey captured zero page errors, console errors, or HTTP
  responses >=400. Expected HTTP failures are isolated to recovery scenarios.
- A non-comparison council accepted a free-text personal decision. Injected save
  HTTP 503: errors were actionable and drafts retained. Retried successfully.
- Simulated another tab appending a review: HTTP 409 rejected the stale write.
  Explicit reload obtained the other observation, cleared the conflict notice,
  retained the current draft, and enabled an intentional second append. Reloaded
  with Ollama offline, saved observations, closed the commitment, inspected the
  Closed queue filter, and reopened a blank new-commitment form with disabled save.
- Returned malformed queue data: recovered inline while the research composer
  remained usable. Refresh restored real data and attention filtering.
- Checked document overflow at 320, 390, 768, and 1024 pixels. Inspected final
  desktop light, desktop dark, and phone screenshots. Text, controls, snapshot
  wrapping, and native date icons remain readable in both themes.
- Python tests exercise malformed/oversized text, invalid/calendar dates, invalid
  source indices, failed/interrupted sources, no-write failures, active-run locks,
  missing records/conversations, duplicate open decisions, stale review revisions,
  queue state/order, closed-write rejection, recommitment, snapshot isolation,
  conversation reload, and fork isolation.

Bugs found and fixed:

1. Wrapped labels incorporated select options or populated textarea content into
   accessible names. Added stable names for every new text/select control and
   repeated the draft-reload journey successfully.
2. Unexpected queue response shape could crash rendering. Added validation before
   accepting a queue response, actionable inline recovery, and a malformed-response
   browser scenario. Updated the older workspace fixture for the new endpoint.
3. Dark native date icon had poor visibility. Applied the native dark color scheme
   to the new date inputs; inspected the stable phone capture afterward.
4. A stale review error survived explicit record reload. Keyed the review editor
   by saved revision so its error clears while the durable draft is restored.
5. Renamed/deleted conversations could remain stale in the queue until refresh.
   These existing actions now invalidate the queue.

Test setup issues were also encountered and are not counted as passes: an initial
exact New conversation locator included an existing shortcut label; corrected it.
A screenshot helper waiting on every document animation timed out; narrowed the
wait to the actual export control. An overlapping full-suite/targeted run collided
in Playwright's artifact directory; discarded those results and reran a single
clean full suite. No application success is inferred from these failed runs.

### Actual-model smoke test limitation

Attempted an additional isolated actual-Ollama browser journey on ports 8033/5177,
with temporary storage, `ornith:9b`, Analyst and Skeptic, and Moderator. Inference
and inventory were not substituted. Inventory/configuration remained reachable,
but the initial council did not complete within the browser's 240-second wait for
its commitment action. The smoke run timed out before a commitment could be made.
This is **BLOCKED**, not a passing real-model test; its underlying inference delay
was not diagnosed or resolved. No actual-model reassessment success is claimed.

Stopped the task-owned API/Vite processes and confirmed no listeners remained on
8033/5177. Existing Ollama/user processes were left untouched. The new commitment
feature makes no inference calls; its full inference handoff is validated through
the real orchestration with controlled test responses, as described above.

Artifacts: `/tmp/council-commitment-desktop.png`,
`/tmp/council-commitment-dark.png`, `/tmp/council-commitment-phone.png`,
`/tmp/council-iteration9-python-final.log`,
`/tmp/council-iteration9-browser-verified.log`,
`/tmp/council-commitment-live.log`. These are local QA artifacts.

### Remaining limitations

- This is an in-app review queue, not a reminder scheduler. Dates use UTC; refreshing
  or reopening the queue updates its date/status snapshot.
- User decisions and observations are not independently verified. A commitment
  does not certify required minima, expert accuracy, or human agreement.
- The journal is append-only through these endpoints, not a tamper-proof or
  authenticated audit service. Deleting its conversation removes its records.
  Exports preserve standalone copies. JSON storage retains the application's
  existing single-process concurrency model and workspace-scale listing behavior.
- Reassessment requires a completed Decision Lab source and online Ollama, and
  sends the latest saved observations only. Ordinary answers support commitments
  and reviews but do not gain a new reassessment inference mode.
- The additional actual-model smoke test is blocked as recorded above. No external
  service or production infrastructure was modified to bypass it.

### Final verified results and status

- Clean, non-overlapping full Playwright run: **46 passed in 1.1 minutes, exit 0**.
  Includes all three new commitment journeys plus existing conversations, local
  settings, expert/peer-review tabs, stress tests, evidence, experiments, memory,
  paths, interviews, minima, revisions, triage, alignment, robustness, exports,
  cancellation, offline use, and error recovery. Final screenshots were inspected.
- Final Python suite: **86 passed in 6.940 seconds, exit 0** (three new test methods
  cover the commitment API's multi-step and invalid-input scenarios).
- Final frontend unit suite: **18 passed, exit 0**.
- Final ESLint: **PASS, exit 0**. Final production build: **PASS, exit 0**.
- `git diff --check`: **PASS**.
- Acceptance criteria 1–4: **PASS**, verified by API tests and live-browser journeys.
  Criterion 5: **PASS** with the controlled-inference browser scope stated above.
  The separate actual-model smoke attempt remains **BLOCKED**, with no model-output
  success claimed and no production changes made to work around it.

**Final status: COMPLETE** for Decision Commitments and its defined acceptance
criteria. Actual-model smoke validation remains an explicitly documented limitation.

## Iteration 10 · 2026-12-09 · Outcome-backed Council Learning

**Final status: COMPLETE**

### Discovery and selection

Reviewed the current working tree, recent commits, all nine iteration outcomes,
product/design context, council orchestration, memory injection, decision
commitments, append-only reviews, comparison reassessment, existing exports, API
validation, and live-browser test fixtures. Earlier iteration work remains
uncommitted in this workspace and was preserved. No deployment or remote push.

Candidates considered:

- Automatic research: could improve evidence freshness, but introduces retrieval
  quality and service dependencies into the local workspace.
- Another expert debate or cross-examination stage: overlaps with anonymous review,
  stress testing, blind reassessment, and existing robustness analysis.
- Portable reports: useful for communication, but chiefly redistributes reasoning
  the application already produces.
- **Outcome-backed Council Learning: selected.** Commitments capture real-world
  observations, while Council Memory stores manually curated advice. There was no
  direct, structured bridge from a personal decision's observed result to future
  collective reasoning. This feature closes that loop with source observations,
  retrospective expectations, interpretation, applicability, and exceptions.
  It complements existing lesson saving rather than replacing it or automatically
  endorsing model recommendations.

Expected user impact: reuse experience with inspectable evidence, avoid rebuilding
context from journals, remember exceptions, and question whether a past outcome
applies to a new decision. Expected business impact: compounding workspace value
and a useful reason to return after acting on advice. These remain product
hypotheses, not measured retention, decision-quality, or 10x improvement claims.

### Acceptance criteria, defined before implementation

1. Create a reusable lesson only from a saved decision review. Preserve the exact
   original council, commitment, and observations through the selected review;
   later observations must not rewrite or leak into that earlier lesson.
2. Require expected outcome, explanation, lesson, applicability, and exceptions.
   Distinguish retrospective expectations, user-reported observations, and causal
   interpretation. Expose the complete source record for inspection.
3. Explicitly select the lesson in another conversation. Independent experts,
   peer review, and synthesis receive the lesson and reported experience, with
   relevance/exception checks, without forwarding the original model answer as
   memory context. Retain immutable per-answer memory snapshots.
4. Save and browse while Ollama is offline. Preserve drafts across reload, review
   selection, errors, and stale tabs. Reject conflicting writes; retry a lost
   successful response without creating duplicates. Show saved state after reload.
5. Validate the complete workflow in live Chromium, inspect console/network
   failures, check themes and phone layouts, run critical regressions, and pass
   Python/JavaScript suites, lint, production build, and whitespace checks.

### Implementation summary

- Added bounded, strict outcome-lesson request validation using the commitment
  request model's plain-text cleaning and extra-field rejection.
- Added GET/POST lesson routes beneath a saved commitment. The API derives the
  source decision and observations from server records; clients cannot substitute
  fabricated source snapshots. Revision guards reject stale writes. Deterministic
  lesson IDs permit identical retries without a second write and reject a
  different lesson for the same review.
- The durable memory record contains a deep copy of the original council,
  prospective commitment, and reviews through the selected review. Later reviews
  are excluded. One atomic memory-file write requires no cross-file transaction,
  migration, or mutation of the source journal.
- Added an inline, progressively disclosed reflection workflow for both open and
  closed commitments. Users select the exact review and compare saved rationale,
  reconsideration condition, and observations before writing the lesson. Drafts
  are isolated by conversation, commitment, and review. Explicit journal/library
  reloads recover conflicts while retaining typed reflection.
- Reused Council Memory for discovery, selection, deletion, and durable answer
  snapshots. Outcome-specific provenance shows expected versus observed results,
  interpretation, exceptions, and exact JSON with contained overflow. Saved state
  is restored on reload; new lessons refresh the library immediately.
- Memory context now carries reported experience for outcome lessons. Original
  expert answers remain inspectable but do not enter that context. Prompts require
  relevance checks, distinguish reports from interpretations, identify retrospective
  expectations, and reject causation/accuracy claims based on one outcome.
- Long experience fields have explicit, bounded excerpts for local context windows.
  Inference receives the list of excerpted fields and instructions not to assume
  omitted qualifications agree. UI and README disclose this boundary; durable
  provenance always retains the complete text. Existing ordinary lessons retain
  their content and behavior. Selected-lesson Markdown exports retain provenance
  through the existing export path.
- Added test-only inference-prompt capture to the isolated QA server so browser
  tests inspect what actually reaches each model call through real orchestration.
  No prompt-capture route was added to the application server.

Files added: `frontend/src/components/OutcomeLearning.jsx`,
`frontend/e2e/outcome-learning.spec.js`.

Files modified: `backend/commitments.py`, `backend/main.py`, `backend/memory.py`,
`frontend/src/components/DecisionCommitments.jsx`,
`frontend/src/components/CouncilMemory.jsx`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`, `tests/test_commitments.py`,
`tests/serve_decision_e2e.py`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.

### Adversarial browser QA: actual results

Live Chromium tests start Vite and FastAPI with isolated temporary JSON storage.
Only model inference and inventory are controlled test fixtures. Application
routes, validation, SSE, expert/review orchestration, persistence, memory selection,
revision checks, and snapshotting execute real code.

- Completed a multi-expert council in the UI, saved a personal commitment, closed
  it with observations, and opened the learning workflow. Empty reflection could
  not save. Filled every reflection field, reloaded, and recovered the exact draft.
- Turned Ollama offline and saved the outcome lesson successfully. Inspected the
  stored original council and peer reviews. Reloaded again: the saved lesson was
  visible without presenting a duplicate blank form.
- Expanded provenance and checked saved exceptions and observations. Inspected
  desktop light, desktop dark, and settled phone screenshots. Checked document
  overflow at 320, 390, 768, and 1024 pixels: none in the tested states.
- Started a new conversation, explicitly selected the outcome lesson, and completed
  another council. Inspected captured model requests: independent experts, reviewers,
  and chairman received reported observations, exceptions, and retrospective
  expectation guidance. The saved answer retained the exact memory snapshot.
- Successful journey recorded zero page errors, console errors, and HTTP responses
  >=400. Expected failures below were tested separately.
- Injected HTTP 503 on lesson saving: actionable error, draft retained, retry usable.
  Executed a real successful save but replaced its response with HTTP 502, then
  retried: success with exactly one saved lesson for that review.
- Returned malformed lesson-list data: inline error, no workspace crash; explicit
  reload recovered when normal responses resumed.
- Simulated another tab appending a review to an open commitment. The stale lesson
  save returned HTTP 409. Reloading saved decisions cleared the conflict while
  preserving the draft. Switching to the newer review showed its observations and
  a separate empty draft; switching back restored the earlier draft. Saving from
  that earlier review retained only its observations, excluding the later report.
- Full regressions cover ordinary councils, expert identities/settings, anonymous
  review, evidence, experiments, memory, paths, interviews, comparisons, minima,
  revisions, triage, alignment, robustness, commitments, exports, cancellation,
  error recovery, offline work, and responsive navigation.

### Hardening and issues found

- Initial implementation did not rediscover a saved outcome lesson on reload.
  Added lazy loading of saved lessons, explicit refresh, saved-state rendering,
  and the reload browser scenario before marking this complete.
- Review-state refresh could otherwise leave a stale error or lose track of a
  reflection draft. The editor now remounts by journal revision while its durable
  draft remains keyed to the chosen review. The two-tab browser scenario passed.
- Long observations could consume too much local inference context. Added bounded,
  explicitly marked experience excerpts and a near-limit regression proving the
  stored full report remains unchanged.
- Initial phone screenshot captured the sidebar during its responsive transition.
  Corrected the test to await the drawer's settled position, captured again, and
  inspected the final readable phone image. This was a capture issue, not evidence
  of a persistent application rendering bug.
- A new boundary-test fixture initially exceeded the existing 12,000-character
  observation limit and consequently had no saved review. Corrected the fixture
  to 11,999 characters and asserted review creation before lesson testing. The
  failed run is not counted as a pass. An initial test-file shell command also used
  the wrong working-directory-relative path and created no file; corrected before
  the first successful browser run.

### Final verification

- Full, non-overlapping Playwright run: **49 passed in 52.9 seconds, exit 0**,
  including all three new outcome-learning journeys.
- Final Python suite: **89 passed in 7.158 seconds, exit 0**. New scenarios cover
  immutable provenance, exact retry, conflicting payloads, stale revisions, input
  bounds, invalid review indices, active-run guards, disk-write failure, closed
  commitments, all-three-stage inference context, deletion isolation, earlier-review
  cutoff, and bounded excerpts with unchanged full records.
- Frontend unit suite: **18 passed, exit 0**.
- ESLint: **PASS**. Production build: **PASS**. Vite reports a non-failing bundle
  size warning (main JavaScript approximately 504 kB uncompressed); no build error.
- `git diff --check`: **PASS**.
- Screenshots inspected: `/tmp/council-outcome-desktop.png`,
  `/tmp/council-outcome-dark.png`, `/tmp/council-outcome-phone.png`.
- Test logs: `/tmp/council-iteration10-browser-final.log`,
  `/tmp/council-iteration10-python-final.log`.

### Remaining limitations

- Reports are user supplied, not independently verified. Expectations are entered
  retrospectively. This is reusable context, not model training, causal inference,
  expert calibration, or proof that decision quality improved.
- Lessons must be explicitly selected. Blind reality checks retain their existing
  isolation and do not automatically inherit memory. Local context windows still
  constrain total input; long experience excerpts can omit consequential details,
  so their omission is explicit and the full source remains available.
- One immutable library lesson per saved review; new learning can use another
  review. Forgetting permits recreation, while already attached snapshots retain
  their historical contents. Library records and snapshots inherit the existing
  local JSON storage, single-process concurrency, and workspace-scale listing model.
- New councils still require Ollama. No actual-model generation-quality success is
  claimed in this iteration: browser inference was controlled, and the previous
  iteration's actual-model timeout remains a known limitation. The new learning
  creation workflow itself makes no inference call.
- No deployment, remote push, production infrastructure change, secret exposure,
  destructive database action, or unrelated deletion occurred.

All five acceptance criteria passed within the explicitly stated browser scope.
**Final status: COMPLETE.**

## Iteration 11 · 2026-12-09 · Prospective Forecasts

### Discovery and selection

Reviewed the existing working tree, recent committed history, iterations 1–10,
product/design context, the three-stage council, provider/model configuration,
conversation persistence, exports, commitments, outcome learning, and browser/API
fixtures. The prior work remains intact. Committed history still reflects the
original council; the ten prior iterations are present as uncommitted workspace
changes and documented in this log, rather than separate new commits.

Candidates considered:

- More expert debate: overlaps with stress-test objections, replies, and revisions.
- Portable decision briefs: useful for communication, but do not establish whether
  advice held up in practice.
- Automatic expert weighting: potentially useful, but peer preferences and
  retrospective lessons provide no defensible numerical accuracy signal.
- **Prospective Forecasts:** selected. Lock a testable event and personal probability
  before revealing independently elicited estimates, then score both against the
  reported outcome. This adds a measurable feedback loop to the existing council
  without pretending that agreement measures truth or automatically changing expert
  authority on a small sample.

Expected user impact: expose overconfidence, preserve dissent as probabilities,
prevent retrospective changes to the criterion, and help users assess whether the
expert pool improves their predictions on their own questions. Expected business
impact: accumulating longitudinal value and a reason to return when outcomes become
observable. These are product hypotheses. No 10x improvement, retention uplift,
causal benefit, predictive superiority, or statistical calibration is claimed.

### Acceptance criteria, defined before implementation

1. Lock a future binary event, observable criterion, personal integer probability,
   deadline, and original council provenance. Reject invalid/expired inputs and
   preserve records across reloads without duplicate lost-response retries.
2. Elicit experts independently using the same frozen reports and evidence, without
   the personal probability, prior council outputs, other estimates, or later
   updates. Preserve effective generation settings and explicit missing estimates.
3. Allow resolution only on/after the UTC deadline as happened, did not happen, or
   unresolvable. Keep resolution fixed. Exclude ambiguous outcomes and compare
   personal/pool Brier errors on exactly the same matched resolved events.
4. Provide durable drafts, actionable failures, stale-tab recovery, offline saving
   and resolution, inspectable context, exports, and readable phone/theme layouts.
5. Validate complete live-browser journeys, critical regressions, API/unit tests,
   lint, and production build. Report real-model failures without counting them as
   successful inference.

### Implementation summary

- Added validated forecast/resolution models, structured independent elicitation,
  integer-scale validation, abstentions, unavailable statuses, unweighted pooling,
  and matched-event Brier summaries in `backend/forecasts.py`.
- Added create, collect, resolve, and workspace-ledger routes. Create uses a durable
  client request ID for exact retry/conflict handling. Sources must be completed
  syntheses. Forecast terms and baseline snapshots cannot be edited through APIs.
  Resolution is idempotent for exact retries and rejects conflicting reports.
- Expert collection uses the current explicit expert selection/settings, the
  existing local-only provider, and the conversation's active-run guard. Inventory
  failures allow retry without a saved round. One saved round retains partial
  failure/abstention rather than silently rerolling estimates. Each expert has a
  90-second request timeout and 120-second total bound including queuing. Context
  above 48,000 characters fails explicitly. Estimates finishing after the deadline
  are discarded, with the lock released in all paths.
- Saved baseline includes the original answer, expert answers/reviews, and preceding
  user reports. Inference receives only event terms, timestamp, preceding user
  reports, and the original answer's evidence sources. It does not consume saved
  model conclusions or unrelated later observations. The retained baseline permits
  inspection independently of this intentionally narrower inference context.
- Added an inline forecast editor and record, independent estimate disclosure,
  native outcome controls, durable forecast/resolution drafts, frozen-record JSON
  export, and inclusion in conversation Markdown exports.
- Added a workspace ledger with unresolved/resolved/all views, deadline states,
  coverage, matched scoring, explicit refresh, source navigation/focus, defensive
  response validation, and sample/model-dependence limitations. Conversation deletion
  invalidates its ledger view. Forks do not copy forecasts.
- Reused existing journal components/styles, themes, focus, responsive wrapping, and
  contained JSON overflow. The ledger aligns with the existing evidence panels.

Files added: `backend/forecasts.py`,
`frontend/src/components/Forecasts.jsx`, `tests/test_forecasts.py`,
`frontend/e2e/forecasts.spec.js`.

Files modified: `backend/main.py`, `frontend/src/App.jsx`,
`frontend/src/App.css`, `frontend/src/api.js`,
`tests/serve_decision_e2e.py`, `README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`.
All pre-existing unrelated modifications were preserved.

### Adversarial browser QA: actual results

Chromium/Playwright runs use real Vite, FastAPI, API validation, SSE orchestration,
JSON persistence, exports, and React UI with isolated temporary storage. Standard
regression inference/inventory are controlled fixtures. The test-only clock advances
to a future deadline, allowing the real server-side deadline rules and browser
resolution workflow to be exercised without waiting for a calendar day. No clock
control endpoint was added to the application.

- Completed a four-expert ordinary council, created a forecast draft, reloaded,
  recovered the exact probability, locked terms, collected independent estimates,
  and inspected contrasting Analyst/Skeptic probabilities and reasons.
- Captured expert requests: no personal probability or original synthesis was sent.
  API tests additionally assert original user reports/evidence are present and
  expert answers/reviews and subsequent source edits cannot leak into the prompt.
- Verified resolution is unavailable before the deadline. Advanced the isolated
  clocks, filled an outcome report, reloaded its draft, and saved the final outcome.
  Personal 73% and pooled 50% on a happened outcome showed errors 0.073 and 0.250.
- Opened the matched ledger, changed filters, started a new conversation, returned
  through its forecast link, and verified focus on the exact saved record.
  Downloaded JSON retained the original baseline, generation round, and resolution.
- Checked horizontal overflow at 320, 390, 768, and 1024 pixels: none in the tested
  states. Inspected desktop light, desktop dark, phone dark, and real-model images.
- Successful deterministic journey captured zero page/console errors and zero HTTP
  responses >=400. Expected failures were exercised in separate scenarios.
- Invalid past deadline produced an actionable inline message and preserved input.
  A real successful create with an injected lost HTTP 502 response retried to
  exactly one saved forecast. Ollama-offline collection returned an inline error;
  retry succeeded. A malformed expert estimate remained unavailable and was excluded
  from the 3/4 pool rather than replaced by an invented probability.
- With Ollama offline, saved a second forecast and resolved the first as unresolvable.
  It remained unscored. Malformed ledger envelopes and malformed ledger entries
  displayed recoverable errors without crashing the workspace.
- Simulated another tab resolving the event first. Conflicting submission returned
  HTTP 409, retained the observation draft, and explicit reload showed the exact
  saved outcome and cleared the stale error.

### Bugs discovered and fixed

- UI updates initially replaced a record by removing/appending it, which could
  reorder forecasts. Replaced records in their original position instead.
- Reloading a conflicting resolution could retain an obsolete local error. Record
  editors now remount when their saved round/resolution changes, while their durable
  draft remains separately keyed to the forecast.
- Native implicit labels were unstable under exact browser label lookup after
  select/textarea updates. Added explicit accessible names to all forecast controls;
  the complete resolution/conflict journeys then passed.
- Initial past-date API rejection surfaced only a generic 422. Added a precise
  client-side UTC deadline error; the server independently retains its validation.
- Live inference initially returned unavailable estimates. Diagnostic requests found
  HTTP 400 sampler grammar failures. Switched the nullable probability to the
  existing Decision Lab schema form and removed the large bounded-string grammar.
  The application still validates the 2,000-character reason limit. The final
  real-model browser run returned a valid saved estimate.
- Reused Decision Lab's complete-JSON/fence parser to accept harmless JSON fences
  and reject duplicate fields. Fractional probabilities on the 0–1 scale are
  rejected, never silently rescaled; the prompt now explicitly illustrates 50% as
  integer 50. Added regressions for both cases.
- Early QA attempts included an incorrect working-directory-relative test path
  (no test file was created), unstable selectors, and a ledger expectation that
  ignored the preceding test's resolved record. Corrected the test setup/assertions.
  Failed attempts are not counted as passes. One later full rerun terminated with
  exit 143 before completion and was not treated as a passing suite.

### Actual local-model browser smoke test

Started an isolated API with temporary storage and a clearly seeded QA source
answer; that source answer was not generated by a model in this smoke test. Through
Chromium, saved a personal 65% prediction for at least four of five pilot users
finishing unaided and requested the Analyst using installed `gemma4:12b` through
real inventory validation and the real provider. After the grammar fix, it returned
**75%** with a saved rationale referencing the supplied previous 3/5 completion rate,
unchanged training, uncertainty, and a possible technical blocker. Inspected the UI
and persisted round. **PASS, exit 0; zero page JavaScript errors.**

The initial Ornith/Gemma attempts yielding unavailable estimates were failures,
not inference successes. The successful Gemma response demonstrates functioning
elicitation and persistence, not defensible probability estimation: its reasoning
and 75% estimate still require scrutiny. No actual future outcome was observed or
invented; scoring journeys use controlled test observations and clocks.

Artifacts: `/tmp/council-forecast-desktop.png`,
`/tmp/council-forecast-dark.png`, `/tmp/council-forecast-phone.png`,
`/tmp/council-forecast-live.png`, `/tmp/council-forecast-live.log`,
`/tmp/council-iteration11-browser.log`,
`/tmp/council-iteration11-browser-final.log`,
`/tmp/council-iteration11-python-final.log`.

### Remaining limitations

- User reports define resolution; neither observations nor prospectiveness can be
  independently verified. Users can know an outcome early or repeat an event under
  a new record. Local files remain user editable. This is a personal learning tool,
  not a tamper-proof forecasting competition.
- Resolution is final; the UI explains this before saving. Missing evidence should
  use unresolvable. There is no automatic event retrieval, adjudication, correction
  journal, reminder, model training, or outcome-based automatic expert weighting.
- The pool can mix different responding subsets, prompts, and model configurations
  across events. Coverage and exact per-event settings are available; a small,
  self-selected set of outcomes does not establish expert skill. Correlated local
  models may share errors. Missing experts are excluded explicitly.
- Forecast elicitation deliberately omits old model answers, memory lessons,
  interview records, and decision matrices except information contained in the
  preceding user reports/evidence sources. Include material predictive facts in
  those reports/sources before locking. Custom prompts or user-provided text can
  still contain anchoring information.
- Slow models or long queues can exceed the bounded forecast timeouts; failed
  estimates remain visible, and a saved round cannot be rerolled. Collection is a
  blocking HTTP operation with inline progress, not an SSE/cancellable run.
- Fifty forecasts per conversation and a 48,000-character inference-context bound
  limit local resource growth. Large workspaces retain existing JSON listing and
  single-process concurrency constraints. Deleting a conversation removes its
  forecasts from the aggregate; unresolved events are excluded from scores and
  therefore selective resolution can bias apparent performance.
- Production build retains the pre-existing non-failing large-chunk warning; main
  JavaScript is approximately 517 kB uncompressed after this feature.
- No deployment, remote push, production infrastructure change, credential exposure,
  destructive database operation, or unrelated file deletion occurred.

### Final verification and status

- Final complete Playwright suite: **52 passed in 1.3 minutes, exit 0**, covering
  all three new forecasting journeys and all 49 earlier regression scenarios.
- After disabling screenshot animations to avoid capturing the theme transition,
  repeated the complete forecasting scenarios: **3 passed in 9.2 seconds, exit 0**.
  Inspected the final settled dark desktop screenshot; controls match the theme.
  This was a capture-timing correction, not a persistent rendering defect.
- Final Python suite: **96 passed in 6.586 seconds, exit 0**, including seven
  forecast tests covering lifecycle/provenance, prompt isolation, validation,
  boundaries, stale/idempotent writes, forks, matched denominators, abstentions,
  unavailable models, timeout behavior, late estimates, bounded context, disk
  failure, active-run guards, fenced JSON, duplicate fields, and wrong scales.
- Frontend unit suite: **18 passed, exit 0**.
- ESLint: **PASS, exit 0**. Production build: **PASS, exit 0**, with the documented
  non-failing bundle-size warning. `git diff --check`: **PASS**.
- Actual `gemma4:12b` forecast creation/collection through Chromium: **PASS,
  exit 0**, with an isolated seeded source answer and zero page JavaScript errors.
  Original source-council generation was covered separately by controlled full
  browser journeys; no real future event resolution is claimed.

All five acceptance criteria are met within the explicit browser/inference scope
above. No unresolved functional blocker remains. **Final status: COMPLETE.**

## Iteration 12 · 2026-12-09 · Council Backtest Lab

### Discovery and selection

Reviewed the existing dirty working tree and recent committed history, previous
iteration outcomes in this log, product/design context, three-stage orchestration,
local provider configuration, forecasts and scoring, persistence, API boundaries,
workspace integration, and live-browser fixtures. The preceding eleven iterations
are uncommitted workspace work and were preserved.

Candidates considered:

- Another adversarial debate stage: overlaps with existing stress tests, anonymous
  review, independent reassessment, and robustness analysis.
- Automatic research: adds external retrieval dependencies and evidence-quality
  problems; existing evidence briefs already provide an inspectable source path.
- Automatic accuracy-weighted voting: promising, but automatically assigning
  authority from small, self-selected samples would make results look stronger
  than they are.
- **Council Backtest Lab: selected.** Prospective forecasts now supply locked
  probabilities and outcomes, but users could not replay alternative council
  compositions or see an expert's marginal contribution. Historical matched
  replay turns this accumulated evidence into a practical council-design tool,
  while retaining user control and exposing exclusions and overfitting risk.

Expected user impact: assess whether additional experts helped on observed events,
identify configurations worth testing prospectively, inspect shared errors, and
compare personal judgments with complete alternative lineups. Expected business
impact: a stronger reason to resolve forecasts and build a longitudinal workspace.
These are hypotheses; no 10x gain, retention improvement, predictive superiority,
causality, or future skill is claimed.

### Acceptance criteria, defined before implementation

1. Compare personal predictions, the full identifiable expert pool, and a chosen
   lineup on exactly the same resolved events, with auditable probabilities,
   outcomes, exclusions, and no substitution for missing estimates.
2. Separate historical model/prompt/sampling configurations without splitting
   random seeds; never reconstruct historical settings from current defaults.
3. Show matched with/without-expert contributions. Report each row's own cohort,
   exclude singleton pools, and avoid ranking unlike cohorts or automatic weights.
4. Preserve source records, work without Ollama, support empty/invalid/error states,
   retain selections after failed requests, and export a standalone versioned report.
5. Pass real-browser complete journeys, failure recovery, source navigation,
   responsive/theme inspection, critical workflow regressions, automated tests,
   lint, and build. Disclose the controlled-inference scope.

### Implementation summary

- Added pure read-only historical replay in `backend/backtest.py` and
  `POST /api/forecasts/backtest`, using existing forecast ledger storage. No schema
  migration, mutable report record, model calls, new dependencies, or infrastructure.
- Uses SHA-256 identities of saved role/settings, excluding random seed and display
  metadata. Unknown model identities cannot enter a replay. Duplicate votes from
  the same configuration exclude the event instead of inflating influence.
- Selected lineups require complete coverage. Personal, full-pool, and selected
  mean Brier errors all use that exact cohort. Unresolved, ambiguous, unidentified,
  duplicate, and incomplete-lineup exclusions remain inspectable.
- Computes independent leave-one-out cohorts for expert contributions. Positive
  improvement means adding an expert reduced error; the export includes every
  paired forecast ID and with/without errors. Singleton cases stay unscored.
- Added a progressive inline lab inside Forecast ledger. Shows matched scores
  before configuration controls, inspectable saved settings, source navigation,
  contribution analysis, export, and explicit reload/reset. Lineup edits hide old
  comparison results until replay. Failed requests preserve the lineup and last
  successful snapshot; source revisions remount the lab to avoid stale-run races.
- Reuses existing theme tokens, labeled native controls, disclosure hierarchy,
  contained table overflow, and source-forecast keyboard focus behavior.

Files added: `backend/backtest.py`,
`frontend/src/components/CouncilBacktest.jsx`, `tests/test_backtest.py`,
`tests/serve_backtest_e2e.py`, `frontend/e2e/backtest.spec.js`.

Files modified: `backend/main.py`, `frontend/src/api.js`,
`frontend/src/components/Forecasts.jsx`, `frontend/src/App.css`, `README.md`,
`DESIGN.md`, `DEVELOPMENT_LOG.md`. Other previous-iteration edits were preserved.

### Adversarial QA, discovered issues, and fixes

Browser testing uses Chromium/Playwright, actual Vite/React and FastAPI routes,
real temporary JSON storage, real SSE council orchestration and real replay
calculations. Only inventory and inference are controlled fixtures. A test-only
clock advances forecast deadlines; no production clock-control or seed endpoint
was added. No new live-model inference is needed for the replay feature, and no
actual future-event observation or real-model skill improvement is claimed.

- Complete question → council answer → locked personal prediction → independent
  expert collection → deadline → reported outcome → replay with a smaller lineup:
  **PASS**. Personal/pool/lineup scores match known arithmetic.
- Configuration drift, different seeds, complete-case cohort filtering, positive
  and negative expert contributions, audit disclosures, source focus navigation,
  frozen source-record equality, and exported JSON probabilities/cohorts: **PASS**.
- Empty outcomes and empty selection remain unscored. API rejects unknown,
  duplicate, malformed, and extra inputs. Abstentions and unidentified estimates
  never become 50% votes. Offline replay and no-model-call assertions: **PASS**.
- Injected HTTP 503 retains selection and permits retry. Malformed successful
  responses display an error without crashing. Explicit reload recovers and resets
  the lineup: **PASS**.
- Successful browser journeys capture zero page JavaScript errors, zero console
  errors, and zero HTTP responses >=400. Intentional error cases are tested
  separately. Overflow checks at 320, 390, 768, and 1024 pixels: **PASS**.
- Inspected actual light desktop and dark phone screenshots. Initial visual review
  showed excessive distance to results; moved matched scores above configuration
  controls and shortened explanatory copy. Final browser revalidation below.
- Initial fixture used a non-UUID conversation ID and failed safely with HTTP 500.
  Fixed the isolated fixture to use a UUID and complete historical record shape;
  all three new browser tests then passed. No application workaround was added.
- Final lint caught a missing Node `process` import in the new test harness. Added
  the explicit import; lint passes. Removed an arbitrary lineup-length limit that
  could prevent replay of a large historical configuration library.
- A first all-suite two-worker attempt terminated with exit 143 after six passing
  tests. This is not counted as a passing suite. Repeated with one worker below.

### Remaining limitations

Historical exploration can overfit outcomes. Samples may be small, correlated,
and self-selected, with user-reported resolutions. Different contribution rows
have different cohorts; they are not an expert leaderboard. No causal benefit,
automatic weights, or future performance is inferred. Default selection includes
all saved identifiable configurations, so changed settings can yield no complete
cohort until the user selects a compatible lineup. Runtime/model-weight changes
not present in saved metadata cannot be reconstructed. Reports are recomputed from
current saved conversations; export retains a snapshot before records are removed.
Selections are session exploration, not saved council membership changes.

Vite still reports a non-failing chunk-size advisory (about 526 kB minified).
No deployment, remote push, production infrastructure changes, destructive database
operations, secret exposure, or unrelated deletion occurred.

### Final verification

- `.venv/bin/python -m unittest discover -s tests -q`: **100 passed**,
  5.643 seconds, exit 0. Includes four new replay/API tests covering matched
  arithmetic, positive/negative contributions, identity changes, abstentions,
  unidentified estimates, duplicates, boundary probabilities, validation,
  offline operation, and unchanged disk records. Expected provider error messages
  come from deliberately failing provider tests.
- `npm test`: **18 passed**, exit 0.
- `npx playwright test --workers=1`: **55 passed**, 2.5 minutes, exit 0.
  Covers all existing critical browser workflows as well as the new lab.
- Post-polish/export revalidation:
  `npx playwright test e2e/backtest.spec.js --workers=1`: **3 passed**,
  7.3 seconds, exit 0. Repeated the complete forecast journey, cohort/configuration
  audit, source navigation, read-only comparison, export, phone/theme checks, and
  failure recovery against the final implementation.
- `npm run lint`: **PASS**, exit 0, including the new browser harness.
- `npm run build`: **PASS**, 1.80 seconds, exit 0. Only the disclosed non-failing
  chunk-size advisory remains.
- `git diff --check`: **PASS**, exit 0.
- Reopened the final desktop and dark-phone screenshots after the layout fix.
  Matched results now precede configuration controls; text wraps and controls fit.
  Browser artifacts: `/tmp/council-backtest-desktop.png` and
  `/tmp/council-backtest-phone.png`.

Acceptance criteria 1–5: **PASS** within the explicitly stated controlled-inference
browser scope. No unresolved functional blocker remains.

**Final status: COMPLETE.**

## Iteration 13 · 2026-12-09 · Forecast Decision Lab

### Discovery and selection

Reviewed prior iteration records, the existing dirty working tree, recent commits,
product/design context, council orchestration, Decision Lab/Alignment conventions,
forecast lifecycle and persistence, Backtest Lab, and API/browser fixtures. The
preceding twelve iterations are uncommitted workspace work and were preserved.

Candidates considered:

- Additional debate or adversarial stages: substantial overlap with anonymous
  reviews, robustness analysis, revisions, and existing stress tests.
- Automated expert weighting: historical samples remain small and self-selected;
  automatic authority would outrun the available evidence.
- External autonomous research: useful but adds retrieval dependencies and evidence
  verification problems beyond the current local workspace.
- **Forecast Decision Lab: selected.** Existing predictions quantify uncertainty,
  and replay measures forecasting error, but neither tells users whether differing
  estimates actually change what they should do. Linking each saved forecast to
  explicit consequences converts abstract expert disagreement into inspectable
  action trade-offs and identifies when additional information could matter.

Expected user impact: make choices conditional on explicit stakes, avoid debating
probabilities that imply the same action, identify consequential disagreements,
and bound the potential benefit of reducing uncertainty. Expected business impact:
more useful prospective forecasts and a reason to revisit accumulated council work.
These are product hypotheses; no measured 10x gain or decision superiority is claimed.

### Acceptance criteria, defined before implementation

1. Calculate expected payoffs for two to six user-defined options using the locked
   personal probability, available independent experts, and their unweighted pool.
   Retain ties, explicit zeros, negative consequences, and missing-expert coverage.
2. Identify probability thresholds where the globally optimal choice changes,
   excluding crossings of dominated options. Calculate the expected value of
   perfect information as an upper bound with inspectable method and assumptions.
3. Never invent payoffs, silently treat blanks as zero, modify source forecasts,
   infer consent, or make automatic commitments. Explain the action-independent
   event and additive-utility assumptions; resolved analysis uses original priors.
4. Keep drafts scoped to conversation/forecast and reload-safe in browser storage,
   show failed writes, recover malformed drafts, work without inference, and export
   exact inputs, source provenance, and versioned results in standalone JSON.
5. Pass real Chromium complete journeys, adversarial edge/failure cases,
   responsive/theme inspection, existing critical browser regressions, numerical
   tests, backend regression suite, lint, build, and whitespace checks.

### Implementation summary

- Added pure `frontend/src/forecastDecision.js` calculations and strict payoff
  validation, separate from UI state. Blank/non-finite/oversized payoffs and
  duplicate names are rejected. Negative values and explicit zero are valid.
- Computes each probability source separately. Unavailable estimates are excluded,
  never substituted with 50%. Shows whether any choice is best under every
  available expert without interpreting agreement as correctness.
- Finds the optimal probability frontier by evaluating intervals between pairwise
  payoff-line crossings, merging intervals with identical optimal choices. Reports
  actual switching points, ties, and exact endpoint choices. No Monte Carlo,
  sampled threshold approximation, or extra model inference is required.
- Computes perfect-foresight payoff and its difference from the current best
  expected payoff. UI distinguishes this upper bound from a proposed test's value
  or a research budget; formulas remain inspectable.
- Added progressive inline `ForecastDecision` below each locked forecast. Labeled
  native controls, immediate updates, two-column desktop/stacked phone fieldsets,
  focusable contained tables, and existing light/dark tokens maintain consistency.
- Per-forecast browser drafts survive independent-estimate collection, resolution,
  and reload. Corrupt drafts reset safely; failed writes show actionable guidance.
  Standalone JSON includes exact draft, forecast snapshot, calculation method,
  probabilities, payoff arrays, regrets, thresholds, coverage, and information value.
- No backend schema, new endpoint, model prompt, dependency, infrastructure,
  commitment, or source forecast mutation was needed. This follows existing pure
  client-side exploration patterns in evidence triage and alignment calculations.

Files added: `frontend/src/forecastDecision.js`,
`frontend/src/forecastDecision.test.js`,
`frontend/src/components/ForecastDecision.jsx`,
`frontend/e2e/forecast-decision.spec.js`.

Files modified: `frontend/src/components/Forecasts.jsx`, `frontend/src/App.css`,
`README.md`, `DESIGN.md`, `DEVELOPMENT_LOG.md`. Previous iteration work retained.

### Adversarial QA and fixes

Browser tests use actual Chromium/Playwright, Vite/React, FastAPI routes, temporary
JSON storage, real SSE orchestration, and real payoff calculations. Model inventory
and generated inference responses are controlled fixtures. The new feature makes
no model calls; no new live-model quality or actual future outcome is claimed.

- Full question → council answer → locked forecast → own payoff analysis → blind
  expert estimates → action disagreement → threshold → information bound → reload
  offline → JSON export: PASS in the targeted browser run. Known arithmetic:
  personal 60%, Reserve payoffs +100/−100, Wait 0/0 => Reserve expectation 20,
  perfect-information value 40, action switches at 50%. Expert probabilities of
  80% and 20% favor different actions. Pool ties are retained.
- Blank payoff and duplicate-name errors hide calculations/export; live edits
  reverse the action; two-option minimum and six-option maximum: PASS.
- Corrupt persisted draft recovers safely. Injected browser storage quota failure
  retains in-tab edits, displays an alert, and still exports a complete report:
  PASS. Unavailable expert remains excluded with explicit coverage.
- Resolution retains original 60% calculation rather than substituting the known
  outcome. New forecasts do not inherit another forecast's payoffs: PASS.
- Saved source records remain deeply equal before/after exploration/export. Success
  journey records zero page errors, console errors, and HTTP responses >=400.
- Responsive overflow checks at 320, 390, 768, 1024 pixels: PASS. Inspected actual
  light desktop and dark phone screenshots; controls wrap, fieldsets stack, and
  wide comparisons stay within their scroll region.
- Numerical QA corrected an initially over-broad relative tie tolerance before
  browser testing. It now uses a small multiple of machine epsilon; a one-unit
  difference at a trillion units does not become a tie. Tests also cover negative
  utilities, endpoint ties, identical choices, dominated crossings, an intermediate
  optimal option, no experts, invalid probabilities, and a 101-point cross-check
  of frontier regions against direct maximization.
- A first full browser suite was invalidated by my overlapping targeted Playwright
  run: shared artifact paths caused an ENOENT on context close, and shared fixture
  ports caused interference. Stopped the contaminated suite; neither its partial
  results nor skipped scenarios count as successful verification. Repeated the
  full suite in isolation, with results recorded below.

### Remaining limitations

The event must be binary and unaffected by the chosen action; causal decisions
need action-specific forecasts. Utility is additive and comparable across outcomes;
users must encode risk preferences and costs themselves. Hard constraints, multiple
interacting events, test sensitivity/specificity, and actual experiment value are
not modeled. The perfect-information bound is not permission to spend that amount.
Expert estimates remain subjective and may share errors; unavailable experts cannot
establish robustness. Historical exploration is visibly labeled and is not a
prospective decision commitment. Inputs entered after seeing estimates/outcomes
may be biased. Source forecasts retain their existing prospective locks.

Drafts are browser-local, without server sync, revision history, or cross-device
recovery. Export preserves a standalone snapshot; it is not imported automatically.
Floating-point calculations and rounded display values have finite precision;
exports retain unrounded JavaScript results. No empirical user/business impact
study has been conducted. Existing build size advisory remains non-failing.
No deployment, push, production infrastructure changes, credential exposure,
destructive database operations, or unrelated deletion occurred.

### Final verification

- `npx playwright test --workers=1`: **59 passed in 2.6 minutes, exit 0**.
  This isolated run covers all 55 previous browser scenarios and the four new
  complete feature/failure journeys. No skipped or unresolved regression remains.
- Final display QA found that a six-decimal formatter could show a small valid
  payoff as zero. Switched to eight significant digits and added an actual browser
  assertion for a 0.0000001 payoff. Repeated
  `npx playwright test e2e/forecast-decision.spec.js --workers=1`:
  **4 passed in 10.5 seconds, exit 0**, against the final implementation.
- `.venv/bin/python -m unittest discover -s tests -q`: **100 passed in 5.709
  seconds, exit 0**. Provider failure messages are expected injected test cases.
- Final `npm test`: **23 passed, exit 0**, including five numerical/validation
  tests for the new computation layer.
- Final `npm run lint`: **PASS, exit 0**.
- Final `npm run build`: **PASS, exit 0**, 1.95 seconds. Existing non-failing
  chunk-size advisory remains (main JavaScript approximately 536.52 kB minified).
- `git diff --check`: **PASS, exit 0**.
- Screenshots inspected: `/tmp/council-stakes-desktop.png` and
  `/tmp/council-stakes-phone.png`. Final targeted browser run recaptured both.

Acceptance criteria 1–5: **PASS** within the explicit controlled-inference browser
scope. No unresolved functional blocker remains. **Final status: COMPLETE.**

## Iteration 14 · 2026-12-09 · Experiment Planner

### Discovery and selection

Reviewed all thirteen previous iteration outcomes, recent commits, the existing
uncommitted workspace, product/design context, local inference restrictions,
FastAPI lifecycle and forecast persistence, React workspace/result ownership,
Forecast Decision Lab calculations, and browser/API test fixtures. Earlier work
was preserved. No infrastructure change, deployment, or remote push was performed.

Candidates considered:

- More adversarial debate: overlaps existing reviews, stress tests, and robustness.
- Automatic expert weighting: small self-selected historical samples do not yet
  justify changing authority automatically.
- Autonomous research: adds retrieval dependencies and verification requirements.
- **Experiment Planner, selected:** closes the gap between the preceding
  iteration's perfect-information bound and an actual imperfect test. The council
  can now expose which evidence changes the action and whether collecting it has
  positive expected value under explicit assumptions. This combines collective
  disagreement, consequences, and prospective learning without more inference.

Expected user impact: avoid low-value research, price evidence before collecting
it, and see the different actions each expert prior implies after either result.
Expected business impact: make saved forecasts and explicit payoff modeling more
useful in repeated real decisions. These are hypotheses, not measured retention,
decision-quality, or 10x impact claims.

### Acceptance criteria defined before implementation

1. Compute result likelihoods and Bayesian posteriors for a user-defined binary
   test; show contingent best actions separately for the locked personal prior,
   pool, and each available expert. Preserve ties and unavailable-expert exclusions.
2. Show expected benefit before cost, net benefit after cost, and break-even cost;
   respect the perfect-information upper bound. Handle uninformative, inverted,
   perfect, impossible, and zero/100% cases without invented probabilities.
3. Require explicit definitions, accuracy, and nonnegative cost. Blank inputs never
   mean zero. Explain assumptions, historical analysis, and the limits of unverified
   accuracy. Never update source forecasts or commitments during exploration.
4. Persist forecast-scoped browser drafts, recover damaged drafts, retain edits
   when storage fails, and export the full plan, source record, payoffs, and exact
   computed policy. Work without inference.
5. Pass complete live Chromium journeys, invalid/failure cases, responsive/theme
   inspection, browser regressions, meaningful numerical tests, backend suite,
   lint, build, and whitespace checks. Record actual results below.

### Implementation

Added a pure binary signal value calculation and an inline ExperimentPlanner in
Forecast Decision Lab. Uses Bayes’ rule per prior and maximizes expected payoff
separately after each signal. User-entered total costs are subtracted once.
Impossible branches have no posterior or action and contribute zero. Accuracy
assumptions remain fixed across priors and visibly user supplied. No server schema,
endpoint, model call, new dependency, or mutable source record was necessary.

The progressive interface has native labeled fields, clear conditional rate
explanations, per-expert policy disclosures, contained tables, existing themes,
reload-safe browser drafts, actionable write failure messages, and a versioned
standalone JSON export with source forecast, payoffs, assumptions, and results.

Files added: `frontend/src/experimentValue.js`,
`frontend/src/experimentValue.test.js`,
`frontend/src/components/ExperimentPlanner.jsx`,
`frontend/e2e/experiment-value.spec.js`.
Files modified: `frontend/src/components/ForecastDecision.jsx`, `README.md`,
`DESIGN.md`, `DEVELOPMENT_LOG.md`.

### QA scope and preliminary results

Tests use actual Chromium, Vite/React, FastAPI, SSE, and temporary JSON storage.
Only model inventory and inference responses are controlled fixtures. The new
planner makes no inference calls. No new live-model quality claim is made.

Initial targeted browser run: **3 passed in 8.4 seconds**. Exercised full council
question, locked forecast, payoff entry, test plan, independent expert collection,
conditional actions, Ollama-offline reload, provenance export, source immutability,
invalid cost/rates, uninformative/perfect/impossible signals, live payoff changes,
damaged storage, quota failure, partial expert coverage, four viewport widths,
and light/dark screenshots. Success journey saw zero page errors, console errors,
or HTTP responses >=400. Known arithmetic: 60% prior, +100/−100 reserve payoff,
0/0 waiting payoff, 80% sensitivity, 20% false positive rate, cost 5 => positive
chance 56%, positive posterior 85.714286%, negative posterior 27.272727%, benefit
before cost 20, net 15. Positive favors Reserve, negative favors Wait.

Numerical review found cancellation could display tiny spurious gains near ties
when subtracting large total expected values. Replaced this with chance-weighted
policy payoff differences relative to the current optimal choice, then bounded
by perfect information. Final revalidation results follow below.

### Remaining limitations

Models one binary signal about an action-independent binary event. Accuracy is
hypothetical and supplied by the user; no accuracy estimation or empirical
verification is performed. Test must arrive before choosing and leave available
options and payoffs unchanged. Costs and delay consequences must share the common
additive payoff unit. Repeated or correlated signals, causal interventions,
changing option availability, and sequential tests require a different model.

Plans stay in browser storage, with export for durable standalone snapshots; no
server sync, import, execution, automatic observation recording, or commitment is
introduced. Historical plans use original priors and cannot become prospective
records retroactively. Floating-point precision and rounded display limits apply.
Existing build chunk-size advisory remains non-failing. Product impact is unmeasured.

### Final QA, fixes, and revalidation

- Full isolated `npx playwright test --workers=1`: **62 passed in 2.8 minutes,
  exit 0**, including all 59 earlier scenarios and the initial three new journeys.
  During the later regression portion, the planner received the draft-preservation
  fix described below; its affected journeys were then rerun in isolation.
- Final `npx playwright test e2e/experiment-value.spec.js
  e2e/forecast-decision.spec.js --workers=1`: **8 passed in 19.6 seconds, exit 0**.
  Includes four planner journeys and all four existing Forecast Decision Lab
  journeys against the final implementation. No skipped or failed scenario.
- Added final historical journey: resolved outcome remains visible, analysis keeps
  the original 60% prior and net 15 instead of substituting the observed outcome;
  a second forecast begins with an empty test draft while the original remains
  intact. **PASS**.
- Found and fixed an in-tab recovery issue: temporarily invalid payoff fields
  unmounted the planner. With storage unavailable this could discard plan edits.
  Kept the planner mounted independently of payoff validity. Final browser test
  injects quota errors, clears a payoff, checks that analysis/export are withheld,
  restores the payoff, and verifies the complete plan and net result survive.
  **PASS**.
- Final `npm test`: **28 passed, exit 0**. Five new tests cover Bayesian arithmetic,
  distinct expert priors, immutable inputs, strict validation, perfect/inverted/
  uninformative/impossible signals, endpoint probabilities, ties, policy-difference
  precision, and a 1,331-case prior/accuracy grid with bounds and probability
  conservation. Large shared payoffs retain the correct information benefit.
- `.venv/bin/python -m unittest discover -s tests -q`: **100 passed in 5.823
  seconds, exit 0**. Expected injected provider errors are printed by the suite.
- Final `npm run lint`: **PASS, exit 0**.
- Final `npm run build`: **PASS, exit 0**, 2.08 seconds. Existing non-failing
  chunk-size advisory remains; main JavaScript is approximately 545.91 kB minified.
- `git diff --check`: **PASS, exit 0**.
- Reopened and inspected final light desktop and dark phone screenshots after the
  numerical fix: `/tmp/council-experiment-desktop.png` and
  `/tmp/council-experiment-phone.png`. The previous tiny numerical artifact now
  reads zero. Tables contain overflow; layout and controls remain consistent.
- Success journey again recorded zero page errors, console errors, and failed
  HTTP responses. No new external service or model call is used by the planner.

Acceptance criteria 1–5: **PASS** within the controlled-inference browser scope
stated above. No unresolved functional blocker. **Final status: COMPLETE.**

## Iteration 15 · 2026-12-09 · Evidence-to-Decision

### Discovery and selection

Reviewed all fourteen previous iteration records, product/design context, recent
commits and the dirty working tree, council orchestration and saved conversation
journeys, forecast locking/elicitation/resolution/scoring, Backtest Lab, Forecast
Decision Lab, experiment calculations and UI, persistence, API conventions, and
controlled-inference browser fixtures. Previous iterations are uncommitted work;
all existing work was preserved. The committed history still covers the original
council, so the development log and current files were the source for iteration
outcomes.

Candidates considered:

- More debate or targeted expert challenges: overlaps with anonymous peer review,
  stress tests, interviews, revisions, and branch comparisons.
- Automatic expert weighting: available historical outcomes do not justify
  inferring reliable skill or assigning automatic authority.
- Autonomous external research: adds retrieval and verification dependencies to
  an intentionally local workspace with existing evidence briefs.
- Broader uncertainty analysis for test accuracy: useful, but still leaves the
  experiment planner disconnected from what actually happens.
- **Evidence-to-Decision: selected.** The previous iteration prices a proposed
  test but cannot preserve its prospective assumptions, record its observed signal,
  or carry the evidence into an auditable action comparison. Closing that loop
  gives the council a concrete way to update decisions from observations while
  preserving the original independent judgments and scoring baseline.

Expected user impact: move from discussing uncertainty to collecting consequential
evidence, see whose preferred action changes, and retain a prospective record that
cannot be silently rewritten after the result. Expected business impact: a stronger
reason to return after running a test and cumulative value across real decision
work. These are hypotheses, not measured retention, verified decision superiority,
or a demonstrated quantitative 10x improvement.

### Acceptance criteria, defined before implementation

1. Freeze a valid test, accuracy basis, explicit prospective acknowledgement, cost,
   common-unit payoffs, and currently available personal/pool/expert priors before
   observation. Reject invalid inputs, late/resolved sources, and replacement plans.
2. Save exactly one positive, negative, or inconclusive result with supporting
   observations. Require a locked plan; reject replacements and late entries;
   allow identical retries without duplicate mutations.
3. Compute transparent Bayesian updates independently for frozen priors and show
   original versus updated optimal actions, retaining ties. Impossible signals
   receive no invented posterior/action; inconclusive evidence stays unupdated.
4. Preserve original forecasts, council answers, expert rounds, scoring, and
   backtests. Later estimates and planning edits cannot alter frozen evidence
   records. Support offline operation, reload-safe drafts, save/error/conflict
   recovery, and standalone versioned provenance export.
5. Validate complete Chromium journeys, expert collection, invalid and failure
   scenarios, phone/theme layouts, console/network activity, relevant numerical
   and API tests, full browser regressions, lint, build, and whitespace checks.

### Implementation summary

- Added strict Pydantic request schemas for bounded test assumptions, additive
  payoff options, distinct names, explicit numeric zeros, plain text accuracy
  provenance, and strict boolean prospective acknowledgement. No client-supplied
  posterior, derived result, or frozen prior is trusted.
- Added lock and observation API endpoints with existing conversation run guards,
  atomic storage, 404/409/422 behavior, fixed one-test-per-forecast semantics,
  identical retry handling, server-clock deadline checks, and immutable results.
- The server copies available estimates and their exact round at plan locking.
  Personal and unweighted pooled priors are explicit; missing estimates are
  excluded. No later expert collection or sandbox edit enters the update.
- A pure Python calculation applies one signal independently to each frozen prior,
  calculates expected payoffs and tied best options, and preserves impossible or
  inconclusive signals as unavailable updates. The pool is updated as its own
  prior, not averaged from updated expert posteriors.
- Integrated prospective lock setup into the existing Experiment Planner. Required
  accuracy basis and acknowledgement make unverified accuracy and double-counting
  risks concrete. Missing expert rounds receive a warning before locking.
- Added a saved evidence record directly below the Forecast Decision Lab. It stays
  accessible without reopening the planner. Original/updated chances and actions,
  frozen payoffs, method, exact provenance, and JSON export remain inspectable.
- Browser-local drafts report storage failures; failed/malformed saves and stale
  conflicts retain edits and point to existing explicit forecast reload controls.
  Backend operations do not require Ollama, external services, or extra inference.

Files added: `backend/evidence_update.py`,
`frontend/src/components/EvidenceUpdate.jsx`, `tests/test_evidence_update.py`,
`frontend/e2e/evidence-update.spec.js`.

Files modified: `backend/main.py`, `frontend/src/api.js`,
`frontend/src/components/ExperimentPlanner.jsx`,
`frontend/src/components/ForecastDecision.jsx`,
`frontend/src/components/Forecasts.jsx`, `frontend/src/App.css`, `README.md`,
`DESIGN.md`, `DEVELOPMENT_LOG.md`.

### Adversarial QA and actual results

Browser validation uses real Chromium/Playwright, Vite/React, FastAPI routes,
real temporary JSON storage, actual SSE orchestration, independent expert-round
handling, and real server calculations. Only model inventory and inference are
controlled fixtures. The feature adds no model calls; no new live-model reasoning
quality, real-world accuracy, or actual future event outcome is claimed.

Initial targeted browser run: **5 passed in 14.6 seconds, exit 0**.

- Complete question → independent council responses/reviews/synthesis → locked
  forecast → blind expert probabilities → payoff analysis → experiment plan →
  prospective lock → negative observation → updated action: **PASS**. Known
  arithmetic: personal 60%, sensitivity 80%, false positive rate 20%, negative
  survey result => posterior 27.272727…%, best action Reserve → Wait. The 50% pool
  moves to 20%; the 80% expert reaches a 50% tied action.
- Edited sandbox option names after locking; exact frozen options and expert
  round remained unchanged. Reloaded observation drafts, saved with Ollama offline,
  exported complete JSON, and compared original forecast fields and council
  messages before/after: **PASS**.
- Resolved the original event after its deadline. Original personal Brier error
  stayed 0.160 and original pooled error 0.250; evidence record retained its
  original posterior/action comparison: **PASS**.
- Injected HTTP 503 plan-save failure, malformed successful observation response
  after persistence, and a conflicting stale observation. Drafts remained intact;
  explicit Reload forecasts recovered the permanent record: **PASS**.
- Partial expert coverage: 3/4 estimates freeze and five rows (personal, pool,
  three experts), never an invented missing-expert probability. Impossible
  positive signal at zero sensitivity/false-positive rate receives no posterior;
  inconclusive observation receives no update/action: **PASS**.
- Advanced only the isolated test clock. Server rejects late evidence even when
  the browser still offers the form, retains the report, and shows closed entry
  after browser reload. Final unresolvable forecast leaves the locked plan
  inspectable: **PASS**.
- Successful journey captures zero page errors, console errors, or HTTP responses
  >=400. Dedicated failure cases intentionally generate errors and assert recovery.
- Checked document overflow at 320, 390, 768, and 1024 pixels: **PASS**. Inspected
  actual desktop light and phone dark screenshots. Tables contain their overflow;
  controls and text follow existing workspace layout and theme conventions.

### Bugs found and fixed

- A saved expert entry may contain an explicit null expert identity. The initial
  snapshot code assumed a mapping; it now falls back to the model name and is
  covered by the API lifecycle test.
- A truthy numeric acknowledgement would weaken the prospective assertion.
  Require a strict boolean with explicit true validation; API tests reject 1,
  false, booleans in numeric fields, and numeric strings.
- Visual inspection found raw fractional-second timestamps cumbersome on phones.
  Display UTC dates/times to whole seconds, preserve exact timestamps in the
  record/export, and add explicit table-scroll guidance.
- An initial browser harness command ran from the wrong working directory before
  the new test file was created and reported no tests. Corrected the invocation;
  that attempt is not counted as a passing run.

### Remaining limitations

Only one binary signal per forecast is supported. Repeated/correlated evidence and
uncertain test accuracy require a different model; this implementation does not
chain updates or imply independent evidence. Accuracy and observations are user
reports, not verified facts. The acknowledgement cannot prove when a result became
known, or whether it was already reflected in a prior. No automatic action,
commitment, forecast resolution, source rewriting, or new expert endorsement occurs.
The cost is sunk after observation and does not change relative action payoffs.
Both locking and reporting must occur before the forecast's UTC deadline and
resolution; late evidence remains outside prospective calculations. One bad locked
plan cannot be replaced; a separately defined new forecast is needed. Deleting
its conversation removes this record with it; export is the standalone copy.

No production infrastructure changes, deployment, remote pushes, destructive data
operations, secret exposure, unrelated deletions, or new dependencies occurred.

Final regression results and status follow below.

### Further adversarial findings and revalidation

- Added a sixth full browser journey: lock without an expert round, collect experts
  afterward, and verify the evidence update still contains exactly its one frozen
  personal prior. Keyboard submission and injected browser storage quota failure
  still allow the API to save the complete plan/result: **PASS**.
- Numerical review found that comparing absolute expected values with a relative
  tolerance could label a small real advantage as a tie when payoffs share a large
  common offset. The new evaluator now compares payoff differences with `fsum`
  and term-scale tolerance. A regression verifies that a .001 advantage survives
  a common 1e12 payoff offset in either option order, before and after evidence.
- After that numerical fix, the targeted browser suite repeated successfully:
  **6 passed in 16.6 seconds, exit 0**. This repeat also exercised the timestamp
  formatting and phone scroll guidance; screenshots were regenerated.
- A first full-suite attempt exposed two existing lost-response test handlers
  (`forecasts.spec.js`, `outcome-learning.spec.js`) calling `route.fetch()` against
  the unredirected default API port 8001. No API runs there during isolated QA.
  Corrected both handlers to fetch their explicit temporary API origin. This
  fixes the harness without adding a real-data server or changing application
  behavior. These two browser fixture files are additional modified files.
- Overlapping a targeted browser run with the first full suite also caused a
  Playwright trace-resource ENOENT error: both runners used `test-results/`.
  The affected full run is not counted as passing. Final runs are sequential.
- Strengthened save-response validation to reject structurally malformed nested
  evidence records before they reach workspace state. The recovery journey now
  returns the correct forecast ID with a broken nested plan/baseline after the
  server persists the observation, rather than testing only an empty response.
  This verifies draft retention, conflict handling, and explicit recovery under
  a plausible partial response.
- First full regression attempt: **60 passed, 3 failed, 6 did not run**, exit 1.
  The two isolated-origin harness errors and one overlapping trace-artifact error
  above explain these failures; skipped serial-group tests are not claimed as
  passes. A complete sequential rerun uses the corrected fixtures and final code.

### Final automated verification

- `.venv/bin/python -m unittest discover -s tests -q`: **105 passed**, 5.892
  seconds, exit 0. Five new tests cover prospective lock/result lifecycle,
  idempotency, original-field/scoring isolation, strict input validation,
  immutable snapshots, active-run guards, missing records, late/resolved entry,
  disk failure without mutation, impossible/inconclusive signals, endpoint and
  inverted likelihoods across a probability grid, and payoff-offset invariance.
  Expected provider-error messages come from deliberately failing provider tests.
- `cd frontend && npm test`: **28 passed**, exit 0. Existing decision,
  counterfactual, forecast-payoff, and experiment-planning mathematics pass.
- Final `npm run lint`: **PASS**, exit 0, including corrected browser fixtures.
- Final `npm run build`: **PASS**, 2.11 seconds, exit 0. The existing non-failing
  large-chunk advisory remains; main JavaScript is 557.93 kB minified. No new
  dependency or external asset was added.
- Final complete sequential `npx playwright test --workers=1`: **69 passed in
  3.0 minutes, exit 0**. Includes all six Evidence-to-Decision journeys against
  the final validator/evaluator and all existing workspace, configuration,
  conversation, generation/cancellation/error, expert/review, stress-test,
  evidence, reality-check, memory, branch, interview, decision/revision/alignment/
  robustness, commitment/learning, forecasting/backtest, payoff, and experiment
  planning regressions. The corrected lost-response tests and all previously
  skipped serial-group scenarios passed.
- Inspected final regenerated light desktop and dark phone screenshots after
  the final browser changes. UTC timestamps wrap readably, tables contain
  overflow, and action changes remain prominent. Artifacts:
  `/tmp/council-evidence-update-desktop.png`,
  `/tmp/council-evidence-update-phone.png`,
  `/tmp/council-iteration15-browser.log`,
  `/tmp/council-iteration15-browser-first.log`,
  `/tmp/council-iteration15-evidence-final.log`,
  `/tmp/council-iteration15-python.log`.
- Final `git diff --check`: **PASS**, exit 0.

Acceptance criteria 1–5: **PASS** within the documented controlled-inference and
single-signal scope. No unresolved functional blocker remains. The expected
product/business benefits require real-user evaluation over time.

**Final status: COMPLETE.**
