#!/usr/bin/env bash
# Pushes the commits of the agent's branch that are still only on the runner (#2735): the Claude
# app's token is valid for one hour, so a longer run cannot push its last commits. Pushed as the
# owner (AGENTS_PAT), so that the CI of an open PR runs on them. Nothing left: does nothing.
# Never pushes the base branch, never forces: fails when the branch moved on GitHub meanwhile, or
# when GitHub still refuses after 4 tries.
# Only a claude/… branch, or the head branch of the PR the agent works on (KIND=pr, NUMBER).
# Env: BOT_TOKEN, PAT_TOKEN, KIND, NUMBER, BRANCH (the checked out branch by default), BASE (main by
# default), AGENTS_RETRY_PAUSE.
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"
base=${BASE:-main}

branch=${BRANCH:-$(git symbolic-ref -q --short HEAD || true)}
[ -n "$branch" ] || exit 0
tip=$(git rev-parse -q --verify "refs/heads/$branch^{commit}") || exit 0
for known in "$branch" "$base"; do
  if git merge-base --is-ancestor "$tip" "refs/remotes/origin/$known" 2>/dev/null; then exit 0; fi
done

refuse() {
  echo "::error::Commits of $branch are left on the runner: $1."
  exit 1
}
[ "$branch" != "$base" ] || refuse "$base is never pushed"
if [[ $branch != claude/* ]]; then
  head=""
  [ "${KIND:-issue}" != pr ] || head=$(retry as_bot gh api "repos/$repo/pulls/$NUMBER" \
    --jq 'select(.state == "open") | .head.repo.full_name + ":" + .head.ref') || true
  [ "$head" = "$repo:$branch" ] || refuse "not a branch of the agent"
fi
if [ -n "${DRY_RUN:-}" ]; then
  echo "DRY owner: git push $branch" >&2
  exit 0
fi

# From an empty repository that borrows the objects of this one: the agent could change the hooks
# and the configuration here, and the token must not go through them.
clean=$(mktemp -d)
trap 'rm -rf "$clean"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_TERMINAL_PROMPT=0
objects=$(git rev-parse --path-format=absolute --git-path objects)
git init -q --bare "$clean"
echo "$objects" > "$clean/objects/info/alternates"
url="${GITHUB_SERVER_URL:-https://github.com}/$repo.git"
# shellcheck disable=SC2016 # read by git's shell: the token stays out of the command line
credentials='!f() { echo username=x-access-token; echo "password=$GH_TOKEN"; }; f'
clean_git() { as_owner timeout 60 git --git-dir="$clean" -c "credential.helper=$credentials" "$@"; }

publish() {
  local remote
  remote=$(clean_git ls-remote "$url" "refs/heads/$branch") || return 1
  remote=${remote%%[[:space:]]*}
  if [ -n "$remote" ]; then
    clean_git fetch -q "$url" "refs/heads/$branch" || return 1
    if clean_git merge-base --is-ancestor "$tip" "$remote"; then return 0; fi
    clean_git merge-base --is-ancestor "$remote" "$tip" || refuse "the branch moved on GitHub"
  fi
  clean_git push -q "$url" "$tip:refs/heads/$branch" || return 1
  echo "Pushed the commits of $branch left on the runner."
}

retry publish || refuse "GitHub refused the push"
git update-ref "refs/remotes/origin/$branch" "$tip"
