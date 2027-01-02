#!/usr/bin/env bash
# Merges Claude's green PRs, sends red ones back to Claude (2 tries, then the owners; a failure
# of the tool is rerun once without Claude, #1012) and conflicting ones (3 tries), retries the work waiting for quota (hourly or manual run: GitHub's cron often skips
# hours, #736), then starts the next issues (next.sh).
# Only PRs from a claude/ branch of this repository: never a fork's PR (the repository is public)
# nor a person's. Not merged automatically: drafts, agent:needs-answer, milestone-plan.
# Before merging, a PR behind main gets main merged in (a merge commit, never a rebase) and waits
# for its CI again, so what is merged was tested on top of the latest main. One merge per run.
# Main red (#1515): a red PR that fails only tests main fails too waits, without Claude, until main
# is green again, then gets main merged in. Only the next PR to merge is brought up to date with
# main, and keeps its turn while its CI runs (#2747), as the others would run their CI again after
# each merge; a PR fixing a flaky test, or one touching only e2e/ while main is red, comes first.
# Every Claude run on a PR takes one of the AGENTS_CLAUDE_SLOTS, like an issue: none is sent while
# they are all busy.
# A green PR that touches data, sign-in or server actions is first reviewed by another Claude
# session (#1360, security-review.sh): no merge without its verdict on the current diff.
# Env: BOT_TOKEN, PAT_TOKEN, EVENT, AGENTS_CLAUDE_SLOTS.
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"
# shellcheck source=ci/agents/security-review.sh
. "$here/security-review.sh"
has_pat || echo "::warning::No AGENTS_PAT secret: PRs get no CI, merges start nothing."

seen() { comments_of "$1" | grep -qF "$2"; }
# The body of a PR's latest comment (its first 100 comments: enough for a PR of the agents).
last_comment() { as_bot gh api "repos/$repo/issues/$1/comments?per_page=100" --jq 'last.body // ""'; }
# How many different requests of a kind a PR holds. $2 is the start of their hidden marker. The same
# marker read twice is one request: posted again after a frozen machine (not-started.sh), or quoted
# by the claim comment of route.sh (#2724).
count() { comments_of "$1" | grep -oE "$2[^>]*-->" | sort -u | grep -c . || true; }

# A check is red by its conclusion. CANCELLED (a run stopped by hand or by GitHub) leaves no
# failed log: it is rerun once like a failure of the tool, never sent to Claude (#1536).
# grep finds nothing when no check matches: "|| true", or set -e would end the whole sweep.
checks_with() { # $1 PR JSON, $2 conclusions regex: the details URLs of the matching checks
  jq -r --arg re "$2" '.statusCheckRollup[] | select((.conclusion // "") | test($re)) | .detailsUrl // empty' <<< "$1"
}

# Without what Postgres said (ci/db-log.sh, #2169): printed last, it would hide the failed tests.
failed_logs() { # last lines of each failed job of a PR's checks, at most 2 jobs
  { checks_with "$1" '^(FAILURE|TIMED_OUT|STARTUP_FAILURE)$' | grep -oE '/job/[0-9]+' || true; } |
    head -2 | while read -r j; do
      echo "#### job ${j#/job/}"
      echo '```'
      as_bot gh run view -R "$repo" --job "${j#/job/}" --log-failed 2>/dev/null | cut -f3- |
        sed '/##\[group\]Postgres log/,/##\[endgroup\]/d' | tail -60
      echo '```'
    done
}

failed_runs() { # the workflow runs of a PR's failed or cancelled checks, one id per line
  { checks_with "$1" '^(FAILURE|TIMED_OUT|STARTUP_FAILURE|CANCELLED)$' | grep -oE '/runs/[0-9]+' || true; } |
    cut -d/ -f3 | sort -u
}

