#!/usr/bin/env bash
# Decides whether pre-production reloads the seed and the demo set (#1993): each reload spends
# the Disk IO budget of the free database, so it runs only when one of the files it loads changed
# since the commit of the last successful pre-production deploy (a "Pre-production" run of
# preprod.yml on main; the e2e passes do not count). Prints `load` or `skip` on stdout, the reason
# on stderr. Any doubt (gh fails, no deploy found, commit not found) prints `load`: a reload is
# idempotent, a missed one is not. PREPROD_DEMO_FORCE=true (a manual run) always loads.
# A new migration alone no longer reloads it (#2084): on 21 Dec 2026 a dozen merges, nearly all
# with a migration, reloaded it a dozen times and the free database starved. A migration that needs
# other demo data changes supabase/preprod/ in the same PR, which reloads it.
# Env: GH_TOKEN (actions: read), PREPROD_DEMO_FORCE.
set -uo pipefail

# What the step « Load the seed and the demo set » loads, and what decides how.
DEMO_FILES=(
  supabase/seed.sql
  supabase/preprod/
  ci/e2e-history-on
  ci/preprod/load-sql.sh
  ci/preprod/owner.sh
  ci/preprod/owner.sql
)

load() {
  echo "Demo set loaded: $1" >&2
  echo load
  exit 0
}

[ "${PREPROD_DEMO_FORCE:-}" = true ] && load "manual run."

runs=$(gh run list --workflow preprod.yml --branch main --status success --limit 30 \
  --json headSha,displayTitle 2>/dev/null) || load "the last deploy could not be read from GitHub."
base=$(jq -r '[.[] | select(.displayTitle == "Pre-production")][0].headSha // empty' \
  <<<"$runs" 2>/dev/null)
[ -n "$base" ] || load "no successful pre-production deploy found."

if ! git cat-file -e "$base^{commit}" 2>/dev/null; then
  git fetch --quiet --depth=1 origin "$base" 2>/dev/null || load "commit $base of the last deploy not found."
fi

changed=$(git diff --name-only "$base" HEAD -- "${DEMO_FILES[@]}" 2>/dev/null) ||
  load "no diff against $base."
[ -z "$changed" ] || load "changed since ${base:0:7}: $(echo "$changed" | tr '\n' ' ')"

echo "Demo set unchanged since ${base:0:7} (last pre-production deploy): not reloaded." >&2
echo skip
