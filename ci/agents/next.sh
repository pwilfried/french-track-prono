#!/usr/bin/env bash
# Starts the next issues of the current milestone (lowest "vX.Y …" milestone with an issue that no
# open PR closes yet)
# while Claude has a free slot (AGENTS_CLAUDE_SLOTS, default 2: two runs at a time, PR fixes included).
# Every open issue of that milestone is a candidate, agent:ready or not (owner's decision of
# 13 Nov 2026, #655). It is picked when it is not given to Claude yet, no open PR closes it, nobody
# is assigned to it (a person works on it), it has no needs-human, agent:blocked, after-ui nor
# other agent:* label (agent:ready aside), and every blocker is closed (GitHub's "blocked by"
# links, or "Blocked by #n" lines in its body).
# Order: milestone-plan, then features (p1, p2, p3, then the oldest) once no milestone-plan is
# open (the plan is validated first), then refactor-check once no feature is left, then break-check
# (the adversarial check, 12 Dec 2026), then docs-check last. A zone:db issue waits while another one is in progress (one migration at a time), and
# nothing starts more than one version ahead of the version to tag (#1062). An issue left open by
# a merged "Part of" PR loses its agent:claude label first, so it holds no slot (#1653).
# It labels each picked issue agent:claude as an owner (AGENTS_PAT), which starts Claude.
# Env: BOT_TOKEN, PAT_TOKEN, AGENTS_CLAUDE_SLOTS, CLAUDE_SENT (PR fixes merge-sweep.sh has just sent).
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"

issues_state=$(as_bot gh issue list -R "$repo" --state open --limit 200 --json number,labels,milestone)
open_prs=$(as_bot gh pr list -R "$repo" --state open --limit 50 --json number,labels,body,files)
if jq -e '[.[] | select([.labels[].name] | index("agent:waiting-quota"))] | length > 0' <<< "$issues_state" >/dev/null; then
  echo "An issue waits for Claude's quota: nothing started."; exit 0
fi
if quota_recent; then echo "Claude out of plan in the last 2 hours: nothing started."; exit 0; fi

# Issues an open PR closes: Claude has handed its work over, they do not hold a slot.
closing=$(jq -r '.[].body // ""' <<< "$open_prs" | handled_by)

# A claim left behind by a merged "Part of" PR (#1653): the issue kept agent:claude, so it held a
# slot and, for zone:db, the migration lock, while its rest waited for another issue (#1305 held
# #1518 and #1637 in v0.46). Once a PR merged after the last agent:claude label is only "Part of"
# it and no run nor open PR works on it, the label goes: the issue is back in the queue, picked
# again when its blockers are closed.
merged_prs=$(as_bot gh pr list -R "$repo" --state merged --limit 50 --json number,body,mergedAt)
released=()
for n in $(jq -r '.[] | select([.labels[].name] | index("agent:claude") and (index("agent:working-claude") | not)) | .number' <<< "$issues_state"); do
  grep -qx "$n" <<< "$closing" && continue
  merged_at=$(jq -r --arg re "(?i)part of #$n([^0-9]|$)" '[.[] | select((.body // "") | test($re)) | .mergedAt] | max // empty' <<< "$merged_prs")
  [ -n "$merged_at" ] || continue
  claimed_at=$(as_bot gh api --paginate "repos/$repo/issues/$n/events" \
    --jq '.[] | select(.event == "labeled" and .label.name == "agent:claude") | .created_at' | sort | tail -1)
  [[ "$merged_at" > "$claimed_at" ]] || continue
  echo "#$n: its \"Part of\" PR is merged, back in the queue"
  remove_label "$n" agent:claude
  released+=("$n")
done
# Without the label in the lists below too (a dry run writes nothing).
unclaim='map(if (.number | tostring) as $n | $released | index($n) then .labels |= map(select(.name != "agent:claude")) else . end)'
released_json=$(printf '%s\n' "${released[@]}" | jq -Rsc 'split("\n") | map(select(. != ""))')
issues_state=$(jq --argjson released "$released_json" "$unclaim" <<< "$issues_state")
# PR fixes count too (#1515), with those merge-sweep.sh has just sent (CLAUDE_SENT): the PR gets
# its agent:working-claude label only once Claude starts.
slots=${AGENTS_CLAUDE_SLOTS:-2} busy=$(($(claude_busy "$issues_state" "$open_prs") + ${CLAUDE_SENT:-0}))
echo "Claude: $busy of $slots slot(s) busy"
free=$((slots - busy))
[ "$free" -gt 0 ] || { echo "No slot free: nothing started."; exit 0; }

