# Council visual system

Council is a personal research workspace. Its interface keeps answers readable while making expert personalities, local model selection, progress, and evidence easy to inspect.

## Scene and theme

A person weighs a difficult question at a desk in daylight, reading several long answers. The default uses a warm light canvas with a dark navigation rail; an optional dark theme supports evening sessions. Theme and council choices persist in browser storage.

## Layout

A conversation rail anchors the left edge. The main column contains the question, deliberation stages, outputs, and persistent composer. The right panel controls council membership and the chairman. Below 1080px, the right panel becomes an overlay; below 760px, navigation becomes a drawer. The composer stays visible while long answers scroll independently.

## Typography and color

Local/system sans-serif fonts carry controls and prose; headings use the Manrope family when locally available. There are no remote font requests. Prose is capped at 75 characters per line. Tokens use OKLCH, with green for selection and progress, tinted neutrals for surfaces, and distinct expert badges. Muted text keeps readable contrast in both themes.

## Components and states

One consistent set of controls covers selected, disabled, hover, focus, working, success, warning, and failure states. Stage progress names the work being performed. The final answer, model responses, and peer reviews have separate tabs; comparison uses a two-column grid on desktop and stacks on phones. Rankings show average position and review count, alongside the explicit limitation that model opinions are not accuracy measurements.

## Accessibility and motion

Named controls, labeled fields, keyboard shortcuts, visible focus rings, a skip link, modal focus containment, reduced-motion support, and larger touch targets support daily use. Motion communicates working state and interaction feedback. It does not delay access to content.

## Verification

Python tests cover providers, contextual orchestration, model selection, cancellation, persistence, and concurrent-run protection. Browser tests cover the complete research workflow, error recovery, phone navigation, themes, and horizontal overflow at 320, 390, 768, and 1024 pixels.

The Design Taste marketing-page gate was also run. It reported failures because it expects full-screen marketing sections, hero imagery, and marketing calls to action in a working application shell. Its useful contrast, focus, and mobile-navigation findings were corrected. That gate is not considered a passing acceptance check for this application. The app-specific browser, build, lint, and API checks are the acceptance checks.

## Local expert configuration

The council panel separates expert identity from the underlying Ollama model. Each expert exposes its perspective, downloaded model, temperature, and top-p, with an expandable system-prompt editor. Saved answers expose the effective generation settings and sampling seed. Offline status explains how to start Ollama; cloud models never appear as selectable options.

## Decision Lab

An inline setup above the conversation captures alternatives and criteria. The
question composer switches between ordinary questions and comparisons; accepted
comparisons return to ordinary follow-ups. Setup drafts persist locally. The result
places the interactive matrix before the existing synthesis and expert review tabs.
Priority sliders, per-expert views, cell reasons, explicit unknown ranges, and
single-priority reversal controls reveal the decision's assumptions. A visible note
distinguishes exploratory matrix changes from the unchanged original synthesis.
The comparison table scrolls within its own keyboard-focusable region on phones.

## Council Memory

A collapsed inline panel beside the evidence brief lets the user explicitly choose
past lessons for the current conversation. The global library supports text search,
provenance inspection, selection, and a confirmed library removal. It shares evidence
panel styling while retaining a distinct component identity. On phones, selection
controls stack beneath each lesson. A completed answer offers an inline lesson form
with reload-safe drafts, actionable errors, and a save status. Lesson applicability
is required; original model output is never automatically promoted into memory.
Each generated answer exposes its immutable lesson snapshots. Historical provenance
uses plain text so old source labels cannot accidentally resolve against new sources.

## Alternative paths

A completed answer exposes a secondary action to fork the investigation through
that answer. The inline form names the path and explains the cutoff. A persistent
origin notice on branches links back and invites a different assumption. The
collapsed Alternative paths panel sits alongside evidence and memory; explicit
checkboxes select two to four ready conclusions, with reasons for disabled paths.
Reconvening uses the existing generation progress, expert tabs, and synthesis.
Saved comparison snapshots use nested disclosures and plain text so historical
source labels cannot resolve against a different path's evidence. Controls stack
on phones; surfaces and colors use the existing theme tokens.

## Council Interview

The composer offers a secondary Interview first action for questions and Decision
Lab briefs. A single inline interview section sits in the scrollable workspace,
with the original question, named expert fieldsets, a short explanation of what
might change, visible answer labels, and explicit unknown checkboxes. Input drafts
persist by interview ID. The primary action saves answers and begins the existing
three-stage workflow. Errors remain inline or in the existing run error banner.
Failed deliberations reopen the saved interview for retry. Saved results disclose
immutable interview records using plain text, so historical citations cannot
resolve against different evidence. Colors, focus, typography, responsive stacking,
and themes use the existing product tokens. Expert identities remain visible in
the record, while inference receives only clearly attributed user reports.