# green, red, pending or none, from the latest run of each check. Vercel's own commit statuses are
# left out: nothing is deployed from a PR (vercel.json), and while the team is paused each one says
# "Account is blocked" on a PR whose whole CI is green (22 Dec 2026, #2079). A check run is never
# left out, whatever its name; with no other check the state stays "none", which merges nothing.
check_state() {
  jq -r '
    [.statusCheckRollup[]
      | select((.__typename == "StatusContext" and (.context | test("^Vercel( |$)"))) | not)
      | if .__typename == "StatusContext" then {name: .context, at: "", s: .state}
        else {name: .name, at: (.startedAt // ""), s: (if .status == "COMPLETED" then .conclusion else .status end)} end
      | select(.s != "SKIPPED" and .s != "NEUTRAL")]
    | group_by(.name) | map(max_by(.at)) | map(.s) as $s
    | if any($s[]; test("^(IN_PROGRESS|QUEUED|WAITING|PENDING|REQUESTED|EXPECTED)$")) then "pending"
      elif any($s[]; test("^(FAILURE|TIMED_OUT|STARTUP_FAILURE|ACTION_REQUIRED|ERROR|CANCELLED)$")) then "red"
      elif ($s | length) == 0 then "none"
      else "green" end' <<< "$1"
}

# The latest finished CI of main (#1515): its state (red, green, or empty when unknown), run and
# failed tests. A cancelled run says nothing about the code.
IFS=$'\t' read -r main_run main_state main_url < <(as_bot gh api \
  "repos/$repo/actions/workflows/ci.yml/runs?branch=main&event=push&per_page=20" --jq '
    [.workflow_runs[] | select(.conclusion == "success" or .conclusion == "failure")] | .[0] // empty
    | "\(.id)\t\(.conclusion)\t\(.html_url)"' 2>/dev/null || true) || true
case ${main_state:-} in failure) main_state=red ;; success) main_state=green ;; *) main_state="" ;; esac
main_tests=""
if [ "$main_state" = red ]; then
  main_tests=$(as_bot gh run view "$main_run" -R "$repo" --log-failed 2>/dev/null | failed_tests || true)
fi
echo "Main: ${main_state:-unknown}${main_tests:+, failing:$'\n'$main_tests}"

# Claude's free slots (#1515): issue runs and PR fixes share AGENTS_CLAUDE_SLOTS. Each PR sent
# back takes one at once, as Claude labels it only when it starts; next.sh hears of them.
claude_free=0 claude_sent=0
to_claude() { # $1 number; true when a slot is free, taking it
  if [ "$claude_free" -le 0 ]; then echo "#$1: no Claude slot free, waits for a next sweep"; return 1; fi
  claude_free=$((claude_free - 1)) claude_sent=$((claude_sent + 1))
}

whole_failed_logs() { # $1 PR JSON: the whole log of every failed job
  failed_runs "$1" | while read -r r; do as_bot gh run view "$r" -R "$repo" --log-failed 2>/dev/null || true; done
}
pr_failed_tests() { whole_failed_logs "$1" | failed_tests; } # $1 PR JSON

# True when the failure is the tool's (#1012). The app logs a 504 of the local auth server when it
# happens, long before the end of the log (#3380): only that line is searched in the whole log.
# Not grep -q there: it would stop reading early, and pipefail turn the match into a failure.
tool_failed() { # $1 PR JSON, $2 its failed_logs
  grep -qiE "$infra_re" <<< "$2" || whole_failed_logs "$1" | grep -E "$auth_timeout_re" >/dev/null
}

