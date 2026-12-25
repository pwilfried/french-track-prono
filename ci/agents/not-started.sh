#!/usr/bin/env bash
# Claude's job stopped while it was getting ready (checkout, Node, npm ci, Supabase), before Claude
# started (#2497): a step frozen past its time limit, or failed. Releases the claim, so the issue or
# PR holds neither a slot nor the migration lock, then starts it again, once. Stopped a second time
# in a row: asks the owners.
# Runs in its own job, on a fresh runner: the frozen one may not even have this repository.
# Env: BOT_TOKEN, PAT_TOKEN, NUMBER, AUTO (true when started by the label), BODY (the owner's
# request when it was a comment, posted again as it was).
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"

marker="<!-- agents:not-started -->"
remove_label "$NUMBER" agent:working-claude

# In a row: since the last restart, route.sh has claimed the task only once, for this very run.
# Only the bot's comments count: the repository is public.
again=$(as_bot gh api --paginate "repos/$repo/issues/$NUMBER/comments" \
  --jq '.[] | select(.user.login == "github-actions[bot]") | .body | gsub("[\r\n]+"; " ")' |
  awk -v marker="$marker" 'index($0, marker) { seen = 1; claims = 0; next }
    /^\*\*Claude\*\* prend cette tâche/ { claims++ }
    END { print (seen && claims <= 1) ? "true" : "false" }')

if [ "$again" = true ]; then
  ask_owner "$NUMBER" "La préparation de la machine s'est arrêtée deux fois de suite, avant le démarrage de **Claude**."
  exit 0
fi
if ! has_pat; then
  ask_owner "$NUMBER" "La préparation de la machine s'est arrêtée avant le démarrage de **Claude**. Sans le secret AGENTS_PAT, je ne peux pas le relancer."
  exit 0
fi

comment as_bot "$NUMBER" "La préparation de la machine s'est arrêtée avant le démarrage de **Claude** : je le relance, une fois. ([run]($run_url))
$marker"
if [ "${AUTO:-false}" = true ]; then
  remove_label "$NUMBER" agent:claude
  as_owner gh api -X POST "repos/$repo/issues/$NUMBER/labels" -f "labels[]=agent:claude" >/dev/null
else
  comment as_owner "$NUMBER" "$BODY"
fi