## Required minima

Decision setup places an optional native minimum select under each criterion,
using the existing 0–5 fit scale and asking users to define it concretely. The
result preserves these minima during priority exploration. Each option shows its
assessed gate status; required cells show below-minimum or unresolved counts and
open the existing expert-reason disclosure. Text distinguishes model judgments
from verified compliance. Unknown or missing experts cannot clear a requirement;
one dissenting below-minimum rating blocks it. Status uses text in both themes,
not color alone. The comparison remains inside its existing phone scroll region.

## Decision revisions

A completed comparison has an inline reassessment action, with a reload-safe report
draft and the existing primary/secondary button styles. The revision result comes
before its matrix and synthesis. It shows previous and reassessed outcomes, a
scrollable before/after fit table with textual requirement statuses, and optional
per-expert reasons arranged side by side on desktop and stacked on phones.
Disclosures retain chronological reports and the exact previous record. Historical
reasons render as plain text to preserve citation scope. Incomplete assessments
carry explicit status; changed generation settings receive a visible notice.
All surfaces use the existing light/dark tokens and keyboard focus. Table overflow
is contained in a named, focusable scroll region; no new navigation or modal is added.

## Evidence Triage

A completed comparison exposes an inline evidence-triage disclosure among its
next actions. Consequential cells use a single vertical selection list with plain
text impact labels; other cells sit behind a disclosure. The focused cell shows
saved reasons as plain text and six explicit single-cell counterfactual outcomes.
A labeled select supports hypothetical scores, unknowns, and restoring original
judgments. Combined exploration has its own outcome, assumption list, and a
named, keyboard-focusable before/after fit table. Saved priorities and the full
responding council remain fixed independently of matrix exploration.

The evidence planner appears only for a selected numerical score, asks for an
observable test and pass condition, and saves into existing Reality checks. The
record explicitly excludes other sandbox assumptions. Drafts are isolated by
conversation, answer, cell, and target score. Errors preserve drafts; successful
saves expose the next step. All controls use existing theme tokens and button
styles. Outcome buttons stack on phones, tables contain overflow, and scenario
exports are explicitly hypothetical. No new navigation, modal, external service,
or automatic conversion of model judgments into observations is introduced.

## Decision Alignment

A completed comparison offers an inline stakeholder alignment disclosure. Two to
six named perspectives use native priority sliders, sharing the saved performance
judgments and fixed required minima. Fieldsets wrap on desktop and stack on phones.
The named, focusable trade-off table scrolls horizontally; phones show an explicit
scroll hint. Each stakeholder column presents fit and sacrifice from personal best.
Shared best choices, minimax compromises, dominated options, blocked requirements,
and unresolved calculations use explanatory text. No artificial consent is inferred.

Drafts are scoped to the conversation and answer. Explicit save stores the latest
profiles with a revision, preserves original ratings, and works offline from Ollama.
Conflicting saves retain the draft and ask the user to reload/review newer saved
priorities. Restore is explicit. JSON exports distinguish unsaved exploration from
the saved revision and retain the exact inputs and calculation. No navigation,
modal, background inference, or independent stakeholder account is introduced.

## Decision Robustness

Completed comparisons offer an inline Test decision robustness disclosure. Loading,
errors, and retry use existing control styles. The first result distinguishes a
choice that is never worse within modeled judgments from a minimax compromise or
unresolved requirement gates. The comparison retains separate expert columns,
unknown fit ranges, missing-expert labels, worst sacrifice, dominance, and textual
requirement statuses. Its named, focusable scroll region contains phone overflow.

Native option disclosures expose worst-case witnesses, signed criterion
contributions, original reasons as plain text, and clearly marked hypothetical
unknown endpoints. Method details sit behind a separate disclosure to keep the
result readable. Light/dark tokens, focus states, phone stacking, and the original
workspace navigation are preserved. Export produces a standalone JSON report with
versioned method and exact saved inputs. No new form, modal, inference, mutable
record, or consent claim is introduced.

## Decision Commitments

Completed answers offer a progressive inline commitment form before analytical next
actions. Users state their own choice, reason, owner, concrete next action, observable
reconsideration condition, and review date. Decision Lab uses saved option names;
ordinary answers allow a plain-text choice. No model choice is silently adopted.
The record distinguishes personal commitment from council approval. Original inputs
and the exact council snapshot remain fixed, with append-only dated user reviews.

