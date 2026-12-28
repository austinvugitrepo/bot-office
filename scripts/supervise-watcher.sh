#!/usr/bin/env bash
# supervise-watcher.sh - lightweight auto-restart supervisor for the Bot Office
# live status watcher (scripts/watch-status.mjs).
#
#   scripts/supervise-watcher.sh start    # launch the supervisor detached (idempotent)
#   scripts/supervise-watcher.sh stop     # stop supervisor and its watcher cleanly
#   scripts/supervise-watcher.sh status   # show supervisor/watcher state
#   scripts/supervise-watcher.sh run      # run the supervisor in the foreground
#
# Singleton: the supervisor holds an flock on /tmp/bot-office-watcher.lock for its
# whole life, so a second supervisor exits immediately and never spawns a watcher.
# PIDs: supervisor -> /tmp/bot-office-watcher-supervisor.pid,
#       watcher    -> /tmp/bot-office-watcher.pid (written by watch-status.mjs).
# Backoff: restart after 2s; if the watcher died within 60s of starting, double the
# delay (max 60s); once a watcher has stayed up >= 60s the delay resets to 2s.
# Logs: timestamped supervisor lines + watcher stdout/stderr -> /tmp/bot-office-watcher.log
# GITHUB_TOKEN is inherited from the launching shell's environment only; it is
# never read, printed, or written by this script.

set -u

ROOT=/workspace/bot-office
WATCHER="$ROOT/scripts/watch-status.mjs"
NODE="$(command -v node || echo /usr/local/lib/nodejs/node)"
LOCK=/tmp/bot-office-watcher.lock
SUP_PID=/tmp/bot-office-watcher-supervisor.pid
PIDFILE=/tmp/bot-office-watcher.pid
LOG=/tmp/bot-office-watcher.log
MIN_DELAY=2
MAX_DELAY=60
HEALTHY_SECS=60

log() { printf '%s [supervisor] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)" "$*" >> "$LOG"; }

# pid_of FILE -> prints pid if the file names a live process, else nothing
pid_of() {
  local p
  p=$(cat "$1" 2>/dev/null | tr -dc '0-9')
  [ -n "$p" ] && kill -0 "$p" 2>/dev/null && printf '%s' "$p"
}

is_watcher() { tr '\0' ' ' < "/proc/$1/cmdline" 2>/dev/null | grep -q 'watch-status.mjs'; }

supervisor_alive() {
  # Lock held by a live supervisor <=> a non-blocking lock attempt fails.
  if flock -n -E 99 "$LOCK" true 2>/dev/null; then return 1; else return 0; fi
}

cmd_start() {
  if supervisor_alive; then
    echo "supervisor already running (pid $(pid_of "$SUP_PID")); nothing to do"
    return 0
  fi
  cd "$ROOT" || exit 1
  setsid nohup "$0" run >> "$LOG" 2>&1 < /dev/null &
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    sleep 0.5
    supervisor_alive && break
  done
  if supervisor_alive; then
    echo "supervisor started (pid $(pid_of "$SUP_PID"))"
  else
    echo "supervisor failed to start; see $LOG" >&2
    return 1
  fi
}

cmd_stop() {
  local s w
  s=$(pid_of "$SUP_PID")
  if [ -n "$s" ]; then
    kill -TERM "$s" 2>/dev/null
    for _ in $(seq 1 40); do kill -0 "$s" 2>/dev/null || break; sleep 0.25; done
    echo "supervisor $s stopped"
  else
    echo "supervisor not running"
  fi
  w=$(pid_of "$PIDFILE")
  if [ -n "$w" ] && is_watcher "$w"; then
    kill -TERM "$w" 2>/dev/null
    for _ in $(seq 1 20); do kill -0 "$w" 2>/dev/null || break; sleep 0.25; done
    echo "watcher $w stopped"
  fi
}

cmd_status() {
  local s w
  s=$(pid_of "$SUP_PID"); w=$(pid_of "$PIDFILE")
  if supervisor_alive; then echo "supervisor: running (pid ${s:-?})"; else echo "supervisor: not running"; fi
  if [ -n "$w" ] && is_watcher "$w"; then echo "watcher: running (pid $w)"; else echo "watcher: not running"; fi
}

# ---------------- supervisor loop ----------------
child=""
sleeper=""
stopping=0

on_signal() {
  stopping=1
  log "received stop signal; stopping"
  [ -n "$sleeper" ] && kill "$sleeper" 2>/dev/null
  [ -n "$child" ] && kill -TERM "$child" 2>/dev/null
}

run() {
  exec 9>>"$LOCK"
  if ! flock -n 9; then
    log "another supervisor holds $LOCK; exiting (pid $$)"
    exit 0
  fi
  echo $$ > "$SUP_PID"
  trap on_signal TERM INT HUP
  log "supervisor started pid $$"

  # Adopt: if an unsupervised watcher is already running, don't start a duplicate;
  # wait for it to exit, then take over supervising.
  local existing delay=$MIN_DELAY start end runtime rc
  existing=$(pid_of "$PIDFILE")
  if [ -n "$existing" ] && is_watcher "$existing"; then
    log "adopting already-running watcher pid $existing"
    child=$existing
    while [ "$stopping" -eq 0 ] && kill -0 "$existing" 2>/dev/null; do
      sleep 2 & sleeper=$!; wait "$sleeper"; sleeper=""
    done
    child=""
    [ "$stopping" -eq 0 ] && log "adopted watcher pid $existing exited; taking over"
  fi

  while [ "$stopping" -eq 0 ]; do
    start=$(date +%s)
    # 9>&- : the watcher must not inherit the lock fd.
    "$NODE" "$WATCHER" >> "$LOG" 2>&1 < /dev/null 9>&- &
    child=$!
    log "started watcher pid $child"
    wait "$child" 2>/dev/null; rc=$?
    # If interrupted by a signal, keep waiting until the child is really gone.
    while kill -0 "$child" 2>/dev/null; do wait "$child" 2>/dev/null; rc=$?; done
    end=$(date +%s)
    runtime=$(( end - start ))
    child=""
    [ "$stopping" -eq 1 ] && break

    if [ "$runtime" -ge "$HEALTHY_SECS" ]; then delay=$MIN_DELAY; fi
    log "watcher exited (status $rc) after ${runtime}s; restarting in ${delay}s"
    sleep "$delay" & sleeper=$!; wait "$sleeper"; sleeper=""
    if [ "$runtime" -lt "$HEALTHY_SECS" ]; then
      delay=$(( delay * 2 )); [ "$delay" -gt "$MAX_DELAY" ] && delay=$MAX_DELAY
    fi
  done

  [ -n "$child" ] && kill -TERM "$child" 2>/dev/null
  if [ "$(cat "$SUP_PID" 2>/dev/null)" = "$$" ]; then rm -f "$SUP_PID"; fi
  log "supervisor pid $$ exited"
  exit 0
}

case "${1:-start}" in
  start) cmd_start ;;
  stop) cmd_stop ;;
  status) cmd_status ;;
  run) run ;;
  *) echo "usage: $0 {start|stop|status|run}"; exit 2 ;;
esac
