#!/usr/bin/env bash
# Tags a finished version, which puts it in production (migrations.yml runs on vX.Y.Z tags).
# The version is the open milestone right after the latest tag: `vX.Y …` is tagged vX.Y.0, a patch
# milestone `vX.Y.Z …` is tagged vX.Y.Z (owner's decision, 12 Nov 2026). It is tagged when:
#   - the milestone has closed issues and no open one, besides the pre-production regression issues
#     of a failed pass (#1684): those only keep the go waiting until a green pass closes them;
#   - the full e2e suite has passed against pre-production on a commit that holds the whole version
#     (a pass started after its last issue closed, #743): that commit is tagged, even if main has
#     moved on since (#967). To start that pass, main's last commit must be green (CI, deploy).
#   - that commit holds the milestone's last merged PR, and its closed issues are listed: an empty
#     list (GitHub lags a merge by a few seconds) waits for the next sweep (#1719).
# Every merge into main only updates the pre-production database (preprod.yml); the site is deployed
# there once per version, after its green e2e pass (22 Dec 2026, free Vercel plan). The
# full e2e suite runs once per version, started here when the rest is green (preprod.yml with
# e2e=true), and nowhere else: running it at every merge wore the free pre-production database
# out (owner's decision, 15 Nov 2026), and the daily run was dropped (owner's decision, 22 Nov 2026).
# Since 14 Dec 2026 (owner's decision, #1591) that pass replays only the critical journeys of
# ci/preprod/critical-specs.txt: the whole suite already runs in every PR's CI on local Supabase.
# After a failed full pass, when only e2e/ files changed since it, only the failed tests run again
# (a « Pre-production e2e partiel » run, ci/agents/e2e-rerun-mode.sh, #1396): the app is the same
# code, so each test has passed on it. A green partial pass on the failed pass's own commit is a
# flaky test: no tag.
# A failed pre-production deploy or e2e pass of that commit makes it wait. Then the owner gives the
# go (decision of 22 Nov 2026): an issue « Go prod vX.Y.Z » lists what to check in pre-production,
# and closing it as completed tags the commit of the green pass. A go given ahead in the milestone's
# description does not ship app changes, unless it is the owner's own (#2294). Closed by anyone else,
# by a merged PR or by a commit, that issue is not a go (#2722).
# The tag is made with AGENTS_PAT: a tag made with github.token would start no workflow.
# Then a GitHub release lists the PRs (its notification tells the owners) and the milestone closes.
# Vercel team paused: no tag, its production deploy would fail after the migrations.
# main red: no tag, one `needs-human` issue per commit tells the owner (#3360), closed here once main
# is green again. Nothing is started again (AGENTS.md); the next sweep looks again.
# Env: BOT_TOKEN, PAT_TOKEN; DB_SLOW_COOLDOWN (seconds, 1800), RELEASE_NOW (a date, tests only).
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"

if ! has_pat; then
  echo "No AGENTS_PAT secret: no automatic tag (it would not start the deployment)."
  exit 0
fi

# The workflow runs of main's commit $1, one line each: "<name>|<status>|<conclusion>".
main_runs() {
  as_bot gh api "repos/$repo/actions/runs?head_sha=$1&event=push&per_page=100" \
    --jq '.workflow_runs[] | "\(.name)|\(.status)|\(.conclusion)"'
}
not_green() { grep -qv '|completed|\(success\|skipped\|neutral\)$' <<< "$1"; }
all_finished() { ! grep -qv '|completed|' <<< "$1"; }

# The notices that a red main holds a version (#3360), "<number>|<state>|<commit>" each. Only the
# chain's own: anyone can write the marker. $1: open or all.
red_notices() {
  as_bot gh api --paginate "repos/$repo/issues?state=$1&labels=needs-human&per_page=100" \
    --jq '.[] | select(.user.login == "github-actions[bot]") | . as $issue | .body // ""
      | capture("<!-- agents:main-red-version sha=(?<sha>[0-9a-f]+) -->")
      | "\($issue.number)|\($issue.state)|\(.sha)"'
}
close_notice() { # $1 number, $2 reason, $3 text
  as_bot gh api -X PATCH "repos/$repo/issues/$1" -f state=closed -f "state_reason=$2" >/dev/null &&
    comment as_bot "$1" "$3" || echo "::warning::Could not close the red main notice #$1."
}