A collapsed workspace-wide review queue sits above the evidence brief. Its attention
count and filtered chronological rows surface due, upcoming, reconsideration, and
closed decisions across conversations. Opening a decision scrolls and moves keyboard
focus to its record. UTC calendar dates and the absence of background notifications
are explicit. Malformed responses and refresh failures remain recoverable inline.

Forms share existing theme tokens and native labeled controls. Drafts are scoped by
conversation, answer, and commitment. Failed saves and conflicts preserve drafts;
reloading server records is explicit. Reviews permit continuation, reconsideration,
or closure. Closed decisions keep their history and permit a new commitment. JSON
exports retain provenance, while comparison reassessment explicitly sends only the
latest saved observations. Phone layouts stack; long reports wrap; snapshot JSON
has contained vertical overflow. Native date controls use the dark color scheme
in the evening theme. No new modal, inference dependency, or deployment is added.

## Outcome-backed Council Learning

Reviewed commitments expose one inline learning disclosure, available after open
or closed reviews. A native review selector fixes the source observations. The
original choice, rationale, reconsideration condition, and saved observations
precede six labeled reflection fields. Applicability and exceptions are required.
Drafts are scoped to conversation, commitment, and review; conflicts retain them.
Explicit journal and lesson reload actions resolve stale tabs without silently
changing the chosen review. Existing themes, controls, spacing, and phone wrapping
apply; no navigation or inference stage is added.

Saved outcome lessons reuse Council Memory's selection and provenance disclosures.
They separate retrospectively entered expectations, user reports, interpretations,
and exceptions. Exact original council/decision/review JSON is available behind a
disclosure with contained overflow. Long experience excerpts are identified both
in the UI and inference context; full records remain inspectable. Saving never
automatically selects a lesson for a council. Source decisions remain unchanged.

## Prospective forecasts

A collapsed workspace Forecast ledger lists unresolved and resolved predictions,
with personal and pooled Brier errors on the same matched events. It shares queue
controls but aligns its edges with the evidence panels. The feature adds an inline
Lock a prediction action below each completed answer. Native labeled fields capture
one event, resolution criterion, future UTC date, and integer percentage. Terms lock
before independent expert estimates are revealed. Drafts survive reloads.

Forecast records use the existing journal rhythm, with probability and pool on one
line, explicit coverage, inspectable expert reasoning, and frozen JSON provenance.
After the deadline a native outcome selector and observations field resolve the
record permanently. Ambiguous outcomes remain visibly unscored. Availability and
failure messages stay inline, conflicts retain drafts, and explicit reload restores
the saved record. Phone layouts wrap within existing surfaces; light/dark themes,
keyboard focus, and JSON overflow containment reuse existing product styles.

## Council Backtest Lab

A progressive disclosure inside the Forecast ledger opens a read-only historical
replay. Native checkboxes select saved configurations, with short identity hashes
and inspectable exact settings. The full pool, personal prediction, and selected
lineup share one explicit cohort. Pending lineup edits hide stale comparison
results until replay. Missing outcomes and incomplete lineups have named exclusions.

Contribution analysis stays behind a separate disclosure and explains independent
matched cohorts instead of ranking experts. Source buttons reuse forecast focus
navigation. Versioned JSON exports preserve inputs and cohort IDs. Loading,
retained-lineup failures, malformed-response recovery, and explicit reload/reset
share existing controls. Tables contain phone overflow in named focusable regions;
light/dark tokens, text wrapping, and native checkbox labels remain consistent.
No new modal, model calls, automatic weights, or navigation surface is introduced.

## Forecast Decision Lab

Each locked forecast offers an inline payoff comparison behind a named disclosure.
Two to six native fieldsets capture option names and explicit outcome payoffs;
blanks never mean zero. A common unit explains net consequences and the shared time
horizon. Fieldsets sit in two columns on desktop and stack on phones. Existing
labels, theme tokens, focus styles, and contained table scrolling apply.

Results update immediately from locally retained drafts. Personal, pooled, and
individual expert probabilities remain separate; ties, missing estimates, and
historical exploration receive text labels. Actual optimal switching thresholds
precede an optional explanation of perfect information value. The information value
is explicitly an upper bound. The lab makes its action-independent binary-event
and additive-utility assumptions visible before data entry. Browser-only storage,
failed draft writes, scoped drafts, and versioned standalone export are explicit.
No new navigation, modal, inference, or automatic commitment is added.

