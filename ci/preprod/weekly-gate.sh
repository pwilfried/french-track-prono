#!/usr/bin/env bash
# Says whether the next batch of the weekly pre-production pass may start (#1993). Prints
# « run=true » or « run=false » (for $GITHUB_OUTPUT), and the reason on stderr.
# - Night window: a scheduled pass runs only from 01:00 to 05:00 UTC. GitHub delays scheduled
#   runs (20 Dec 2026: 02:17 planned, 08:19 started), and a morning pass meets the deploys of the
#   day. A manual run (EVENT=workflow_dispatch) may start at any hour.
# - Never hold a release: a run of preprod.yml (deploy or release e2e pass) not completed, so
#   waiting for the `preprod` group this pass holds, stops the pass: the batch does not start.
#   A failed GitHub API call stops it too: when in doubt, the release goes first.
# Usage: ci/preprod/weekly-gate.sh [PAUSE]   PAUSE: seconds to wait first (the pause between two
# batches), checking every WEEKLY_POLL seconds (60): a deploy that comes stops the pass at once.
# Env: EVENT (github.event_name), GITHUB_REPOSITORY, GH_TOKEN; WEEKLY_NOW (a date, tests only).
set -euo pipefail
pause=${1:-0}
poll=${WEEKLY_POLL:-60}

stop() {
  echo "$1" >&2
  echo "run=false"
  exit 0
}

check() {
  local hour waiting
  hour=$(date -u -d "${WEEKLY_NOW:-now}" +%H)
  hour=$((10#$hour))
  if [ "${EVENT:-schedule}" != workflow_dispatch ] && { [ "$hour" -lt 1 ] || [ "$hour" -ge 5 ]; }; then
    stop "Outside the night window (01:00-05:00 UTC, now ${hour}h UTC): weekly pass skipped, nothing tested."
  fi
  waiting=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/preprod.yml/runs?per_page=30" \
    --jq '[.workflow_runs[] | select(.status != "completed")] | length') ||
    stop "Could not read the pre-production runs: weekly pass stopped, a release may be waiting."
  if [ "${waiting:-0}" -gt 0 ]; then
    stop "A pre-production deploy or release pass waits ($waiting run(s) of preprod.yml): weekly pass stopped."
  fi
}

check
waited=0
while [ "$waited" -lt "$pause" ]; do
  sleep "$poll"
  waited=$((waited + poll))
  check
done
echo "run=true"
