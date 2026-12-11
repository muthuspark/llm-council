#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

FRONTEND_PORT="${FRONTEND_PORT:-5174}"
if [[ ! "$FRONTEND_PORT" =~ ^[0-9]+$ ]] || (( 10#$FRONTEND_PORT < 1 || 10#$FRONTEND_PORT > 65535 || 10#$FRONTEND_PORT == 8001 )); then
  echo "FRONTEND_PORT must be between 1 and 65535 and different from backend port 8001." >&2
  exit 1
fi
for command in lsof setsid; do
  if ! command -v "$command" >/dev/null; then
    echo "Required command not found: $command" >&2
    exit 1
  fi
done

uv sync
uv run python -c 'from backend.config import validate_configuration; validate_configuration()'
if [[ ! -d frontend/node_modules ]]; then
  (cd frontend && npm ci)
fi

BACKEND_PID=""
FRONTEND_PID=""
cleanup() {
  [[ -z "$BACKEND_PID" ]] || kill -- "-$BACKEND_PID" 2>/dev/null || true
  [[ -z "$FRONTEND_PID" ]] || kill -- "-$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

free_port() {
  local port="$1" pids attempt
  pids=$(lsof -t -iTCP:"$port" -sTCP:LISTEN || true)
  if [[ -n "$pids" ]]; then
    echo "Stopping existing listener(s) on port $port: $pids"
    kill $pids
    for ((attempt = 0; attempt < 50; attempt++)); do
      pids=$(lsof -t -iTCP:"$port" -sTCP:LISTEN || true)
      [[ -n "$pids" ]] || return 0
      sleep 0.1
    done
    echo "Force-stopping listener(s) on port $port: $pids"
    kill -KILL $pids
  fi
}

free_port 8001
free_port "$FRONTEND_PORT"

setsid uv run python -m backend.main &
BACKEND_PID=$!
(cd frontend && exec setsid npm run dev -- --host 127.0.0.1 --port "$FRONTEND_PORT" --strictPort) &
FRONTEND_PID=$!
echo "LLM Council: http://localhost:$FRONTEND_PORT (backend: http://localhost:8001)"
wait -n "$BACKEND_PID" "$FRONTEND_PID"
