#!/usr/bin/env bash
# Opens the PR for the branch an agent pushed for issue $NUMBER, when it has commits and no PR yet,
# with the issue's labels and milestone and a conventional title (pr_title). Opened as the owner
# (AGENTS_PAT) so the CI runs on it.
# GitHub fails now and then (#2261): the lookup and the creation are tried again 3 times, then the
# PR is looked for once more, as the last creation may have made it (#2724). When that fails too,
# the branch is left in $RUNNER_TEMP for after-agent.sh to tell the owners, and the step fails.
# Prints number=<pr> to $GITHUB_OUTPUT. Env: BOT_TOKEN, PAT_TOKEN, NUMBER, BRANCH, BASE, TITLE,
# AGENTS_RETRY_PAUSE (seconds between two tries, 30 by default). Arg: agent name.
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"
agent=$1
pause=${AGENTS_RETRY_PAUSE:-30}

# Runs "$@" until it succeeds, 4 times at most. set -e does not apply inside "$@": it returns its
# failures itself.
retry() {
  local try
  for try in 1 2 3 4; do
    "$@" && return 0
    [ "$try" -eq 4 ] && return 1
    echo "GitHub failed (try $try of 4): trying again in ${pause}s." >&2
    sleep "$pause"
  done
}

give_up() {
  [ -z "${RUNNER_TEMP:-}" ] || echo "$BASE...$BRANCH" > "$RUNNER_TEMP/$no_pr_marker"
  echo "::error::GitHub failed: no PR opened for branch $BRANCH."
  exit 1
}

# Sets ahead to the number of commits of the branch, 0 when it was never pushed (404).
count_commits() {
  local errors status=0
  errors=$(mktemp)
  ahead=$(as_bot gh api "repos/$repo/compare/$BASE...$BRANCH" --jq .ahead_by 2> "$errors") || status=$?
  if grep -q 'HTTP 404' "$errors"; then ahead=0 status=0; fi
  cat "$errors" >&2
  rm -f "$errors"
  [ "$status" -eq 0 ] && [[ $ahead =~ ^[0-9]+$ ]]
}

# Sets number to the branch's PR, opening it when there is none. A creation can fail after GitHub
# made the PR: each try looks for it first, and then gives it the labels and milestone again.
# With look_only set, it creates nothing.
number="" tried="" look_only=""
open_pr() {
  local found args meta=() first labels body url
  found=$(as_bot gh pr list -R "$repo" --head "$BRANCH" --state open --json number --jq '.[0].number // empty') || return 1
  number=$found
  [ -n "$found" ] && [ -z "$tried" ] && return 0
  [ -z "$found" ] && [ -n "$look_only" ] && return 1
  args=$(pr_meta_args "$NUMBER") || return 1
  [ -z "$args" ] || mapfile -t meta <<< "$args"
  if [ -n "$found" ]; then
    [ "${#meta[@]}" -eq 0 ] || as_owner gh pr edit "$found" -R "$repo" "${meta[@]/#--label/--add-label}" >/dev/null
    return
  fi
  # shellcheck disable=SC2016 # backticks are Markdown
  body=$(printf 'Closes #%s\n\nOpened by the `agents` workflow for %s ([run](%s)). Its summary is on the issue.\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n' \
    "$NUMBER" "$agent" "$run_url")
  first=$(as_bot gh api "repos/$repo/compare/$BASE...$BRANCH" --jq '.commits[0].commit.message | split("\n")[0]' 2>/dev/null || true)
  labels=$(labels_of "$NUMBER") || return 1
  tried=1
  url=$(as_owner gh pr create -R "$repo" --base "$BASE" --head "$BRANCH" \
    --title "$(pr_title "$first" "$TITLE" "$labels")" --body "$body" "${meta[@]}") || return 1
  number=${url##*/}
}

retry count_commits || give_up
if [ "$ahead" -eq 0 ]; then
  echo "Branch $BRANCH was not pushed or has no commit: no PR."
  exit 0
fi

if ! retry open_pr; then
  sleep "$pause"
  look_only=1
  if ! open_pr; then
    [ -n "$number" ] || give_up
    echo "::warning::PR #$number is open, but its labels and milestone could not be checked."
  fi
fi
echo "number=$number" >> "$GITHUB_OUTPUT"
