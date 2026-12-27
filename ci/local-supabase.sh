# shellcheck shell=bash
# Sourced by ci/db-tests.sh and ci/e2e-local.sh: the local Supabase of this machine, if any.

# Is a local Supabase running?
local_supabase_running() {
  command -v supabase > /dev/null && supabase status > /dev/null 2>&1
}

# Exports the local address and keys (ci/supabase-env.sh) to the calling script only.
export_local_supabase() {
  local GITHUB_ENV
  GITHUB_ENV=$(mktemp)
  GITHUB_ENV="$GITHUB_ENV" ci/supabase-env.sh
  set -a
  # shellcheck disable=SC1090
  . "$GITHUB_ENV"
  set +a
  rm -f "$GITHUB_ENV"
}