# A red PR failing only tests main fails too (#1515): not its fault, Claude is not sent. One
# comment per commit; once main is green again, main is merged in and its CI runs again.
held_by_main() { # $1 number, $2 PR JSON; true when the PR waits for main
  local n=$1 sha hold mine out; sha=$(jq -r '.headRefOid[0:7]' <<< "$2"); hold="<!-- agents:main-red sha=$sha -->"
  if [ "$main_state" = red ] && [ -n "$main_tests" ]; then
    mine=$(pr_failed_tests "$2")
    [ -n "$mine" ] && [ -z "$(comm -23 <(echo "$mine") <(echo "$main_tests"))" ] || return 1
    echo "#$n fails the same tests as main: waits for main to be green"
    seen "$n" "$hold" || comment as_bot "$n" "En attente : les checks de $sha échouent sur des tests qui échouent aussi sur \`main\` ([CI de main]($main_url)) :

$(sed 's/^/- `/; s/$/`/' <<< "$mine")

Ce n'est pas cette PR : Claude n'est pas relancé. Quand \`main\` repassera au vert, \`main\` sera fusionnée dans cette branche et la CI repartira d'elle-même.
$hold"
    return 0
  fi
  [ "$main_state" = green ] && seen "$n" "$hold" || return 1
  echo "#$n: main is green again, merging main in so that its CI runs again"
  out=$(as_owner gh api -X PUT "repos/$repo/pulls/$n/update-branch" -f expected_head_sha="$(jq -r .headRefOid <<< "$2")" 2>&1) && return 0
  grep -qi conflict <<< "$out" && { send_back_conflict "$n" "$sha"; return 0; }
  return 1 # already up to date with main: its failure is its own
}

send_back_red() { # $1 number, $2 PR JSON
  local n=$1 sha mark; sha=$(jq -r '.headRefOid[0:7]' <<< "$2"); mark="<!-- agents:fix sha=$sha -->"
  held_by_main "$n" "$2" && return 0
  if seen "$n" "$mark"; then
    # Claude answered without pushing (it judged the failure foreign to the PR, 30 Nov 2026): the
    # PR would stay red forever in silence, so the owners are asked once for this commit.
    local stuck="<!-- agents:stuck sha=$sha -->"
    if ! seen "$n" "$stuck" && last_comment "$n" | grep -qF "Claude finished"; then
      ask_owner "$n" "Claude n'a rien poussé après l'échec des checks sur $sha (voir sa réponse ci-dessus) : la PR reste rouge. Relance le job si le test est instable, ou réponds \`@claude …\`.
$stuck"
    fi
    return 0
  fi
  local logs rerun="<!-- agents:rerun sha=$sha -->"
  logs=$(failed_logs "$2")
  # Only cancelled checks (#1536): no log to give Claude. Rerun once; cancelled again on the same
  # commit, the owners are asked once.
  if [ -z "$logs" ]; then
    local cancelled="<!-- agents:cancelled sha=$sha -->"
    if ! seen "$n" "$rerun"; then
      failed_runs "$2" | while read -r r; do as_owner gh run rerun "$r" --failed -R "$repo" || true; done
      comment as_bot "$n" "Check annulé sur $sha, sans log d'échec : jobs relancés une fois, sans Claude. ([run]($run_url))
$rerun"
    elif ! seen "$n" "$cancelled"; then
      ask_owner "$n" "Un check est encore annulé sur $sha après sa relance : relance-le à la main ou regarde pourquoi il s'arrête.
$cancelled"
    fi
    return 0
  fi
  # The tool's fault (#1012): rerun the failed (and cancelled) jobs once, Claude has nothing to
  # fix. A second failure on the same commit goes to Claude as usual.
  if ! seen "$n" "$rerun" && tool_failed "$2" "$logs"; then
    failed_runs "$2" | while read -r r; do as_owner gh run rerun "$r" --failed -R "$repo" || true; done
    comment as_bot "$n" "Échec dû à l'outil (GitHub, réseau, runner ou Supabase local), pas au code : jobs relancés une fois, sans Claude. ([run]($run_url))
$rerun"
    return 0
  fi
  if [ "$(count "$n" '<!-- agents:fix ')" -ge 2 ]; then
    ask_owner "$n" "Les checks sont encore rouges après 2 corrections automatiques."
  elif to_claude "$n"; then
    # Strict mode (#1673): the fix must scope every click of the same name, not only the one in
    # the log, or the failure moves to the next click (PR #1574, four red passes).
    local strict=""
    grep -qi 'strict mode violation' <<< "$logs" &&
      strict=$'\n'"Strict mode violation : cherche tous les clics du même nom dans le fichier (\`grep -n\`) et limite chacun à sa région (\`getByRole('region', …)\` ou \`filter({ has: … })\`), pas seulement celui du log (AGENTS.md, « Tests de bout en bout robustes »)."
    comment as_owner "$n" "@claude Les checks ont échoué sur $sha. Corrige-les sur cette branche (pas de rebase, pas de force-push), puis pousse.
$strict
$logs
$mark"
  fi
}

send_back_conflict() { # $1 number, $2 short sha
  local n=$1 mark="<!-- agents:conflict sha=$2 -->"
  seen "$n" "$mark" && return 0
  if [ "$(count "$n" '<!-- agents:conflict ')" -ge 3 ]; then
    ask_owner "$n" "Cette PR est encore en conflit avec main après 3 résolutions automatiques."; return 0
  fi
  to_claude "$n" || return 0
  comment as_owner "$n" "@claude Cette PR est en conflit avec main. Fais \`git merge origin/main\` dans la branche (jamais de rebase ni de force-push), résous les conflits, puis pousse.
$mark"
}

# The version to tag next (#1062): the oldest open milestone, finished or not. Only its PRs are
# merged, so its tag holds that version alone; a PR of a later version waits with agent:held and
# is merged at the first sweep after the tag. PRs without a milestone (CI, tooling) never wait.
current=$(open_milestones | head -1 | cut -f1)
echo "Current milestone: ${current:-none}"
prs=$(as_bot gh pr list -R "$repo" --state open --limit 100 \
  --json number,title,body,headRefName,headRefOid,isCrossRepository,isDraft,labels,mergeable,milestone,files,statusCheckRollup)
issues_state=$(as_bot gh issue list -R "$repo" --state open --limit 200 --json number,title,labels)
issues_state=${issues_state:-[]}
claude_free=$((${AGENTS_CLAUDE_SLOTS:-2} - $(claude_busy "$issues_state" "$prs")))

claude_prs='[.[] | select(.isCrossRepository | not) | select(.headRefName | startswith("claude/")) | select(.isDraft | not)]'
if [ -n "$current" ]; then
  jq -r --arg m "$current" "$claude_prs"' | .[] | select(.milestone != null and .milestone.title != $m)
      | select([.labels[].name] | index("agent:held") | not) | "\(.number)\t\(.milestone.title)"' <<< "$prs" |
    while IFS=$'\t' read -r n m; do
      echo "#$n ($m) waits for the tag of $current"
      add_label "$n" agent:held
      comment as_bot "$n" "En attente : cette PR est de **$m**, elle sera fusionnée après la mise en prod de **$current** (une version n'embarque que son milestone, #1062)."
    done
  # A waiting PR is repaired while it waits (30 Nov 2026): red or conflicting, it goes back to
  # Claude now rather than after the tag, so it is green when its turn comes. Never merged here.
  while read -r -u 4 pr; do
    [ -n "$pr" ] || continue
    n=$(jq -r .number <<< "$pr")
    case $(jq -r .mergeable <<< "$pr") in
      CONFLICTING) send_back_conflict "$n" "$(jq -r '.headRefOid[0:7]' <<< "$pr")"; continue ;;
    esac
    [ "$(check_state "$pr")" = red ] && send_back_red "$n" "$pr"
  done 4< <(jq -c --arg m "$current" "$claude_prs"' | .[] | select(.milestone != null and .milestone.title != $m)
      | select([.labels[].name] | any(. == "agent:needs-answer" or . == "agent:working-claude") | not)' <<< "$prs")
fi

# Migrations (#1095, #1124, #1654): a new migration must take a number of its own and come after
# every migration of main, or Supabase refuses it or applies the versions out of order. Prints
# the PR's offending files (migration_clashes in lib.sh), nothing when all is fine.
bad_migrations() { # $1 PR JSON
  local mine on_main
  mine=$(jq -r '.files[]?.path | select(test("^supabase/migrations/[0-9]+_.*\\.sql$")) | sub(".*/"; "")' <<< "$1")
  [ -n "$mine" ] || return 0
  on_main=$(as_bot gh api "repos/$repo/contents/supabase/migrations?ref=main" --jq '.[].name' 2>/dev/null || true)
  [ -n "$on_main" ] || return 0
  migration_clashes "$on_main" <<< "$mine"
}

send_back_migrations() { # $1 number, $2 short sha, $3 files (migration_clashes)
  local n=$1 mark="<!-- agents:migration sha=$2 -->" why=""
  seen "$n" "$mark" && return 0
  if [ "$(count "$n" '<!-- agents:migration ')" -ge 2 ]; then
    ask_owner "$n" "Les migrations de cette PR ont encore un numéro déjà pris ou plus ancien que la dernière de main après 2 corrections."; return 0
  fi
  to_claude "$n" || return 0
  grep -q $'\tsame$' <<< "$3" && why="Certaines ont le même numéro qu'une migration de main ou de cette PR : Supabase n'en appliquerait qu'une. "
  grep -q $'\tolder$' <<< "$3" && why="${why}Certaines ont un numéro plus ancien que la dernière migration de main : Supabase les appliquerait dans le désordre. "
  comment as_owner "$n" "@claude ${why}Renomme-les avec un numéro postérieur à la dernière migration de main (vérifie qu'aucune fonction SQL réécrite ne part d'une version périmée), puis pousse.

$(cut -f1 <<< "$3" | sed 's/^/- /')
$mark"
}

# Claude's PRs, no milestone first (CI, tooling), then the current milestone, p1 first, then the oldest.
# Before all (#1515): a PR closing a « Flaky … » issue, or touching only e2e/ while main is red,
# which likely repairs main (12 Dec 2026: a p2 PR merged first put the p3 fix of main in conflict).
flaky=$(jq -c '[.[] | select(.title // "" | test("^flaky"; "i")) | .number]' <<< "$issues_state")
candidates=$(jq -c --arg m "$current" --argjson flaky "$flaky" --arg red "$main_state" '[.[]
    | select(.isCrossRepository | not) | select(.headRefName | startswith("claude/")) | select(.isDraft | not)
    | select([.labels[].name] | any(. == "agent:needs-answer" or . == "milestone-plan" or . == "agent:working-claude") | not)
    | select(.milestone == null or .milestone.title == $m)]
  | sort_by((if ([(.body // "") | scan("(?i)(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?) #([0-9]+)") | .[0] | tonumber]
                  | any(. as $i | $flaky | index($i)))
                or ($red == "red" and (.files | length) > 0 and all(.files[]; .path | startswith("e2e/")))
               then 0 else 1 end),
      (if .milestone == null then 0 else 1 end),
      ([.labels[].name] | if index("p1") then 0 elif index("p2") then 1 elif index("p3") then 2 else 3 end), .number) | .[]' <<< "$prs")

# A PR that got main merged in keeps its turn while its CI runs (#2747): the sweeps in between
# would bring the next green PR up to date, and merge it first. Its head is then a merge commit; a
# PR running its first CI holds nobody, nor does one whose security review has not passed.
keeps_turn() { # $1 number, $2 PR JSON
  local parents
  parents=$(as_bot gh api "repos/$repo/commits/$(jq -r .headRefOid <<< "$2")" --jq '.parents | length' 2>/dev/null || true)
  [ "${parents:-0}" -gt 1 ] && security_passed "$1" "$2"
}

next_up="" # the PR whose turn it is: those after it wait
while read -r -u 3 pr; do
  [ -n "$pr" ] || continue
  n=$(jq -r .number <<< "$pr"); sha=$(jq -r '.headRefOid[0:7]' <<< "$pr"); full=$(jq -r .headRefOid <<< "$pr")
  state=$(check_state "$pr"); mergeable=$(jq -r .mergeable <<< "$pr")
  echo "#$n $sha: $state, $mergeable"
  # Whatever its mergeability, which GitHub computes again after each merge into main.
  if [ "$state" = pending ] && [ "$mergeable" != CONFLICTING ] && [ -z "$next_up" ] && keeps_turn "$n" "$pr"; then
    echo "#$n is up next: its CI runs since main was merged in"
    next_up=$n
  fi
  # A conflict first: GitHub runs no CI on a head that conflicts with main, so such a PR stays
  # at "none" forever and would never be sent back otherwise (#713).
  case $mergeable in
    CONFLICTING) send_back_conflict "$n" "$sha"; continue ;;
    MERGEABLE) ;;
    *) continue ;; # not computed yet
  esac
  case $state in
    red) send_back_red "$n" "$pr"; continue ;;
    pending | none) continue ;;
  esac
  # Before bringing it up to date (#1654): a migration number main already took would only turn
  # its CI red after one more run. Not while the PR is held for a later tag (#2190): each merge
  # into main would make Claude renumber a file that cannot be merged yet (#2167, four times);
  # its migrations are checked once the label is removed, just before its merge.
  held=$(jq -r '[.labels[].name] | index("agent:held") != null' <<< "$pr")
  if [ "$held" = false ]; then
    bad=$(bad_migrations "$pr")
    if [ -n "$bad" ]; then send_back_migrations "$n" "$sha" "$bad"; continue; fi
  fi
  # Before its turn, so that the others are merged meanwhile (#1360).
  security_cleared "$n" "$pr" || continue
  # Only the next PR to merge is brought up to date (#1515): the others wait for their turn
  # rather than run their CI again after each merge. Red and conflicting ones are still sent back.
  [ -z "$next_up" ] || { echo "#$n waits for #$next_up"; continue; }
  behind=$(as_bot gh api "repos/$repo/compare/$full...main" --jq .ahead_by)
  if [ "$behind" -gt 0 ]; then
    echo "#$n is $behind commit(s) behind main: merging main in, its CI runs again"
    if out=$(as_owner gh api -X PUT "repos/$repo/pulls/$n/update-branch" -f expected_head_sha="$full" 2>&1); then
      next_up=$n
    else
      grep -qi conflict <<< "$out" && send_back_conflict "$n" "$sha"
    fi
    continue
  fi
  # A partial e2e pass (#1678: only the spec files of a repaired test ran) never merges a PR: its
  # CI runs again, and a second attempt always runs the whole suite (ci/e2e-scope.sh).
  partial=$(jq -r '[.statusCheckRollup[] | select((.name // "") | startswith("End-to-end tests (partial)"))
      | .detailsUrl // empty] | .[0] // empty' <<< "$pr" | { grep -oE '/runs/[0-9]+' || true; } | cut -d/ -f3)
  # Attempt 2 is the full one: a partial check still listed then is the earlier attempt's.
  attempt=""
  [ -z "$partial" ] || attempt=$(as_bot gh api "repos/$repo/actions/runs/$partial" --jq .run_attempt 2>/dev/null || true)
  if [ -n "$partial" ] && [[ ! ${attempt:-1} =~ ^[2-9]|^[1-9][0-9] ]]; then
    echo "#$n: partial e2e pass, its CI runs again in full before the merge"
    as_owner gh run rerun "$partial" -R "$repo" || true
    next_up=$n
    continue
  fi
  if [ "$held" = true ]; then
    remove_label "$n" agent:held
    echo "#$n: agent:held removed, its migrations are checked now (#2190)"
    bad=$(bad_migrations "$pr")
    if [ -n "$bad" ]; then send_back_migrations "$n" "$sha" "$bad"; continue; fi
  fi
  echo "Merging #$n"
  # Our own commit message: GitHub's default one lists every commit author as a co-author, and
  # AGENTS.md wants no Co-Authored-By trailer.
  # Only the commit checked above: a push since then has neither its CI nor its review.
  as_owner gh pr merge "$n" -R "$repo" --squash --delete-branch --match-head-commit "$full" \
    --subject "$(jq -r .title <<< "$pr") (#$n)" --body "Merged by agents-merge on a green CI."
  break # the other PRs are now behind main
done 3<<< "$candidates"

if [ "$EVENT" = schedule ] || [ "$EVENT" = workflow_dispatch ]; then
  for n in $(as_bot gh api "repos/$repo/issues?labels=agent:waiting-quota&state=open&per_page=100" --jq '.[].number'); do
    echo "Retrying #$n (waiting for quota)"
    remove_label "$n" agent:waiting-quota
    if as_bot gh api "repos/$repo/issues/$n" --jq '.pull_request != null' | grep -q true; then
      review=$(pending_review "$n")
      comment as_owner "$n" "${review:-@claude Reprends cette PR là où elle en est.}"
    else
      remove_label "$n" agent:claude
      as_owner gh issue edit "$n" -R "$repo" --add-label agent:claude >/dev/null
    fi
  done
fi

# A finished milestone on a green main is tagged, which deploys it (release.sh).
"$here/release.sh" || echo "::warning::The release check failed; the next sweep tries again."

CLAUDE_SENT=$claude_sent "$here/next.sh"
