#!/usr/bin/env bash
# After Claude's run: pushes the commits left on the runner (push-left.sh), releases its claim, then
# publishes its final message when its comment missed it, and asks the owners when needed.
#   NEEDS-ANSWER: line in its message      -> mention the owners, label agent:needs-answer;
#   RESTE À FAIRE line in its message      -> its PR no longer closes the issue (Part of);
#   failed on its plan's quota             -> wait (agent:waiting-quota), retried every hour;
#   failed otherwise                       -> mention the owners;
#   autonomous run that changed nothing    -> mention the owners;
#   branch whose PR GitHub failed to open  -> mention the owners with its link (open-pr.sh);
#   commits that could not be pushed       -> mention the owners, whatever the outcome.
# Env: STATUS (success|failure), LOG (file to scan), MESSAGE (its final message), PR (number it
# opened, may be empty), NUMBER, KIND (issue|pr), AUTO (true when started by a label).
set -euo pipefail
here=$(dirname "$0")
# shellcheck source=ci/agents/lib.sh
. "$here/lib.sh"

# Before the claim is released: the PR must not be merged without them.
not_pushed=""
"$here/push-left.sh" ||
  not_pushed="Des commits de Claude sont restés sur le runner et n'ont pas pu être poussés : ce travail est perdu, à refaire (voir le run)."

remove_label "$NUMBER" agent:working-claude

# Its summary (#2433): the final message of the session may be short, the full summary living only
# in the comment the agent keeps up to date. That comment is read too: the one written by the
# Claude app (never another person, nor the chain's own github-actions) that links this very run,
# so not a comment of an earlier run; its quoted lines (« > ») are left out.
# On a PR, Claude may also have answered a review comment.
final_message=${MESSAGE:-}
if [[ ${GITHUB_RUN_ID:-} =~ ^[0-9]+$ ]]; then
  agent_comment=$({
    as_bot gh api --paginate "repos/$repo/issues/$NUMBER/comments"
    [ "$KIND" != pr ] || as_bot gh api --paginate "repos/$repo/pulls/$NUMBER/comments"
  } 2>/dev/null |
    jq -r --arg run "/actions/runs/$GITHUB_RUN_ID([^0-9]|$)" \
      '.[] | select(.user.login == "claude[bot]") | select((.body // "") | test($run)) | .body' 2>/dev/null |
    grep -vE '^[[:space:]]*>' || true)
  [ -n "$agent_comment" ] && MESSAGE="${MESSAGE:-}
$agent_comment"

  # Claude's token is valid for one hour: a longer run cannot finish its comment, and its final
  # message is published here (#3113). Its action writes the first line matched below at the end of
  # every run, failed or not. Without it, or without any comment: published, as github-actions,
  # which starts no agent.
  if [ -n "$final_message" ] &&
    ! grep -qE '^\*\*Claude (finished|encountered an error)' <<< "$agent_comment"; then
    retry comment as_bot "$NUMBER" "Résumé de **Claude** ([run]($run_url)), qui n'a pas pu finir son propre commentaire :

$(without_tokens <<< "$final_message" | quoted)" ||
      echo "::warning::#$NUMBER: the final message of Claude could not be published, see the run"
  fi
fi

# Work left undone (#1577): its PR must not close the issue on merge. "Closes #n" becomes
# "Part of #n": the issue stays open, holds no new agent while the PR is open, and the chain takes it
# up again once the PR is merged. One way only: a later run that only fixes the CI says nothing of
# the issue's remaining work, so it never turns "Part of" back into "Closes", and its « Pas fait »
# lines do not count, only « RESTE À FAIRE » (#3178).
pr=${PR:-}
[ "$KIND" = pr ] && pr=$NUMBER
if [ -n "$pr" ] && unfinished "$KIND" <<< "${MESSAGE:-}"; then
  body=$(as_bot gh api "repos/$repo/pulls/$pr" --jq '.body // ""')
  new_body=$(part_of_body <<< "$body")
  if [ "$new_body" != "$body" ]; then
    as_bot gh api -X PATCH "repos/$repo/pulls/$pr" -f "body=$new_body" >/dev/null
    # The counted lines are quoted (#2515): the message read here is kept nowhere else. Once each:
    # the final message and the agent's comment often hold the same line.
    counted=$(unfinished_lines "$KIND" <<< "$MESSAGE" | awk '!seen[$0]++' | sed 's/^/> /')
    comment as_bot "$pr" "Le résumé de Claude liste du travail non fait : cette PR ne fermera pas son issue à la fusion (\`Part of\`). L'issue reste ouverte pour la suite. Compté comme travail restant (texte entre accents graves retiré) :