# Tells the owner that main, red on commit $1, holds the finished version: once per commit, even if
# they closed the notice. Waits until every run has finished, to name every failure. Skipped when
# main has just moved on (its new push cancels the CI of $1) or when something cannot be read: the
# next sweep looks again.
tell_red_main() { # $1 commit, $2 its runs
  local all failed tests created n state
  all_finished "$2" || return 0
  all=$(red_notices all) || return 0
  ! grep -q "|$1\$" <<< "$all" || return 0
  [ "$(as_bot gh api "repos/$repo/commits/main" --jq .sha)" = "$1" ] || return 0
  failed=$(as_bot gh api "repos/$repo/actions/runs?head_sha=$1&event=push&per_page=100" \
    --jq '.workflow_runs[] | select(.conclusion | IN("success", "skipped", "neutral") | not)
      | "\(.id)|- [\(.name)](\(.html_url)) (\(.conclusion))"') || return 0
  tests=$(cut -d'|' -f1 <<< "$failed" | while read -r n; do
    as_bot gh run view "$n" -R "$repo" --log-failed 2>/dev/null < /dev/null || true
  done | failed_tests | sed -n '1,50{s/^/- `/; s/$/`/; p;}')
  created=$(as_bot gh issue create -R "$repo" --label needs-human \
    --title "main rouge sur ${1:0:7} : $tag attend" \
    --body "$mention_owners $tag est finie, mais \`main\` est rouge sur ${1:0:7} : ni passe e2e, ni go, ni tag tant qu'il n'est pas vert.

**Runs en échec**
$(cut -d'|' -f2- <<< "$failed")

**Tests en échec** (50 au plus)
${tests:-- aucun test reconnu dans le journal : ouvre le run}

Rien n'est relancé automatiquement :
- test instable ou panne de l'outil : ouvre le run, puis « Re-run failed jobs » ;
- vrai défaut : il faut un correctif fusionné dans \`main\`.

Cette issue se ferme seule quand \`main\` repasse au vert.

<!-- agents:main-red-version sha=$1 -->") || return 0
  n=${created##*/}
  [[ "$n" =~ ^[0-9]+$ ]] && ring "$n" "$tag est finie, mais main est rouge sur ${1:0:7}."
  while IFS='|' read -r n state _; do
    [ "$state" != open ] || close_notice "$n" not_planned "Dépassé : \`main\` est maintenant rouge sur ${1:0:7}, une nouvelle issue le suit."
  done <<< "$all"
}

# main green again: its notices close, whatever the state of the version.
notices=$(red_notices open) || notices=""
if [ -n "$notices" ]; then
  green=$(as_bot gh api "repos/$repo/commits/main" --jq .sha) && runs=$(main_runs "$green") || runs=""
  if grep -q '^CI|' <<< "$runs" && ! not_green "$runs"; then
    while IFS='|' read -r n _; do
      close_notice "$n" completed "\`main\` est de nouveau vert, sur ${green:0:7}."
    done <<< "$notices"
  fi
fi

latest=$(as_bot gh api --paginate "repos/$repo/tags?per_page=100" --jq '.[].name' |
  grep -E '^v[0-9]+\.[0-9]+\.[0-9]+$' | sort -V | tail -1 || true)
if [ -z "$latest" ]; then
  echo "No vX.Y.Z tag yet: the first one is made by hand."
  exit 0
fi

# Open milestones newer than the latest tag, oldest first: "<vX.Y.Z> <number> <open> <closed> <kind>",
# kind "actions" for a milestone of REX actions (« vX.Y.Z Actions du REX … », #1688), "-" otherwise.
next=$(as_bot gh api --paginate "repos/$repo/milestones?state=open&per_page=100" \
  --jq '.[] | select(.title | test("^v[0-9]+\\.[0-9]+(\\.[0-9]+)?( |$)")) |
        "\(.title | split(" ")[0]) \(.number) \(.open_issues) \(.closed_issues) \(if (.title | test(" Actions du REX ")) then "actions" else "-" end)"' |
  while read -r v number open closed kind; do
    [[ $v =~ ^v[0-9]+\.[0-9]+$ ]] && v="$v.0"
    if [ "$(printf '%s\n%s\n' "$latest" "$v" | sort -V | tail -1)" != "$latest" ]; then
      echo "$v $number $open $closed $kind"
    fi
  done | sort -V | head -1)
if [ -z "$next" ]; then
  echo "No milestone after $latest."
  exit 0
fi
read -r tag number open closed kind <<< "$next"
version=$tag
# The issues a failed pass files in the milestone (ci/preprod/regression-report.sh) do not hold the
# pass back: only the next green pass closes them, and that pass waits for an empty milestone, so
# each waited for the other until the owner closed one by hand (#1684). They still hold the go.
regressions=""
if [ "$open" != 0 ]; then
  regressions=$(as_bot gh api --paginate "repos/$repo/issues?milestone=$number&state=open&per_page=100" \
    --jq '.[] | select(.body // "" | contains("<!-- preprod-regression:")) | .number' | tr '\n' ' ')
  regressions=${regressions% }
  open=$((open - $(wc -w <<< "$regressions")))
fi
if [ "$open" != 0 ] || [ "$closed" = 0 ]; then
  echo "$version: $open open issue(s), $closed closed: not finished."
  exit 0
fi

head=$(as_bot gh api "repos/$repo/commits/main" --jq .sha)
sha=$head
passed=false

# The full e2e suite against pre-production, once per version (#743). A pass counts when it was
# started after the milestone's last issue closed: its commit then holds the whole version. The tag
# goes on THAT commit, even when main has moved on since (#967): agents keep merging the next
# version, and waiting for a green pass on main's newest commit could last forever.
# The issue a failed pass files in the milestone (ci/preprod/regression-report.sh) does not count:
# its fix closes it after that pass, which would drop the pass and run the full suite again instead
# of only the failed tests (#1527).
# Each line "<closed_at>|<number>|<merged_at>|<break-check>", merged_at for a merged PR (agents' PRs
# take their issue's milestone, lib.sh), then "true" for the version's break check.
closed_list=$(as_bot gh api --paginate "repos/$repo/issues?milestone=$number&state=closed&per_page=100" \
  --jq '.[] | select(.body // "" | contains("<!-- preprod-regression:") | not)
    | "\(.closed_at)|\(.number)|\(.pull_request.merged_at // "")|\(any(.labels[]?; .name == "break-check"))"')
last_close=$(cut -d'|' -f1 <<< "$closed_list" | sort | tail -1)
# Right after the sweep merged the version's last PR, the milestone's counters already said
# « finished » while its list of closed issues was still empty: an empty last_close let every pass
# count, and v0.47.1 was tagged on a 13 Dec partial pass, 78 commits behind main (#1719).
if [ -z "$last_close" ]; then
  echo "$version: the milestone counts $closed closed issue(s), but none is listed yet: no pass, no go, no tag before the next sweep."
  exit 0
fi
# The version's last merged PR: the commit tagged must hold it (#1719).
last_pr=$(awk -F'|' '$3 != "" { print $3 "|" $2 }' <<< "$closed_list" | sort | tail -1 | cut -d'|' -f2)
passes=$(as_bot gh api "repos/$repo/actions/workflows/preprod.yml/runs?event=workflow_dispatch&branch=main&per_page=20" \
  --jq '.workflow_runs[] | select(.display_title | startswith("Pre-production e2e"))
    | "\(.created_at)|\(.status)|\(.conclusion)|\(.head_sha)|\(.display_title)|\(.id)|\(.updated_at)"' |
  awk -F'|' -v after="$last_close" '$1 > after')
# A pass that stopped before any test because the pre-production database was starved
# (ci/preprod/db-probe.sh, #2084: its « preprod-db-slow » annotation) tested nothing: it does not
# count, neither as a failure nor as the base of a partial pass. Another pass starts once the newest
# one ended DB_SLOW_COOLDOWN seconds ago (1800), to let the database's disk budget come back.
# An unreadable annotation: the pass counts, as before.
db_slow_pass() {
  local job
  for job in $(as_bot gh api "repos/$repo/actions/runs/$1/jobs" --jq '.jobs[].id' 2>/dev/null); do
    as_bot gh api "repos/$repo/check-runs/$job/annotations" --jq '.[].title' 2>/dev/null |
      grep -qx 'preprod-db-slow' && return 0
  done
  return 1
}
slow_ids=" "
while IFS='|' read -r _ _ conclusion _ _ id _; do
  if [ "$conclusion" = failure ] && db_slow_pass "$id"; then slow_ids+="$id "; fi
done <<< "$passes"
if [ "$slow_ids" != " " ]; then
  IFS='|' read -r _ _ _ _ _ newest_id newest_end <<< "$(head -1 <<< "$passes")"
  if [[ "$slow_ids" == *" $newest_id "* ]]; then
    since=$(($(date -u -d "${RELEASE_NOW:-now}" +%s) - $(date -u -d "$newest_end" +%s 2>/dev/null || echo 0)))
    if [ "$since" -lt "${DB_SLOW_COOLDOWN:-1800}" ]; then
      echo "$version is finished, but the pre-production database was starved during the last e2e pass (run $newest_id, no test ran): next pass in $(((${DB_SLOW_COOLDOWN:-1800} - since + 59) / 60)) min at most."
      exit 0
    fi
  fi
  echo "Not counted, the pre-production database was starved (no test ran): e2e pass(es)$slow_ids"
  passes=$(awk -F'|' -v ids="$slow_ids" 'index(ids, " " $6 " ") == 0' <<< "$passes")
fi
# A partial pass (only the failed tests, #1396) that is green on the very commit of the failed full
# pass says the test is flaky, not fixed: it does not count, no tag, a fix is needed.
flaky=$(awk -F'|' '$5 ~ /partiel/ && $3 == "success" { p[$4] = 1 } $5 !~ /partiel/ && $3 == "failure" { f[$4] = 1 }
  END { for (s in p) if (s in f) print s }' <<< "$passes" | head -1)
if [ -n "$flaky" ]; then
  echo "::warning::$version: the failed e2e tests passed again on ${flaky:0:7} with no commit since: flaky test, no tag. Fix or remove it."
  passes=$(awk -F'|' -v s="$flaky" '!($4 == s && $5 ~ /partiel/ && $3 == "success")' <<< "$passes")
fi
# The FIRST green pass wins: its commit is the closest to the version, with the least of the next
# version merged since (#969). Without one, the newest pass says whether to wait or start again.
e2e=$(grep '|completed|success|' <<< "$passes" | sort | head -1 || true)
[ -n "$e2e" ] || e2e=$(head -1 <<< "$passes")
IFS='|' read -r _ e2e_status e2e_conclusion e2e_sha e2e_title e2e_id _ <<< "$e2e"
# The newest failed FULL pass: the base of a partial pass, and the full half of its report.
full_failed=$(grep '|completed|failure|' <<< "$passes" | grep -v '|Pre-production e2e partiel|' | sort | tail -1 || true)
full_failed_sha=$(cut -d'|' -f4 <<< "$full_failed")
partial_note=""
[[ "${e2e_title:-}" == *partiel* && "${e2e_conclusion:-}" == success ]] &&
  partial_note="
Passage e2e : complet sur ${full_failed_sha:0:7} (échec), puis partiel sur ${e2e_sha:0:7} (seuls les tests ratés, seuls des fichiers \`e2e/\` ont changé)."
if [ -n "$e2e" ]; then
  if [ "$e2e_status" != completed ]; then
    echo "$version is finished, the full e2e suite against pre-production is running on ${e2e_sha:0:7}."
    exit 0
  fi
  if [ "$e2e_conclusion" = success ]; then
    sha=$e2e_sha
    passed=true
  elif [ "$e2e_sha" = "$head" ]; then
    # No automatic retry (AGENTS.md): the fix merged into main makes a new commit, a new pass.
    echo "::warning::$version is finished, but the full e2e suite against pre-production failed on ${head:0:7}: no tag."
    exit 0
  fi
fi

if [ "$passed" = false ]; then
  runs=$(main_runs "$head")
  if [ -z "$runs" ] || ! grep -q '^CI|' <<< "$runs"; then
    echo "$version is finished, but main's CI has not run yet on ${head:0:7}."
    exit 0
  fi
  if grep -q '^Pre-production|completed|' <<< "$runs" &&
    ! grep -q '^Pre-production|completed|\(success\|skipped\|neutral\)$' <<< "$runs"; then
    echo "::warning::$version is finished, but the pre-production deploy of ${head:0:7} failed: no tag."
    echo "$runs"
    tell_red_main "$head" "$runs"
    exit 0
  fi
  if not_green "$runs"; then
    if all_finished "$runs"; then
      echo "::warning::$version is finished, but main is red on ${head:0:7}: no tag."
      tell_red_main "$head" "$runs"
    else
      echo "$version is finished, main's runs are still going on ${head:0:7}."
    fi
    echo "$runs"
    exit 0
  fi
  # main is green and no pass holds the whole version yet: start one on main's commit.
  if grep -q '^Pre-production|' <<< "$runs"; then
    # After a failed full pass, when only e2e/ files changed since it, run again only the failed
    # tests (#1396). Any other change, or an unreadable list: the full suite, as before.
    mode=full
    if [ -n "$full_failed_sha" ] && [ "$full_failed_sha" != "$head" ]; then
      changed=$(as_bot gh api --paginate "repos/$repo/compare/$full_failed_sha...$head" \
        --jq '.files[].filename' 2>/dev/null || true)
      mode=$("$here/e2e-rerun-mode.sh" <<< "$changed")
      [ "$mode" = partial ] || mode=full
    fi
    if [ "$mode" = partial ]; then
      echo "$version is finished: starting a partial e2e pass (the failed tests of run $e2e_id) against pre-production on ${head:0:7}."
      # An older preprod.yml without these inputs refuses the dispatch: the full suite then.
      as_owner gh api -X POST "repos/$repo/actions/workflows/preprod.yml/dispatches" \
        -f ref=main -f "inputs[e2e]=true" -f "inputs[failed_run]=$e2e_id" >/dev/null && exit 0
    fi
    echo "$version is finished: starting the full e2e suite against pre-production on ${head:0:7}."
    as_owner gh api -X POST "repos/$repo/actions/workflows/preprod.yml/dispatches" \
      -f ref=main -f "inputs[e2e]=true" >/dev/null
    exit 0
  fi
fi

# A green pass closes its regression issues (regression-report.sh): until then, no go nor tag.
if [ -n "$regressions" ]; then
  echo "$version is finished, but its pre-production regression issue(s) are still open: #${regressions// / #}."
  exit 0
fi

# Whether commit $1 holds the version's last merged PR (#1719); says why not on stdout.
holds_version() {
  [ -n "$last_pr" ] || return 0
  local merge status
  merge=$(as_bot gh api "repos/$repo/pulls/$last_pr" --jq '.merge_commit_sha // ""') || merge=""
  [ -n "$merge" ] && status=$(as_bot gh api "repos/$repo/compare/$merge...$1" --jq .status) || status=""
  case $status in
    identical | ahead) return 0 ;;
  esac
  echo "::warning::$version: ${1:0:7} does not hold #$last_pr, the version's last merged PR (${status:-unreadable}): no go, no tag."
  return 1
}
holds_version "$sha" || exit 0

# One check list for the owners (decision of 12 Nov 2026): the version's criterion, then one box
# per PR of the version that touches the interface.
criterion=$(as_bot gh api "repos/$repo/milestones/$number" --jq '.description // ""')

# The numbers of the PRs merged between the latest tag and commit $1; fails when unreadable.
version_prs() {
  local titles
  titles=$(as_bot gh api "repos/$repo/compare/$latest...$1" --jq '.commits[].commit.message | split("\n")[0]') || return 1
  { grep -oE '\(#[0-9]+\)$' <<< "$titles" || true; } | tr -dc '0-9\n' | sort -un
}

# The PRs merged between the latest tag and commit $1 that touch a path matching $2, one Markdown
# line each, after the bullet $3.
prs_touching() {
  local pr files
  for pr in $(version_prs "$1"); do
    files=$(as_bot gh api --paginate "repos/$repo/pulls/$pr/files?per_page=100" \
      --jq '.[] | .filename, .previous_filename // empty' 2>/dev/null) || continue
    if grep -qE "$2" <<< "$files"; then
      echo "$3 #$pr $(as_bot gh api "repos/$repo/pulls/$pr" --jq .title)"
    fi
  done
}
boxes=$(prs_touching "$sha" '^src/(app|components)/' '- [ ]')

# The issues of defects seen by the security reviews of the version's PRs (security-review.sh) that
# its break check's report does not cite, one Markdown box each: the PR that fixes a flaw of the
# break check is reviewed after it closed, and nobody replayed those (#3206). Anyone can comment on a
# public repository: the report is what the Claude app or an owner wrote, or the summary that
# after-agent.sh publishes for Claude. The chain's other comments quote the issue: they are not the
# report. Fails when unreadable.
uncited_defects() { # $1 commit
  local prs filed check report="" issue pr state
  prs=$(version_prs "$1") || return 1
  filed=$(as_bot gh api --paginate "repos/$repo/issues?state=all&labels=bug&per_page=100" \
    --jq '.[] | select(.user.login == "github-actions[bot]") | . as $issue | .title
      | capture("^Defects outside security seen by the review of #(?<pr>[0-9]+)")
      | "\($issue.number)|\(.pr)|\($issue.state)"') || return 1
  for check in $(awk -F'|' '$4 == "true" { print $2 }' <<< "$closed_list"); do
    report+=$(as_bot gh api --paginate "repos/$repo/issues/$check/comments" | jq -r --arg owners "$OWNERS" '
      .[] | .user.login as $who | (.body // "")
      | select($who == "claude[bot]" or any($owners | splits(" +"); . != "" and . == $who)
        or ($who == "github-actions[bot]" and startswith("Résumé de **Claude** (")))')$'\n' || return 1
  done
  while IFS='|' read -r issue pr state; do
    [ -n "$issue" ] && grep -qx "$pr" <<< "$prs" || continue
    grep -qE "#$issue([^0-9]|\$)" <<< "$report" && continue
    [ "$state" = open ] && state=ouverte || state=fermée
    echo "- [ ] #$issue (relecture de #$pr, $state)"
  done <<< "$filed"
}

# Whether what the production serves changed between the latest tag and commit $1 (#2294):
# dependencies, Next.js and Vercel config included (#2721), TypeScript config and Node version
# too (#2737): the list of e2e-rerun-mode.sh without the tests' config. When in doubt, it did:
# an unreadable list, or one of 300 files, where GitHub cuts it.
app_re='^(src/|supabase/|public/|package\.json$|package-lock\.json$|next\.config\.ts$|tsconfig\.json$|vercel\.json$|\.nvmrc$)'
app_changed() {
  local files
  files=$(as_bot gh api "repos/$repo/compare/$latest...$1" \
    --jq '.files[] | .filename, .previous_filename // empty' 2>/dev/null) || return 0
  [ "$(wc -l <<< "$files")" -ge 300 ] || grep -qE "$app_re" <<< "$files"
}

# The owner's go (decision of 22 Nov 2026, replaces the one of 13 Nov): a finished version waits in
# pre-production. An issue « Go prod vX.Y.Z » lists what to check there; closing it as completed is
# the go, closing it as not planned keeps the version out of production. Its marker holds the
# commit of the green pass, the one that is tagged.
marker="<!-- release-go:$tag -->"
go_ahead_re='^[[:space:]]*go prod[[:space:]]*:[[:space:]]*donn'
go=$(as_bot gh api --paginate "repos/$repo/issues?state=all&labels=release-go&per_page=100" \
  --jq ".[] | select(.body // \"\" | contains(\"$marker\"))
    | \"\(.number)|\(.state)|\(.state_reason)|\((.body | capture(\"release-sha:(?<s>[^ >]+)\").s) // \"\")\"" |
  head -1 || true)
if [ -z "$go" ]; then
  # The production has no players yet (owner's decision of 30 Nov 2026, #1358): while an issue of
  # the launch checklist is open, every go reminds the owner of it.
  launch=$(as_bot gh api "repos/$repo/issues?state=open&labels=launch-checklist&per_page=100" \
    --jq '[.[] | "#\(.number)"] | join(", ")' 2>/dev/null || true)
  launch_note=""
  [ -n "$launch" ] && launch_note="
⚠️ **Avant d'ouvrir la prod aux joueurs** : $launch reste ouverte (sécurité et conformité). Ce go met la version en prod, il ne vaut pas lancement.
"
  defects=$(uncited_defects "$sha") ||
    defects="- liste illisible : cherche les issues « Defects outside security » des PR de la version"
  created=$(as_bot gh issue create -R "$repo" --label needs-human --label release-go --title "Go prod $tag" \
    --body "$mention_owners $tag est prête en préprod (https://french-track-preprod.vercel.app) : suite e2e verte sur ${sha:0:7}.$partial_note

**Critère de la version**
$criterion

**Écrans à regarder en préprod** (téléphone, clair et sombre)
${boxes:-- aucun}

**Défauts vus par les relectures, absents du bilan du \`break-check\`** (à rejouer ou à classer avant le go)
${defects:-- aucun défaut}

- **Go** : ferme cette issue (« Close as completed ») : tag $tag sur ${sha:0:7}, puis migrations et déploiement en prod.
- **Pas maintenant** : laisse-la ouverte. Une case qui ne va pas : ouvre une issue de correction ; la version attendra.
- **Jamais** : ferme-la comme « not planned ».
$launch_note
$marker
<!-- release-sha:$sha -->")
  [[ "${created##*/}" =~ ^[0-9]+$ ]] && ring "${created##*/}" "$tag est prête en préprod, elle attend le go."
  echo "$version is ready in pre-production on ${sha:0:7}: waiting for the owner's go."
  # A go given ahead is taken at once (below), not at the next sweep.
  grep -qiE "$go_ahead_re" <<< "$criterion" || exit 0
  # The issue just created, by the number gh returned: the issues list can lag a few seconds behind
  # a creation, and a lookup there missed it for v0.37, which then waited for the owner (#1387).
  go_number=${created##*/}
  [[ "$go_number" =~ ^[0-9]+$ ]] || exit 0
  go="$go_number|open||$sha"
fi
IFS='|' read -r go_number go_state go_reason go_sha <<< "$go"
closed_ahead=false # true once this very run closes the issue on a go given ahead
# A go given ahead (owner's decision of 22 Nov 2026 for v0.25 and v0.26): a line « Go prod :
# donné » in the milestone's description closes the issue as completed once the e2e pass is green.
# An agent writes that line for a tooling milestone; main may already hold app changes of the next
# version (v0.63.2 shipped #2283 of v0.64 that way, #2294). The go then waits for the owner, unless
# the owner gave it for the app too: « Go prod : donné par le propriétaire ».
if [ "$go_state" = open ] && grep -qiE "$go_ahead_re" <<< "$criterion"; then
  if grep -qiE "${go_ahead_re}[^[:space:]]*[[:space:]]+par[[:space:]]+le[[:space:]]+propri" <<< "$criterion" ||
    ! app_changed "$go_sha"; then
    comment as_bot "$go_number" "Go donné d'avance dans la description du milestone (« Go prod : donné ») : tag $tag sur ${go_sha:0:7}."
    as_owner gh api -X PATCH "repos/$repo/issues/$go_number" -f state=closed -f state_reason=completed >/dev/null
    go_state=closed go_reason=completed closed_ahead=true
  else
    # Said once; unreadable comments: at the next sweep.
    unused_marker="<!-- agents:go-ahead-unused -->"
    if said=$(comments_of "$go_number") && [[ "$said" != *"$unused_marker"* ]]; then
      app_prs=$(prs_touching "$go_sha" "$app_re" -)
      comment as_bot "$go_number" "$mention_owners Go donné d'avance non utilisé : entre $latest et ${go_sha:0:7}, des fichiers de l'app ont changé (\`src/\`, \`supabase/\`, \`public/\`, \`next.config.ts\`, \`package.json\`, \`package-lock.json\`, \`tsconfig.json\`, \`vercel.json\` ou \`.nvmrc\`), ou leur liste est illisible. Rien ne part en prod sans ton accord.

PR concernées :
${app_prs:-- aucune trouvée : à vérifier dans https://github.com/$repo/compare/$latest...$go_sha}

Pour mettre $tag en prod avec ces changements, ferme cette issue (« Close as completed »).
$unused_marker"
    fi
  fi
fi
if [ "$go_state" = open ]; then
  echo "$version waits for the owner's go (#$go_number)."
  exit 0
fi
if [ "$go_reason" != completed ]; then
  echo "$version: go refused (#$go_number closed as $go_reason). No tag."
  exit 0
fi
# Only an owner's own closing is a go (#2722): an agent may close issues, and « Closes #n » in a
# merged PR or a commit closes one in the name of whoever merges. Only GraphQL names that « closer »
# (the REST event leaves its commit_id empty for a PR). A go given ahead is closed with AGENTS_PAT,
# an owner's login (lib.sh); closed by this very run, its event may not be listed yet: not asked.
if [ "$closed_ahead" = false ]; then
  # shellcheck disable=SC2016 # GraphQL variables
  closing=$(as_bot gh api graphql -f owner="${repo%%/*}" -f name="${repo#*/}" -F number="$go_number" \
    -f query='query($owner: String!, $name: String!, $number: Int!) {
      repository(owner: $owner, name: $name) { issue(number: $number) {
        timelineItems(last: 1, itemTypes: [CLOSED_EVENT]) { nodes { ... on ClosedEvent {
          id stateReason actor { login } closer { __typename }
        } } }
      } }
    }' --jq '.data.repository.issue.timelineItems.nodes[]
      | "\(.id)|\(.stateReason)|\(.actor.login // "")|\(.closer.__typename // "")"') || closing=""
  if [ -z "$closing" ]; then
    echo "::warning::$version: cannot read who closed #$go_number: no tag before the next sweep."
    exit 0
  fi
  IFS='|' read -r closing_id closing_reason closing_login closer <<< "$closing"
  not_go=""
  if [ -n "$closer" ]; then
    not_go="elle a été fermée par la fusion d'une PR ou par un commit"
  elif [ -z "$closing_login" ] || ! is_owner "$closing_login"; then
    not_go="elle a été fermée par \`${closing_login:-un compte inconnu}\`, qui n'est pas un propriétaire"
  elif [ "$closing_reason" != COMPLETED ]; then
    not_go="sa raison de fermeture a changé après coup"
  fi
  if [ -n "$not_go" ]; then
    echo "::warning::$version: the closing of #$go_number (${closing_login:-unknown}${closer:+, $closer}) is not the owner's go: no tag."
    # Said once per closing; unreadable comments: at the next sweep.
    not_go_marker="<!-- agents:go-not-owner $closing_id -->"
    if said=$(comments_of "$go_number") && [[ "$said" != *"$not_go_marker"* ]]; then
      comment as_bot "$go_number" "$mention_owners Cette fermeture ne vaut pas go : $not_go. $tag ne part pas en prod.

Pour donner le go, rouvre cette issue, puis ferme-la toi-même (« Close as completed »). Pour garder $tag hors de la prod, ferme-la comme « not planned ».
$not_go_marker"
    fi
    exit 0
  fi
fi
sha=$go_sha
[ -n "$sha" ] || { echo "::warning::#$go_number has no commit marker: no tag."; exit 0; }
holds_version "$sha" || exit 0
# A tag applies the production migrations, then deploys. While the Vercel team is paused (spend
# limit reached, for instance) that deploy fails: the database would be ahead of the site. The go
# is kept, the first sweep after the pause tags. Production and pre-production share the team, so
# the pause.
if curl -sS -i --max-time 20 https://french-track-preprod.vercel.app/ 2>/dev/null |
  grep -c DEPLOYMENT_PAUSED >/dev/null; then
  echo "::warning::$version has its go, but the Vercel team is paused (DEPLOYMENT_PAUSED): no tag until it answers again."
  exit 0
fi

echo "Tagging $tag on ${sha:0:7} (go in #$go_number)"
message="$tag

$(as_bot gh api "repos/$repo/compare/$latest...$sha" --jq '.commits[].commit.message | split("\n")[0]' |
  { grep -v '^Merge ' || true; } | sed 's/^/- /')" # none when the previous tag is on this commit
object=$(as_owner gh api -X POST "repos/$repo/git/tags" -f "tag=$tag" -f "message=$message" \
  -f "object=$sha" -f type=commit --jq .sha)
as_owner gh api -X POST "repos/$repo/git/refs" -f "ref=refs/tags/$tag" -f "sha=${object:-$sha}" >/dev/null
as_owner gh api -X POST "repos/$repo/releases" -f "tag_name=$tag" -f "name=$tag" \
  -F generate_release_notes=true >/dev/null
as_bot gh api -X PATCH "repos/$repo/milestones/$number" -f state=closed >/dev/null
echo "$tag tagged: the deployment runs in migrations.yml."

# The incidents of an actions milestone (#1697), one French phrase each, comma separated; empty
# when none. Fails when a trace cannot be read. A red e2e pass is seen by its regression issue
# (ci/preprod/regression-report.sh) or by a failed pass; a PR sent back to Claude and a quota cut by
# the markers merge-sweep.sh and after-agent.sh comment. Comments are those since the previous
# tag's commit: they may hold the next version's, which only keeps a REX, never drops one.
# Each read ends with "|| return 1": set -e does not apply in a function called before "||".
rex_incidents() {
  local regressions since markers found=()
  regressions=$(as_bot gh api --paginate "repos/$repo/issues?milestone=$number&state=closed&per_page=100" \
    --jq '.[] | select(.body // "" | contains("<!-- preprod-regression:")) | .number') || return 1
  { [ -n "$regressions" ] || grep -q '|completed|failure|' <<< "$passes"; } &&
    found+=("passage e2e rouge en préprod")
  since=$(as_bot gh api "repos/$repo/commits/$latest" --jq '.commit.committer.date') || return 1
  [ -n "$since" ] || return 1
  markers=$(as_bot gh api --paginate "repos/$repo/issues/comments?since=$since&per_page=100" \
    --jq '.[].body // "" | scan("<!-- agents:(?:fix|conflict|migration|quota) ")') || return 1
  grep -qE 'agents:(fix|conflict|migration)' <<< "$markers" && found+=("PR renvoyée à Claude")
  grep -q 'agents:quota' <<< "$markers" && found+=("coupure de quota")
  local IFS=, list
  list="${found[*]}"
  echo "${list//,/, }"
}

# A REX of the version once it is tagged (owner's decision of 13 Dec 2026), so that the next
# milestone does not repeat its mistakes: an issue started on Claude right away (agent:claude as an
# owner), no milestone, Sonnet (docs, p3). Its PR adds docs/rex/$tag.md.
# Its actions that change the chain or a rule go into a patch milestone « vX.Y.Z+1 Actions du REX
# vX.Y.Z » (owner's decision of 14 Dec 2026, #1635): without a milestone they slept, the chain
# only works on the current one. The first patch number no milestone holds yet, open or closed.
IFS=. read -r major minor patch <<< "${tag#v}"
titles=$(as_bot gh api --paginate "repos/$repo/milestones?state=all&per_page=100" --jq '.[].title' 2>/dev/null || true)
patch=$((patch + 1))
while grep -qE "^v$major\.$minor\.$patch( |\$)" <<< "$titles"; do patch=$((patch + 1)); done
actions="v$major.$minor.$patch Actions du REX $tag"
# The REX of an actions milestone is short, and opens a new actions milestone only for an incident
# of its own changes or one that blocks the chain (owner's decision of 15 Dec 2026, #1688): an old
# flaw of the chain met on the way (#1680, #1684) would otherwise chain milestones without end.
rex_title="REX $tag"
rex_short=""
if [ "$kind" = actions ]; then
  # No REX when it would serve nothing (owner's decision of 15 Dec 2026, #1697): an actions
  # milestone with no incident is tagged without one. Unreadable traces keep the REX.
  incidents=$(rex_incidents) || incidents="traces illisibles"
  if [ -z "$incidents" ]; then
    echo "No REX for $tag: an actions milestone without incident (no red e2e pass, no PR sent back to Claude, no quota cut)."
    exit 0
  fi
  rex_title="REX $tag (jalon d'actions)"
  rex_short="

REX d'un jalon d'actions (décision du propriétaire du 15 déc. 2026, #1688) : il est court : pour chaque erreur, ce qui s'est passé et la cause vérifiée, sans récit. Le milestone correctif \`$actions\` ne s'ouvre que si l'incident vient des changements de ce jalon, ou s'il bloque la chaîne. Un défaut ancien de la chaîne, rencontré en chemin, devient une issue \`p2\`, sans milestone : l'agent de \`milestone-plan\` la place dans une version suivante. Les issues déjà ouvertes ne changent pas.

Incidents relevés : $incidents."
fi
rex=""
as_bot gh api "repos/$repo/contents/docs/rex/$tag.md" >/dev/null 2>&1 ||
  rex=$(as_bot gh issue create -R "$repo" --label docs --label p3 --title "$rex_title" \
  --body "<!-- rex:$tag -->Retour d'expérience de $tag (milestone « $version »), décision du propriétaire du 13 déc. 2026 (AGENTS.md, « REX after the tag »).

Écris \`docs/rex/$tag.md\` (modèle : \`docs/rex/README.md\`) à partir des faits du milestone, sans les supposer :
- les passages e2e de préprod et leurs échecs (issues « Préprod : les tests e2e échouent ») ;
- les PR renvoyées à Claude (CI rouge, conflit), en attente de réponse ou fermées sans fusion ;
- les coupures de quota (\`agent:waiting-quota\`) et les modèles utilisés ;
- le temps entre la fermeture de la dernière issue et le tag.

Pour chaque erreur : ce qui s'est passé, la cause vérifiée, l'action pour ne pas la refaire.$rex_short

Une action qui change la chaîne ou une règle devient une issue \`p2\`, citée dans le REX, du milestone correctif \`$actions\` (décision du propriétaire du 14 déc. 2026) : la chaîne le traite avant la version suivante. Crée ce milestone s'il n'existe pas (\`gh api repos/$repo/milestones -f title=…\`), avec pour description son critère « It works when… », et sans issues de pilotage (\`milestone-plan\`, \`refactor-check\`, \`break-check\`, \`docs-check\`) : les actions sont petites. Sans action de ce genre, pas de milestone.

Go d'avance : si aucune de ces actions ne touche \`src/\`, \`supabase/\`, \`public/\`, \`next.config.ts\`, \`package.json\`, \`package-lock.json\`, \`tsconfig.json\`, \`vercel.json\` ni \`.nvmrc\` (outillage, tests, docs : rien ne change pour les joueurs), ajoute la ligne « Go prod : donné » à la description du milestone, telle quelle (la forme « donné par le propriétaire » est réservée au propriétaire). Si une action touche l'un d'eux, pas de go d'avance : l'issue « Go prod » habituelle." || true)
if [ -n "$rex" ]; then
  as_owner gh issue edit "${rex##*/}" -R "$repo" --add-label agent:claude >/dev/null || true
fi
