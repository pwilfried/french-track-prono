# shellcheck shell=bash
# shellcheck disable=SC2034  # variables used by the scripts that source this file
# Helpers shared by ci/agents/*.sh. Env: GITHUB_REPOSITORY, BOT_TOKEN (the workflow's
# github.token) and PAT_TOKEN (the AGENTS_PAT secret, or github.token when it is absent);
# both empty: gh's own login (local tests, with DRY_RUN=1).
#   as_bot:   bookkeeping and messages that must notify the owners (github-actions is not one);
#   as_owner: actions that must start other workflows (a github.token action never does).
repo=$GITHUB_REPOSITORY
# The people the agents answer to: the repository variable AGENTS_OWNER, logins separated by
# spaces (the repository owner when unset). Only they start an agent. The AGENTS_PAT's login
# must be one of them: the chain starts the next issue with it.
OWNERS=${AGENTS_OWNER:-${GITHUB_REPOSITORY_OWNER:-${repo%%/*}}}
OWNER=${OWNERS%% *}
mention_owners=$(sed -E 's/(^| +)/\1@/g' <<< "$OWNERS")
is_owner() { [[ " $OWNERS " == *" $1 "* ]]; }
run_url="${GITHUB_SERVER_URL:-https://github.com}/$repo/actions/runs/${GITHUB_RUN_ID:-0}"
# File of $RUNNER_TEMP where open-pr.sh leaves "<base>...<branch>" when GitHub kept it from opening
# the PR, for after-agent.sh, a later step of the same job (#2261).
no_pr_marker=agents-no-pr
# Messages Claude Code prints when the plan has no usage left.
quota_re='usage limit|rate.?limit|limit reached|hit your .*limit|quota|credit balance|too many requests|(^|[^0-9])429([^0-9]|$)|resets? (at|in)|try again (later|in)|out of (credits|usage)'

# DRY_RUN=1: writes (merges, comments, labels) are printed instead of done.
is_write() { [[ " $* " =~ " "(-X|merge|create|edit|comment|rerun)" " || " $* " == *" -f body="* ]]; }
as_bot() { if [ -n "${DRY_RUN:-}" ] && is_write "$@"; then echo "DRY bot: $*" >&2; else env ${BOT_TOKEN:+"GH_TOKEN=$BOT_TOKEN"} "$@"; fi; }
as_owner() { if [ -n "${DRY_RUN:-}" ] && is_write "$@"; then echo "DRY owner: $*" >&2; else env ${PAT_TOKEN:+"GH_TOKEN=$PAT_TOKEN"} "$@"; fi; }
has_pat() { [ "$PAT_TOKEN" != "$BOT_TOKEN" ]; }

retry_pause=${AGENTS_RETRY_PAUSE:-30} # seconds between two tries
# Runs "$@" until it succeeds, 4 times at most. set -e does not apply inside "$@": it returns its
# failures itself.
retry() {
  local try
  for try in 1 2 3 4; do
    "$@" && return 0
    [ "$try" -eq 4 ] && return 1
    echo "GitHub failed (try $try of 4): trying again in ${retry_pause}s." >&2
    sleep "$retry_pause"
  done
}

# Labels and comments through the issues API work for issues and PRs alike.
labels_of() { as_bot gh api "repos/$repo/issues/$1" --jq '[.labels[].name] | join(",")'; }
has_label() { [[ ",$(labels_of "$1")," == *",$2,"* ]]; }
add_label() { as_bot gh api -X POST "repos/$repo/issues/$1/labels" -f "labels[]=$2" >/dev/null; }
remove_label() { as_bot gh api -X DELETE "repos/$repo/issues/$1/labels/$2" >/dev/null 2>&1 || true; }
comment() { local who=$1 n=$2 body=$3; "$who" gh api "repos/$repo/issues/$n/comments" -f "body=$body" >/dev/null; }
comments_of() { as_bot gh api --paginate "repos/$repo/issues/$1/comments" --jq '.[].body'; }

# An agent's text (on stdin), quoted: without mentions nor hidden markers, which would be read
# as the chain's own. A space takes their place, or « <!-@- » would become a marker.
quoted() { jq -Rrs 'gsub("@|<!--|-->"; " ") | .[0:20000] | rtrimstr("\n") | split("\n") | map("> " + .) | join("\n")'; }

# A text (on stdin) without GitHub tokens nor Anthropic keys: the repository is public.
without_tokens() { sed -E 's/(gh[pousr]_|github_pat_|sk-ant-)[A-Za-z0-9_.-]{11,}/[REDACTED]/g'; }

# The Claude model for an issue or PR from its labels (comma-separated), to spare the weekly
# usage (#1012): Opus where a mistake costs (p1, p2, database, scoring, a milestone plan, the
# adversarial break-check, or the owner's model:opus), Sonnet for the rest (p3, refactor-check,
# docs-check).
model_for() {
  case ",$1," in
    *,p1,* | *,p2,* | *,zone:db,* | *,c:scoring,* | *,milestone-plan,* | *,break-check,* | *,model:opus,*) echo claude-opus-5-6 ;;
    *) echo claude-sonnet-5-6 ;;
  esac
}

# The hidden marker of a security review request (#1360, security-review.sh), then the diff's id.
security_review_mark='<!-- agents:security-review diff='
# The model of a security review, from the PR's labels: Sonnet, to spare the weekly usage, Opus for p1.
review_model_for() { case ",$1," in *,p1,*) echo claude-opus-5-6 ;; *) echo claude-sonnet-5-6 ;; esac; }

# A failed check that is the tool's fault, not the code's (#1012): GitHub or the npm registry
# down, the network cut, the runner lost, or a port of the runner already taken when local
# Supabase starts (#2288). Rerunning the job fixes it; Claude would not.
infra_re='The requested URL returned error: 5[0-9][0-9]|code (ECONNRESET|ETIMEDOUT|EAI_AGAIN)|runner has received a shutdown signal|lost communication with the server|HTTP 50[234]: |Bad Gateway|Service Unavailable|failed to bind host port|address already in use'
# The local auth server that did not answer in time during the e2e tests (#3380), as the app logs it
# (src/infra/supabase/limited-fetch.ts). Apart from infra_re: searched in the whole log, not its end.
auth_timeout_re='\[WebServer\] supabase request failed: 504 /auth/v1/'

# The open "vX.Y …" milestones that hold issues, oldest first, one line "<title>\t<open issues>".
# A tagged milestone is closed by release.sh: the first line is the version to tag next (#1062).
open_milestones() {
  as_bot gh api --paginate "repos/$repo/milestones?state=open&per_page=100" \
    --jq '.[] | select(.title | test("^v[0-9]")) | select(.open_issues + .closed_issues > 0)
      | "\(.title)\t\(.open_issues)"' | sort -V || true
}

# The issues that PR bodies (on stdin) close with "Closes/Fixes/Resolves #n", one number per line.
closed_by() { grep -oiE '(close[sd]?|fix(e[sd])?|resolve[sd]?) #[0-9]+' | grep -oE '[0-9]+' | sort -u || true; }

# The issues an open PR works on (on stdin): those it closes, and those it is only "Part of" because
# the agent left work undone (#1577). Either way the issue holds no new agent while the PR is open.
handled_by() { grep -oiE '(close[sd]?|fix(e[sd])?|resolve[sd]?|part of) #[0-9]+' | grep -oE '[0-9]+' | sort -u || true; }

# True when an agent's final message (on stdin) says part of the issue is not done (#1577): a
# « RESTE À FAIRE : » line (AGENTS.md), or a « Pas (encore) fait : » one (see left_lines).
# Not an unticked box: a break-check report lists its attacks as boxes. Not inline code either: a
# summary that quotes the rule, `RESTE À FAIRE`, has nothing left to do (#1653).
# shellcheck disable=SC2016 # literal backticks
without_code() { sed -E 's/`[^`]*`//g'; }
# The lines of a summary (on stdin) that announce work left (#1686): those that start, after a
# bullet, box or bold, with « RESTE À FAIRE » or « Pas (encore) fait », and « label : pas fait »
# when that « : pas fait » stands outside quotes. Not a sentence that only cites the rule
# (« Le premier vérifie qu'avec « RESTE À FAIRE : … » », « sous la forme « étiquette : pas fait » »),
# nor « je n'ai pas fait tourner … ».
# $1 = pr for a run on a PR (red CI, conflict, review): only « RESTE À FAIRE » counts there. Its
# « Pas fait » speaks of what it was asked, or of another matter, not of the issue's work (#3178).
line_start='^[[:space:]>]*([-*+]|[0-9]+[.)])?[[:space:]]*(\[[ xX]\])?[[:space:]]*(\*\*|__)?[[:space:]]*'
rest_start="${line_start}reste (à|À|a) faire"
left_start="${line_start}(reste (à|À|a) faire|pas (encore )?fait)"
left_label=':[[:space:]]*(\*\*|__)?pas (encore )?fait([^[:alpha:]]|$)'
# How many of the characters $1 the text on stdin holds.
count_of() { grep -o "$1" | wc -l; }
# True when the end of the text on stdin sits inside quotes: more « than », “ than ”, or an odd "
inside_quotes() {
  local text; text=$(cat)
  [ "$(count_of '«' <<< "$text")" -gt "$(count_of '»' <<< "$text")" ] ||
    [ "$(count_of '“' <<< "$text")" -gt "$(count_of '”' <<< "$text")" ] ||
    [ $(($(count_of '"' <<< "$text") % 2)) -eq 1 ]
}
left_lines() {
  local line
  if [ "${1:-issue}" = pr ]; then
    without_code | grep -iE "$rest_start" || true
    return
  fi
  while IFS= read -r line; do
    if grep -qiE "$left_start" <<< "$line" ||
      ! sed -E "s/$left_label.*//I" <<< "$line" | inside_quotes; then
      printf '%s\n' "$line"
    fi
  done < <(without_code | grep -iE "$left_start|$left_label" || true)
}
# A « RESTE À FAIRE » / « pas fait » line is not work left when each of its sentences only says
# (#1795): nothing (« rien », « aucun », « néant ») ; the screenshots (#1672: the ui-shots workflow
# takes them on every PR, so a line that speaks of captures, 390 px, clair et sombre, does not
# count) ; or tests that the CI runs (a sentence that names both the tests and the CI).
filler_words='d|l|n|j|qu|en|et|ou|de|des|du|les|la|le|à|À|a|au|aux|and|in|of|on|the|by|par|sur|ici|que|qui|ne|y|est|sont|moi|non|pr|reste|faire|pas|encore|fait|faite|faits|faites|après|after|not|yet|done|left'
nothing_words='rien|aucun|aucune|néant|neant|nothing|none'
screenshot_words='captures?|screenshots?|écrans?|ecrans?|[0-9]+(px)?|px|mobile|desktop|clair|sombre|mode|thèmes?|themes?|light|dark|ui|shots|produites?|fournit|fournissent|fournies|prises?'
ci_test_words='tests?|storybook|e2e|pgtap|vitest|playwright|bout|ci|ont|tourné|tournent|tourne|lancés?|lance|lancent|passe|passent|run|runs|ran'
# True when every word of the sentence (on stdin) is one of the words in $1.
only_words() {
  ! sed -E "s/[’«»—–…]/ /g; s/[[:space:][:punct:]]+/\n/g" | grep -viE "^($1)?\$" | grep -q .
}
# True when a sentence (on stdin) leaves no work; $1 is its whole line, for the screenshots.
sentence_not_work() {
  local sentence; sentence=$(cat)
  [ -n "${sentence//[[:space:][:punct:]]/}" ] || return 0
  if grep -qiE '(^|[^[:alnum:]])(rien|aucune?|n[ée]ant|nothing|none)([^[:alnum:]]|$)' <<< "$sentence" &&
    only_words "$filler_words|$nothing_words" <<< "$sentence"; then return 0; fi
  if grep -qiE 'captur|screenshot' <<< "$1" && only_words "$filler_words|$screenshot_words" <<< "$sentence"; then
    return 0
  fi
  grep -qiE '(^|[^[:alnum:]])tests?([^[:alnum:]]|$)' <<< "$sentence" &&
    grep -qiE '(^|[^[:alnum:]])ci([^[:alnum:]]|$)' <<< "$sentence" &&
    only_words "$filler_words|$ci_test_words" <<< "$sentence"
}
not_work() {
  local line sentence; line=$(cat)
  while IFS= read -r sentence; do
    sentence_not_work "$line" <<< "$sentence" || return 1
  done < <(sed -E 's/(\.|;|!|\?|…)+([[:space:]]|$)/\n/g' <<< "$line")
}
# The lines of a summary (on stdin) that count as work left, inline code left out ($1: see left_lines).
unfinished_lines() {
  local line
  while IFS= read -r line; do
    not_work <<< "$line" || printf '%s\n' "$line"
  done < <(left_lines "$@")
}
unfinished() { [ -n "$(unfinished_lines "$@")" ]; }

# A PR body (on stdin) that no longer closes its issue: "Closes #n" becomes "Part of #n" (#1577).
part_of_body() { sed -E 's/(^|[^[:alnum:]])([Cc]loses|[Ff]ixes|[Rr]esolves) #([0-9]+)/\1Part of #\3/g'; }

# True when Claude ran out of its plan in the last 2 hours (marker left by after-agent.sh),
# so it is not given new work in the meantime.
quota_recent() {
  local since; since=$(date -u -d '-2 hours' +%FT%TZ 2>/dev/null || date -u -v-2H +%FT%TZ)
  as_bot gh api "repos/$repo/issues/comments?since=$since&per_page=100" --jq '.[].body' | grep -qF "<!-- agents:quota claude -->"
}

# Copies what the owners are asked to the doorbell: an open draft PR, never merged, that the Claude
# conversation following the version is subscribed to (GitHub wakes it for a PR, not for an issue).
# Its conversation is locked (the repository is public) and the bot cannot write on a locked one:
# unlocked just for the comment. No such PR, or a failure: nothing. Without « @ »: the owners are
# already mentioned at the source.
ring() { # $1 issue or PR number, $2 text
  local bell
  bell=$(as_bot gh api "repos/$repo/pulls?state=open&head=${repo%%/*}:chore/agents-doorbell" --jq '.[0].number // empty' 2>/dev/null) || return 0
  [[ $bell =~ ^[0-9]+$ ]] || return 0
  as_bot gh api -X DELETE "repos/$repo/issues/$bell/lock" >/dev/null || true
  comment as_bot "$bell" "#$1 : ${2//@/}" || true
  as_bot gh api -X PUT "repos/$repo/issues/$bell/lock" >/dev/null || true
}

# Stops the autonomous flow on this issue or PR until an owner answers.
ask_owner() {
  comment as_bot "$1" "$mention_owners $2

([run]($run_url)) Réponds par un commentaire \`@claude …\`."
  add_label "$1" agent:needs-answer
  ring "$1" "$2"
}

# gh pr create arguments copying an issue's labels (minus agent:*) and milestone, one per line.
pr_meta_args() {
  as_bot gh api "repos/$repo/issues/$1" --jq '
    (.labels[].name | select(startswith("agent:") | not) | "--label\n" + .),
    (if .milestone then "--milestone\n" + .milestone.title else empty end)'
}

# Conventional PR title (AGENTS.md): the subject of the branch's first commit when it is one,
# otherwise the issue title with a type taken from the issue's labels.
# Args: first commit subject, issue title, labels (comma-separated).
pr_title() {
  local subject=$1 title=$2 labels=",$3," type=chore
  if [[ $subject =~ ^(feat|fix|chore|docs|test|refactor|perf|ci|build|style)(\([^\)]+\))?!?:\ .+ ]]; then
    echo "$subject"
    return
  fi
  case $labels in
    *,feature,*) type=feat ;;
    *,bug,*) type=fix ;;
    *,docs,*) type=docs ;;
  esac
  echo "$type: $title"
}

# The tests a CI log (on stdin) names as failed, one per line, sorted (#1515): Vitest
# (« file > title », or « file » alone for a suite that fails outside any test, printed
# « file [ file ] », #3359), Playwright (« e2e/file › title », without its line, retry nor
# duration) and pgTAP (« pgTAP › description »). The same test reads the same on a PR and on main.
# Playwright's list also prints the tests that passed: only its « ✘ 88 » and « 1) » lines are
# failures (#3157). Colours go first: gh prints their escape character raw or as « ^[ » (#3359).
failed_tests() {
  sed -E $'s/(\x1b|\\^\\[)\\[[0-9;]*m//g' | sed -nE \
    -e 's/.*FAIL +([^ ]+\.(test|spec)\.[cm]?[jt]sx?)( > .*)?$/\1\3/; te' \
    -e 's/.*FAIL +([^ ]+\.(test|spec)\.[cm]?[jt]sx?) \[ .* \]$/\1/; te' \
    -e 's/.* (✘ +[0-9]+|[0-9]+\)) (\[[^]]+\] › )?(e2e\/[^ :]+\.spec\.ts)(:[0-9]+:[0-9]+)? › (.*)$/\3 › \5/; te' \
    -e 's/.*not ok [0-9]+ - (.*)$/pgTAP › \1/; te' \
    -e 'd' \
    -e ':e' -e 's/ ─+$//; s/ \([0-9.]+m?s\)$//; s/ \(retry #[0-9]+\)$//; s/ [0-9]+ms$//; s/[[:space:]]+$//; p' |
    sort -u
}

# Claude's runs in progress (#1515), PR fixes included, against AGENTS_CLAUDE_SLOTS: the issues
# given to it that no open PR handles yet ("Closes" or "Part of", as handled_by), plus the PRs it
# works on. An issue waiting for the owner's answer holds no slot unless a run works on it (#1632:
# a « Part of » PR and a needs-answer issue held both slots for hours with no agent running).
# Args: open issues JSON (number, labels), open PRs JSON (labels, body).
claude_busy() {
  local closing
  closing=$(jq -r '.[].body // ""' <<< "$2" | handled_by)
  jq --arg closing "$closing" --argjson prs "$2" '($closing | split("\n") | map(select(. != "") | tonumber)) as $done
    | ([.[] | select(.number as $n | $done | index($n) | not)
        | [.labels[].name] as $l
        | select($l | index("agent:working-claude")
            or (index("agent:claude") and (index("agent:needs-answer") | not)))] | length)
      + ([$prs[] | select([.labels[].name] | index("agent:working-claude"))] | length)' <<< "$1"
}

# One migration at a time (#1095, #1124): the zone:db issues with Claude plus the open PRs that
# add a migration (by the label or by their files, #1288), one held for a later tag aside. Right
# after a tag, a PR of the version now to tag keeps agent:held until its merge: it counts (#3137),
# and so does one without a milestone, as merge-sweep.sh merges both.
# Args: open issues JSON (number, labels), open PRs JSON (labels, body, files, milestone), the
# version to tag (first of open_milestones; empty: no PR waits for a tag), and optionally an issue
# number to leave out with the PRs that handle it (route.sh asks for that issue, #1654).
migrations_in_progress() {
  local mine
  mine=$( [ -n "${4:-}" ] && jq -r '.[] | select((.body // "") | test("(?i)(close[sd]?|fix(e[sd])?|resolve[sd]?|part of) #'"$4"'([^0-9]|$)")) | .number' <<< "$2" )
  { jq --argjson me "${4:-0}" '[.[] | select(.number != $me) | select([.labels[].name] | index("zone:db"))
      | select([.labels[].name] | any(. == "agent:claude" or . == "agent:working-claude"))] | length' <<< "$1"
    jq --arg mine "$mine" --arg release "$3" '($mine | split("\n") | map(select(. != "") | tonumber)) as $skip
      | [.[] | select(.number as $n | $skip | index($n) | not)
        | select(([.labels[].name] | index("zone:db")) or any((.files // [])[]; .path | startswith("supabase/migrations/")))
        | select(([.labels[].name] | index("agent:held") | not)
            or $release == "" or .milestone == null or .milestone.title == $release)] | length' <<< "$2"
  } | awk '{ s += $1 } END { print s + 0 }'
}

# Supabase keys a migration by its number (#514, #1654): a PR's new migration (file names on
# stdin) must take a number no file of main has, nor another of its files, and come after main's
# last one. Prints « <file>\tsame » or « <file>\tolder » for each offending one.
# Arg: main's migration file names, one per line.
migration_clashes() {
  local max name v seen=""
  max=$(grep -oE '^[0-9]+' <<< "$1" | sort -n | tail -1 || true)
  while read -r name || [ -n "$name" ]; do
    [ -n "$name" ] || continue
    grep -qxF "$name" <<< "$1" && continue # already on main: an edit, not a new migration
    v=${name%%_*}
    if grep -qE "^${v}_" <<< "$1" || [[ " $seen " == *" $v "* ]]; then printf '%s\tsame\n' "$name"
    elif [ -n "$max" ] && [ "$v" -le "$max" ]; then printf '%s\tolder\n' "$name"
    fi
    seen="$seen $v"
  done
}
