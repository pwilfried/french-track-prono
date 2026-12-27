#!/usr/bin/env bash
# Checks that the free pre-production database is not starved before an e2e pass (#2084). On
# 21 Dec 2026 two release passes failed with no regression: after a day of merges the database
# answered in 15 to 65 s, pg_cron jobs failed in « job startup timeout », and each failed pass held
# the tag until a new commit. A pass that starts on a starved database only burns itself.
# One probe: a short read through the Management API, timed; it fails when it takes more than
# PROBE_MAX_SECONDS, when it gets no answer, or when a pg_cron job failed to start in the last
# 10 minutes. A failed probe is tried again every PROBE_POLL seconds for PROBE_WAIT seconds: the
# pass waits for the database rather than failing on it. Still starved: exit 1, with an error
# annotation titled « preprod-db-slow » that ci/agents/release.sh reads (that pass is not counted).
# A refused access (HTTP 401, 403 or 404: token, rights or project reference) is not slowness
# (#2723): no wait, exit 1 with a « preprod-db-refused » annotation that names the cause, and the
# cause written in PREPROD_DB_REFUSED_FILE, from which ci/preprod/regression-report.sh tells the
# owner. Any other error, or no answer in time, stays slowness.
# Nothing is written to the database. This waits before any test; it never reruns one.
# Env: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF; PROBE_MAX_SECONDS (5), PROBE_WAIT (1200),
#   PROBE_POLL (120), PREPROD_DB_REFUSED_FILE (preprod-db-refused).
set -uo pipefail
: "${SUPABASE_ACCESS_TOKEN:?}" "${SUPABASE_PROJECT_REF:?}"
max=${PROBE_MAX_SECONDS:-5}
wait=${PROBE_WAIT:-1200}
poll=${PROBE_POLL:-120}
query="select count(*) as startup_timeouts from cron.job_run_details
  where start_time > now() - interval '10 minutes' and return_message like '%job startup timeout%'"

refused_file=${PREPROD_DB_REFUSED_FILE:-preprod-db-refused}
rm -f "$refused_file"

reason=""
refused=""
probe() {
  local start answer status elapsed timeouts
  start=$(date +%s%N)
  answer=$(jq -n --arg q "$query" '{query: $q}' |
    curl --fail-with-body -sS --max-time 60 -w '\n%{http_code}' -X POST \
      "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/database/query" \
      -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H "Content-Type: application/json" \
      --data-binary @- 2> /dev/null) || {
    # The last line is the HTTP status (000 without an answer).
    status=${answer##*$'\n'}
    case $status in
      401) refused="HTTP 401: SUPABASE_ACCESS_TOKEN is refused (expired or revoked)" ;;
      403) refused="HTTP 403: SUPABASE_ACCESS_TOKEN has no access to the project" ;;
      404) refused="HTTP 404: no project SUPABASE_PROJECT_REF (wrong or deleted)" ;;
    esac
    reason="no answer from the database"
    return 1
  }
  answer=${answer%$'\n'*}
  elapsed=$((($(date +%s%N) - start) / 1000000))
  if [ "$elapsed" -gt $((max * 1000)) ]; then
    reason="a short read took ${elapsed} ms (more than ${max} s)"
    return 1
  fi
  timeouts=$(jq -r '.[0].startup_timeouts // 0' <<< "$answer" 2> /dev/null) || timeouts=0
  if [ "${timeouts:-0}" -gt 0 ] 2> /dev/null; then
    reason="$timeouts pg_cron job(s) failed to start in the last 10 minutes"
    return 1
  fi
  echo "Pre-production database ready: a short read took ${elapsed} ms."
}

waited=0
until probe; do
  if [ -n "$refused" ]; then
    echo "$refused" > "$refused_file"
    echo "::error title=preprod-db-refused::The access to the pre-production database is refused ($refused): no test run. Fix the secret of the preprod environment."
    exit 1
  fi
  if [ "$waited" -ge "$wait" ]; then
    echo "::error title=preprod-db-slow::The pre-production database is still starved after ${waited}s ($reason): no test run. This pass does not count; ci/agents/release.sh starts another one later."
    exit 1
  fi
  echo "The pre-production database is starved ($reason): next probe in ${poll}s."
  sleep "$poll"
  waited=$((waited + (poll > 0 ? poll : 1)))
done