$counted"
  fi
  # A rest that waits for another open issue (#1653), « RESTE À FAIRE (après #m) : … »: it is
  # written in that issue, and the issue left open gets "Blocked by #m", so once this PR is merged
  # next.sh gives it back to the queue and picks it again only when #m is closed.
  rest=$(left_lines "$KIND" <<< "$MESSAGE" | grep -iE 'reste (à|À|a) faire' || true)
  left=$(grep -oiE 'part of #[0-9]+' <<< "$new_body" | grep -oE '[0-9]+' | sort -u || true)
  deps=$(grep -oiE '(après|apres|attend|dépend de|depend de|bloqué par|blocked by|depends on) #[0-9]+' <<< "$rest" |
    grep -oE '[0-9]+' | sort -u || true)
  for m in $deps; do
    grep -qx "$m" <<< "$left" && continue
    [ "$(as_bot gh api "repos/$repo/issues/$m" --jq 'if .pull_request then "pr" else .state end')" = open ] || continue
    for n in $left; do
      issue_body=$(as_bot gh api "repos/$repo/issues/$n" --jq '.body // ""')
      grep -qiE "blocked by #$m([^0-9]|$)" <<< "$issue_body" && continue
      as_bot gh api -X PATCH "repos/$repo/issues/$n" -f "body=$issue_body

Blocked by #$m" >/dev/null
      comment as_bot "$m" "Reste de #$n (PR #$pr), à faire une fois cette issue fermée : la chaîne reprendra alors #$n.

$rest"
    done
  done
fi

# GitHub kept open-pr.sh from opening the PR (#2261): the work is on the branch, not lost.
no_pr=""
if [ -n "${RUNNER_TEMP:-}" ] && [ -f "$RUNNER_TEMP/$no_pr_marker" ]; then
  range=$(< "$RUNNER_TEMP/$no_pr_marker")
  branch=${range#*...}
  closes=Closes
  if unfinished <<< "${MESSAGE:-}"; then closes="Part of"; fi
  web="${GITHUB_SERVER_URL:-https://github.com}/$repo"
  no_pr="GitHub a échoué : la PR de la branche [\`$branch\`]($web/tree/$branch) n'a pas été ouverte. [Ouvrir la PR]($web/compare/$range?quick_pull=1) avec \`$closes #$NUMBER\` dans le texte, le milestone et les labels de l'issue."
fi
# Commits lost: no link to a branch that is missing, or lacks them.
[ -z "$not_pushed" ] || no_pr=$not_pushed

question=$(grep -m1 -E '^[[:space:]]*NEEDS-ANSWER:' <<< "${MESSAGE:-}" | sed -E 's/^[[:space:]]*NEEDS-ANSWER:[[:space:]]*//' || true)
if [ -n "$question" ]; then
  ask_owner "$NUMBER" "**Claude** a besoin d'une réponse : $question${no_pr:+

$no_pr}"
  exit 0
fi

if [ "$STATUS" != success ]; then
  # Only the end of the log: the start holds the files Claude read, which may contain any word.
  if [ -f "${LOG:-}" ] && tail -n 60 "$LOG" | grep -Eiq "$quota_re"; then
    add_label "$NUMBER" agent:waiting-quota
    comment as_bot "$NUMBER" "**Claude** n'a plus de quota au milieu de cette tâche ([run]($run_url)). Nouvel essai automatique toutes les heures ; il reprendra la branche \`claude/…\` déjà poussée, s'il y en a une.${not_pushed:+

$mention_owners $not_pushed}
<!-- agents:quota claude -->"
  else
    ask_owner "$NUMBER" "**Claude** a échoué sur cette tâche (voir le run).${no_pr:+ $no_pr}"
  fi
  exit 0
fi

if [ -n "$no_pr" ]; then
  ask_owner "$NUMBER" "**Claude** a terminé. $no_pr"
  exit 0
fi

if [ "${AUTO:-false}" = true ] && [ "$KIND" = issue ] && [ -z "${PR:-}" ]; then
  ask_owner "$NUMBER" "**Claude** a terminé sans modification ni PR."
fi
