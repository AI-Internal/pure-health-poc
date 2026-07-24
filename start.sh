#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VENV_DIR="$ROOT_DIR/.venv"
CODE_DIR="$ROOT_DIR/code"
LOCAL_LIB_DIR="$ROOT_DIR/.local/lib"
PID_FILE="$ROOT_DIR/.server.pid"
LOG_FILE="$ROOT_DIR/server.log"
OS="$(uname -s)"

is_running() {
  [[ -f "$PID_FILE" ]] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null
}

start() {
  if is_running; then
    echo "Server already running (pid $(cat "$PID_FILE"))."
    return 0
  fi

  if ! curl -s -o /dev/null http://127.0.0.1:11434/ 2>/dev/null; then
    echo "Warning: Ollama doesn't seem to be reachable at http://127.0.0.1:11434 — start it with 'ollama serve' if needed."
  fi

  source "$VENV_DIR/bin/activate"

  # Only needed if PortAudio was built into the local, self-contained prefix
  # (setup.sh falls back to this when it can't use a system package manager).
  if [[ -d "$LOCAL_LIB_DIR" ]]; then
    if [[ "$OS" == "Darwin" ]]; then
      export DYLD_LIBRARY_PATH="$LOCAL_LIB_DIR:${DYLD_LIBRARY_PATH:-}"
    else
      export LD_LIBRARY_PATH="$LOCAL_LIB_DIR:${LD_LIBRARY_PATH:-}"
    fi
  fi

  cd "$CODE_DIR"
  nohup python server.py > "$LOG_FILE" 2>&1 &
  echo $! > "$PID_FILE"
  echo "Server started (pid $!). Logs: $LOG_FILE"
  echo "Once it's ready, open http://localhost:8000"
}

stop() {
  if ! is_running; then
    echo "Server is not running."
    rm -f "$PID_FILE"
    return 0
  fi

  local pid
  pid="$(cat "$PID_FILE")"
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 10); do
    kill -0 "$pid" 2>/dev/null || break
    sleep 1
  done
  if kill -0 "$pid" 2>/dev/null; then
    echo "Server didn't stop gracefully, forcing kill..."
    kill -9 "$pid" 2>/dev/null || true
  fi
  rm -f "$PID_FILE"
  echo "Server stopped."
}

status() {
  if is_running; then
    echo "Server is running (pid $(cat "$PID_FILE"))."
  else
    echo "Server is not running."
  fi
}

case "${1:-}" in
  start)
    start
    ;;
  stop)
    stop
    ;;
  restart)
    stop
    start
    ;;
  status)
    status
    ;;
  *)
    echo "Usage: $0 {start|stop|restart|status}"
    exit 1
    ;;
esac