## Experiment planner

The Forecast Decision Lab offers one progressive inline action, Is a test worth
running? Native fields capture a test name, observable positive result, sensitivity,
false positive rate, and total cost. Accuracy fields sit side by side on desktop
and stack on phones. Plain-language conditional-rate definitions appear next to
the controls. No inferred test accuracy or additional inference stage is introduced.

The personal net result precedes a contained, named table comparing independent
priors. Contingent policies use per-prior disclosures, with the personal policy
open initially. Impossible results have explicit text and no invented posterior.
Existing theme tokens, table scrolling, focus behavior, and number formatting are
retained. Drafts are browser-local and forecast-scoped; storage errors retain
in-tab edits and offer a standalone provenance export. Resolved forecasts carry a
historical notice. This is planning, with no source mutation or automatic action.

## Evidence-to-Decision

The experiment planner offers a progressive inline Run this test and track the
decision action after valid planning results. A required accuracy-basis field and
an explicit prospective acknowledgement precede locking. Missing expert rounds
receive a visible warning. Existing native controls, theme tokens, and button
styles apply. Drafts stay browser-local with visible write-failure guidance.

The locked test appears directly below its forecast decision lab, independently
of planning drafts. Frozen assumptions and payoffs sit behind a disclosure. Named
result selection and supporting observations precede permanent save. The resulting
personal action change leads a contained, focusable before/after table for every
frozen prior. Impossible and inconclusive signals use explicit text, never invented
probabilities. A phone scroll hint explains the remaining action columns. UTC
seconds replace unwieldy raw timestamp strings; exact precision stays in export.

Conflicts and malformed save responses retain drafts and direct the user to the
existing Reload forecasts action. Locked provenance and observations survive reload,
expert collection, sandbox edits, and final forecast resolution. JSON export works
without inference. No new navigation, modal, automatic commitment, inferred expert
endorsement, or altered original score is introduced.

## Simple question experience

The default workspace serves people without technical knowledge. Arrival shows one
plain invitation, a large question field, and a text-labelled Ask button. The
starting screen uses system sans-serif text, 16–18px input and explanatory copy,
and 44–48px controls. Navigation retains saved conversations without keyboard
shortcut badges or local inference terminology.

The council panel opens only through Settings. Model identities and sampling
parameters appear inside each expert's advanced disclosure. More options below
the composer reveals comparison setup, guided questions, evidence, memory,
forecasts, and review tools. The initial screen does not expose those choices.
Advanced tools remain available during follow-ups; fork provenance stays visible
in the conversation independently of those tools. Connection failures have a plain
message next to the question field. The quiet caution says AI can make mistakes.

## Public-figure-inspired council

The default council uses Elon Musk (first-principles engineering), Marie Curie
(experimental evidence), Mahatma Gandhi (ethics and human dignity), and Charlie
Munger (inversion, incentives, and long-term judgment). Benjamin Franklin combines
the arguments into practical advice. Their full prompts live in
`backend/personalities.py`; frontend selections send those prompts through the
existing local inference path. New stable IDs keep archived generic roles and
saved prompt overrides distinct.

Settings labels these as AI interpretations, without endorsement. Genuine
Wikimedia portraits are bundled locally, with initials if loading fails. The
shared avatar appears in settings, answers, and synthesis. Source, creator, licence,
and crop credits are available in Settings and `public/portraits/CREDITS.txt`.

## Council introduction and considered answers

Arrival includes a compact portrait disclosure beside plain-language council text.
Opening it reveals member invitations and each person's approach, with no model
controls. Selection affects the actual inference lineup. Technical configuration
remains in Settings. Empty selection is explained before submission; keyboard
focus, disabled states, and phone scrolling use the existing system.

Ordinary deliberation now asks reviewers for consequential weaknesses, an honest
counterargument to their own approach, and the observation that would resolve a
meaningful disagreement. The final synthesis receives anonymous response labels
and numbered reviewers rather than public-figure IDs. It must answer the question,
preserve material uncertainty, and give a proportionate next step for advice.
Factual and creative requests keep their own form. No additional inference round
is introduced, and no claim is made that agreement verifies a fact.

Completed responses expose Answer, Perspectives, and How they compared. Active or
interrupted work retains stage progress; completed answers lead with the answer.
Individual answer bylines show the reasoning lens; model settings stay in their
disclosure. Historical generic-role browser fixtures explicitly retain their old
roster so identity migration and archived workflows are tested separately.
