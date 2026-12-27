# shellcheck shell=bash
# Sourced by ci/db-tests.sh: what the local Postgres says while the tests run, shown when they fail
# (#2169: a query cut on the runner only, and nothing kept to tell why).

db_container=supabase_db_french-track-prono

# Logs every query of 2 s or more and every wait of more than 1 s for a lock, from now on. After
# `supabase db reset`, which makes a new container with the default settings.
watch_db_log() {
  db_log_since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  docker exec "$db_container" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 \
    -c "alter system set log_min_duration_statement = '2s'" \
    -c "alter system set log_lock_waits = on" \
    -c "select pg_reload_conf()" > /dev/null ||
    echo "The slow queries of this run will not be logged." >&2
}

# Prints, in one folded group of the CI log: in full, the slow queries, the lock waits and what a
# limit or a deadlock cut; then the other errors, counted (most are refusals the tests ask for).
report_db_log() {
  local log
  log=$(mktemp)
  # A query cut by a limit has no duration line: only its error and its STATEMENT.
  docker logs --since "$db_log_since" "$db_container" > "$log" 2>&1 || true
  echo "::group::Postgres log"
  echo "Queries of 2 s or more, lock waits, queries cut (limit, deadlock):"
  awk '
    # A line without a [pid] and a level continues the entry above.
    match($0, /\[[0-9]+\] ([^ ]+ )?[A-Z]+:  /) {
      head = substr($0, RSTART, RLENGTH)
      pid = head; sub(/\].*/, "", pid)
      level = head; sub(/:  $/, "", level); sub(/.* /, "", level)
      if (level ~ /^(DETAIL|HINT|QUERY|CONTEXT|STATEMENT)$/) shown = kept && pid == last
      else {
        text = substr($0, RSTART + RLENGTH)
        kept = shown = level ~ /^(FATAL|PANIC)$/ ||
          (level == "LOG" && text ~ /^duration: |^process [0-9]+ (still waiting|acquired|detected|avoided)/) ||
          (level == "ERROR" && text ~ /^(canceling|deadlock)/)
        last = pid
      }
    }
    shown { print substr($0, 1, 400) }
  ' "$log"
  echo "Other errors, with their count:"
  sed -nE 's/^.*\[[0-9]+\] ([^ ]+ )?(ERROR:  .*)$/\2/p' "$log" |
    { grep -vE '^ERROR:  (canceling|deadlock)' || true; } |
    sed -E 's/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/<id>/g' | cut -c1-300 | sort | uniq -c | sort -rn
  echo "::endgroup::"
  rm -f "$log"
}