# The current milestone: the lowest "vX.Y …" one with an issue left to do. An issue an open PR
# closes is done for the agents: they move on while that PR waits for its merge.
current=$(jq -r --arg closing "$closing" '($closing | split("\n") | map(select(. != "") | tonumber)) as $done
  | .[] | select(.milestone != null and (.milestone.title | test("^v[0-9]")))
  | select(.number as $n | $done | index($n) | not) | .milestone.title' <<< "$issues_state" \
  | sort -uV | head -1)
[ -n "$current" ] || { echo "No open milestone with an issue left to do."; exit 0; }
# At most one version ahead of the one to tag (#1062): its PRs wait for that tag (agent:held), so
# the agents keep working while the owner checks pre-production, but no further.
milestones=$(open_milestones)
if [ -n "$milestones" ]; then
  release=$(head -1 <<< "$milestones" | cut -f1)
  ahead=$(tail -n +2 <<< "$milestones" | awk -F'\t' '$2 > 0 { print $1; exit }')
  if [ "$current" != "$release" ] && [ "$current" != "$ahead" ]; then
    echo "$current is more than one version ahead of $release (waiting for its tag): nothing started."; exit 0
  fi
fi
issues=$(as_bot gh issue list -R "$repo" --milestone "$current" --state open --limit 100 \
  --json number,title,labels,body,blockedBy,assignees | jq --argjson released "$released_json" "$unclaim")
kind='([.labels[].name] | if index("milestone-plan") then "plan" elif index("refactor-check") then "refactor" elif index("break-check") then "break" elif index("docs-check") then "docs" else "feature" end)'
count() { jq --arg k "$1" "[.[] | select($kind == \$k)] | length" <<< "$issues"; }
features=$(count feature) plans=$(count plan) refactors=$(count refactor) breaks=$(count break)

# One migration at a time (#1095, #1124): two branches that each add one take the same or a
# misordered number, or rewrite a SQL function from a stale version. A zone:db issue waits while
# another one is with Claude or in an open PR (one waiting for a later tag aside).
db_busy=$( { jq '[.[] | select([.labels[].name] | index("zone:db"))
               | select([.labels[].name] | any(. == "agent:claude" or . == "agent:working-claude"))] | length' <<< "$issues_state"
             # By its files too (30 Nov 2026): a PR without the label can still add a migration (#1288).
             jq '[.[] | select(([.labels[].name] | index("zone:db")) or any((.files // [])[]; .path | startswith("supabase/migrations/")))
               | select([.labels[].name] | index("agent:held") | not)] | length' <<< "$open_prs"
           } | awk '{ s += $1 } END { print s + 0 }')

picks=()
while read -r i; do
  [ "${#picks[@]}" -lt "$free" ] || break
  n=$(jq -r .number <<< "$i"); k=$(jq -r "$kind" <<< "$i")
  jq -e '[.labels[].name] | any((startswith("agent:") and . != "agent:ready") or . == "needs-human" or . == "after-ui")' <<< "$i" >/dev/null && continue
  grep -qx "$n" <<< "$closing" && continue
  jq -e '(.assignees // []) | length > 0' <<< "$i" >/dev/null && { echo "#$n: assigned to a person"; continue; }
  case $k in
    feature) [ "$plans" -gt 0 ] && { echo "#$n: features wait for the milestone-plan"; continue; } ;;
    refactor) { [ "$features" -gt 0 ] || [ "$plans" -gt 0 ]; } && { echo "#$n: refactor-check waits for the features"; continue; } ;;
    break) { [ "$features" -gt 0 ] || [ "$plans" -gt 0 ] || [ "$refactors" -gt 0 ]; } && { echo "#$n: break-check waits for refactor-check"; continue; } ;;
    docs) { [ "$features" -gt 0 ] || [ "$plans" -gt 0 ] || [ "$refactors" -gt 0 ] || [ "$breaks" -gt 0 ]; } && { echo "#$n: docs-check waits for the rest"; continue; } ;;
  esac
  blockers=$( { jq -r '(.blockedBy.nodes // .blockedBy // [])[]? | .number? // empty' <<< "$i"
                jq -r '.body // ""' <<< "$i" | grep -iE 'blocked by' | grep -oE '#[0-9]+' | tr -d '#' || true; } | sort -u)
  open_blocker=""
  for b in $blockers; do
    [ "$(as_bot gh api "repos/$repo/issues/$b" --jq .state)" = open ] || continue
    open_blocker=$b; break
  done
  [ -z "$open_blocker" ] || { echo "#$n: blocked by #$open_blocker"; continue; }
  if jq -e '[.labels[].name] | index("zone:db")' <<< "$i" >/dev/null; then
    # The database of the next version waits for the tag (30 Nov 2026): its migrations, written
    # while the version before is still merging, took the same numbers and were written again.
    if [ -n "${release:-}" ] && [ "$current" != "$release" ]; then
      echo "#$n: waits for the tag of $release (zone:db of the next version)"; continue
    fi
    [ "$db_busy" -eq 0 ] || { echo "#$n: waits for the migration in progress (zone:db)"; continue; }
    db_busy=1
  fi
  picks+=("$n")
done < <(jq -c "sort_by(($kind | if . == \"plan\" then 0 elif . == \"feature\" then 1 elif . == \"refactor\" then 2 else 3 end),
    ([.labels[].name] | if index(\"p1\") then 0 elif index(\"p2\") then 1 elif index(\"p3\") then 2 else 3 end), .number) | .[]" <<< "$issues")

[ "${#picks[@]}" -gt 0 ] || { echo "Nothing ready in $current."; exit 0; }
for n in "${picks[@]}"; do
  echo "Next: #$n ($current)"
  if has_pat; then
    comment as_bot "$n" "Suivante dans **$current** : je la donne à **Claude**."
    as_owner gh issue edit "$n" -R "$repo" --add-label agent:claude >/dev/null
  elif ! comments_of "$n" | grep -qF "<!-- agents:no-pat -->"; then
    comment as_bot "$n" "<!-- agents:no-pat -->$mention_owners Suivante dans **$current**. Sans le secret AGENTS_PAT je ne peux pas la lancer : ajoute le label agent:claude."
  fi
done
