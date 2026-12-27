#!/usr/bin/env bash
# Supabase's security advisors on pre-production (#1360): opens one issue listing the WARN and
# ERROR warnings that no earlier issue lists. The first run lists all the existing ones.
# Run after every merge, migration or not: it only reads, and a merge whose run was replaced by a
# newer one in the queue (preprod.yml, concurrency) is covered by that one.
# The warnings already told are kept as hashes in a hidden line of these issues, open or closed,
# found by their label (only a collaborator can set one): closing an issue accepts its warnings.
# No milestone: they hold back no tag.
# Not told: a « security definer » function that signed-in players may call. It is how the app writes
# (325 of the 335 warnings on 27 Dec 2026), so each new one would open an issue; the security review
# of the PR reads its rights. The same warning for anon, visitors, is told.
# Env: GITHUB_REPOSITORY, BOT_TOKEN (github.token, issues: write), AGENTS_OWNER,
# SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF, DRY_RUN=1 (writes printed, not done).
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=../agents/lib.sh
. "$here/../agents/lib.sh"
label=supabase-advisors

# « <key>\t<line of the issue> »; an answer without a list of warnings is an error, not a pass.
warnings=$(curl -fsS --retry 2 --max-time 60 -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/advisors/security" |
  jq -r 'if (.lints | type) != "array" then error("no list of warnings in the answer") else .lints end
    | map(select((.level == "WARN" or .level == "ERROR") and .name != "authenticated_security_definer_function_executable")) | unique_by(.cache_key) | sort_by(.level) | .[]
    | [.cache_key, "- **\(.level)** \(.title) : \(.detail | gsub("\\s+"; " ")) ([aide](\(.remediation)))"] | join("\t")')
known=$(as_bot gh api --paginate "repos/$repo/issues?state=all&labels=$label&per_page=100" --jq '.[].body // ""' |
  { grep -oE '<!-- supabase-advisors:[0-9a-f ]+-->' || true; } | { grep -oE '\b[0-9a-f]{12}\b' || true; })

hashes="" lines="" total=0
while IFS=$'\t' read -r key line; do
  [ -n "$key" ] || continue
  hash=$(printf '%s' "$key" | sha1sum | cut -c1-12)
  grep -qx "$hash" <<< "$known" && continue
  hashes+=" $hash" total=$((total + 1))
  # An issue holds 65,536 characters: the first run may find hundreds of them.
  [ "$total" -gt 50 ] || lines+="$line"$'\n'
done <<< "$warnings"
[ "$total" -gt 0 ] || { echo "No new security warning."; exit 0; }
[ "$total" -le 50 ] || lines+="- … et $((total - 50)) autres (Supabase, projet de préprod, Advisors > Security)"$'\n'

echo "$total new security warning(s), opening an issue"
as_bot gh api -X POST "repos/$repo/issues" \
  -f "title=Security: $total nouveau(x) avertissement(s) Supabase en préprod ($(date -u +%F))" \
  -f "body=$mention_owners les « advisors » de sécurité Supabase signalent du nouveau sur la base de préprod :

$lines
Fermer cette issue vaut acceptation : ces avertissements ne seront plus signalés. ([run]($run_url))

<!-- supabase-advisors:$hashes -->" \
  -f "labels[]=bug" -f "labels[]=zone:db" -f "labels[]=$label" --jq .html_url
