#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export DB_PATH="${DB_PATH:-$PWD/data/lidhja.sqlite}"
export HOST=0.0.0.0
export PORT="${PORT:-3000}"
export COOKIE_SECURE=1

state_dir="$(dirname "$DB_PATH")/.codespaces"
umask 077
mkdir -p "$state_dir"
exec 9>"$state_dir/start.lock"
flock 9

start_service() {
  local entry="$1" name="$2" pid=""
  local pid_file="$state_dir/$name.pid"
  if [[ -f "$pid_file" ]]; then
    read -r pid < "$pid_file" || true
  fi
  if [[ "$pid" =~ ^[0-9]+$ ]] &&
    [[ -r "/proc/$pid/cmdline" ]] &&
    [[ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" == "$PWD" ]] &&
    grep -zFxq "${entry}" "/proc/$pid/cmdline"; then
    return
  fi
  nohup node "$entry" </dev/null >>"$state_dir/$name.log" 2>&1 9>&- &
  printf '%s\n' "$!" > "$pid_file"
}

start_service server.mjs app
for attempt in {1..30}; do
  if curl --noproxy '*' -fsS --max-time 1 "http://127.0.0.1:$PORT/" 2>/dev/null | grep -Fq '<title>Lidhja'; then
    start_service worker.mjs worker
    echo "Lidhja is ready on port $PORT."
    exit 0
  fi
  sleep 1
done
echo "Lidhja did not start. See $state_dir/app.log." >&2
exit 1
