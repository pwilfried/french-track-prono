#!/usr/bin/env bash
# Prints the e2e tests that passed in a pre-production e2e run, one « e2e/x.spec.ts:LINE » per line,
# read from the logs of its E2E jobs: a partial pass reruns all the others (#1396).
# Usage: ci/preprod/passed-tests.sh RUN_ID   Env: GITHUB_REPOSITORY, GH_TOKEN (actions: read).
# Fails loudly, with GitHub's own error, when a log cannot be read or holds no passed test: falling
# back silently to the full suite cost v0.43 a 1 h 09 pass for nothing (#1527).
set -uo pipefail
run=${1:?usage: passed-tests.sh RUN_ID}
[[ $run =~ ^[0-9]+$ ]] || { echo "::error::Not a run id: $run" >&2; exit 1; }
repo=$GITHUB_REPOSITORY
err=$(mktemp)
trap 'rm -f "$err"' EXIT

jobs=$(gh api "repos/$repo/actions/runs/$run/jobs?per_page=100" \
  --jq '.jobs[] | select(.name | test("E2E")) | .id' 2> "$err") || {
  echo "::error::Cannot list the jobs of run $run: $(tr '\n' ' ' < "$err")" >&2
  exit 1
}
[ -n "$jobs" ] || { echo "::error::Run $run has no E2E job." >&2; exit 1; }

passed=""
for job in $jobs; do
  log=$(gh api "repos/$repo/actions/jobs/$job/logs" 2> "$err") || {
    echo "::error::Cannot read the log of job $job (run $run): $(tr '\n' ' ' < "$err")" >&2
    exit 1
  }
  passed+=$(grep -oE '✓ +[0-9]+ +(\[[a-z-]+\] › )?e2e/[A-Za-z0-9_./-]+\.spec\.ts:[0-9]+' <<< "$log" |
    grep -oE 'e2e/[A-Za-z0-9_./-]+\.spec\.ts:[0-9]+')$'\n'
done
passed=$(grep -v '^$' <<< "$passed" | sort -u)
[ -n "$passed" ] || { echo "::error::No passed test in the log of run $run." >&2; exit 1; }
echo "$passed"
