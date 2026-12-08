#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

uv sync
uv run python -c 'from backend.config import validate_configuration; validate_configuration()'
if [[ ! -d frontend/node_modules ]]; then
  (cd frontend && npm ci)
fi

FRONTEND_PORT="${FRONTEND_PORT:-5173}"
BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
  [[ -z "$BACKEND_PID" ]] || kill "$BACKEND_PID" 2>/dev/null || true
  [[ -z "$FRONTEND_PID" ]] || kill "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

uv run python -m backend.main &
BACKEND_PID=$!
(cd frontend && exec npm run dev -- --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort) &
FRONTEND_PID=$!
echo "LLM Council: http://localhost:$FRONTEND_PORT (backend: http://localhost:8001)"
wait -n "$BACKEND_PID" "$FRONTEND_PID"
