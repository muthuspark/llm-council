# Council development notes

See README.md for setup and DESIGN.md for the interface system.

## Local-only inference

`config.py` defines expert identities, their personality prompts, sampling parameters, and loopback Ollama settings. `providers.py` uses native `/api/chat` with a system personality and fresh sampling seed. It verifies `/api/tags` before every generation; remote-host markers, cloud tags, cloud aliases, and non-GGUF entries are disallowed. Never add a remote inference fallback, credentials, automatic cloud models, or environment proxy support.

`council.py` runs independent perspectives, anonymous peer reviews, and moderator synthesis. Expert IDs, rather than base-model names, identify council members; several experts may share one model without collapsing into one response. Store the effective expert prompt, model, sampling parameters, seed, and token counts with each answer. Titles are deterministic and need no inference.

`main.py` exposes local model discovery and personality configuration, conversation CRUD, synchronous deliberation, and SSE. Validate per-run expert settings and installed models before writing the user question. Include bounded recent conversation history. Protect conversations from overlapping runs, preserve completed work on failure/cancellation, and release active-run locks in finally.

`storage.py` saves JSON atomically. Existing conversations are retained as historical records; do not execute old model IDs from saved content.

## Interface

`App.jsx` owns workspace state and stream handling. `ExpertSettings.jsx` edits each personality, downloaded model assignment, temperature, and top-p. Settings use the `council.local.*` browser-storage namespace. `CouncilResult.jsx` renders synthesis, comparison, raw reviews, and saved generation details. `models.js` maps expert IDs to display names. The old upstream stage components remain unused by the current app.

## Checks

Reality checks save immutable test plans and editable observations in each conversation's
optional `experiments` array. Every evidence review snapshots the full record in message
metadata. `reality_check.py` builds blind first-round assessments and a schema-constrained
moderator update. Validate completed source answers and saved outcomes before inference;
never mutate a previous review's snapshot. Recording evidence must work without Ollama.
Keep completed peer reviews on cancellation via the review callback. Browser reality-check
tests use real API/SSE/storage in an isolated fixture server; only inference is replaced.

- `uv run python -m unittest discover -s tests -v`
- In frontend: `npm test`, `npm run lint`, `npm run build`, `npm run test:e2e`
- Tests mock all inference; manual smoke checks may call only local Ollama models.

Start with `FRONTEND_PORT=5174 ./start.sh`; backend port is 8001. Concurrency defaults to one for local memory safety. Do not weaken cloud-model checks to make an unavailable model work.
