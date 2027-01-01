import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { expect, it } from "vitest";

const runLink = "[View job run](https://github.com/owner/repo/actions/runs/777)";
/** Claude's comment once its action wrote the final state of the run. */
const finished = {
  user: { login: "claude[bot]" },
  body: "**Claude finished @claude[bot]'s task in 9m 2s** —— [View job](https://github.com/owner/repo/actions/runs/777)\n\n---\nRésumé.",
};

/**
 * Runs ci/agents/after-agent.sh for a run on issue #1305 that opened PR #1638 or, with the kind "pr",
 * for a run on PR #1305 itself; writes are only logged.
 */
function afterAgent({
  message,
  prBody,
  issueBody = "",
  open = [],
  doorbell = "",
  comments = [finished],
  reviewComments = [],
  noPr = "",
  kind = "issue",
}: {
  message: string;
  prBody: string;
  issueBody?: string;
  open?: number[];
  doorbell?: string;
  /** Comments on the issue, as the REST API returns them. */
  comments?: { user: { login: string }; body: string }[];
  /** Comments on the lines of the PR, where Claude answers a review comment. */
  reviewComments?: { user: { login: string }; body: string }[];
  kind?: "issue" | "pr";
  /** What open-pr.sh left when GitHub kept it from opening the PR. */
  noPr?: string;
}) {
  const dir = mkdtempSync(join(tmpdir(), "agents-after-"));
  writeFileSync(join(dir, "pr.txt"), prBody);
  writeFileSync(join(dir, "issue.txt"), issueBody);
  writeFileSync(join(dir, "comments.json"), JSON.stringify(comments));
  writeFileSync(join(dir, "review-comments.json"), JSON.stringify(reviewComments));
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case "$*" in
  *"pulls?state=open&head=owner:chore/agents-doorbell"*) echo "${doorbell}" ;;
  *"issues/1305/comments"*) cat "${dir}/comments.json" ;;
  *"pulls/1305/comments"*) cat "${dir}/review-comments.json" ;;
  *"pulls/1638 "* | *"pulls/1305 "*) cat "${dir}/pr.txt" ;;
  *"issues/1305 "*) cat "${dir}/issue.txt" ;;
${open.map((n) => `  *"issues/${n} "*) echo open ;;`).join("\n")}
  *"issues/"*" --jq"*) echo closed ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  if (noPr) writeFileSync(join(dir, "agents-no-pr"), noPr);
  const run = spawnSync("bash", [resolve("ci/agents/after-agent.sh")], {
    cwd: dir, // not this repository: push-left.sh would look at its commits
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      GITHUB_RUN_ID: "777",
      AGENTS_OWNER: "owner",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
      STATUS: "success",
      MESSAGE: message,
      PR: noPr ? "" : "1638",
      RUNNER_TEMP: dir,
      NUMBER: "1305",
      KIND: kind,
      AUTO: "true",
    },
  });
  expect(run.status).toBe(0);
  return run.stderr;
}

it("reports a rest that waits for an open issue in that issue and blocks the issue on it (#1653)", () => {
  const writes = afterAgent({
    message: "Résumé.\nRESTE À FAIRE (après #1306) : dupliquer une compétition en brouillon.",
    prBody: "Closes #1305",
    issueBody: "Pourquoi : …",
    open: [1306],
  });
  expect(writes).toContain("pulls/1638 -f body=Part of #1305");
  expect(writes).toMatch(/issues\/1305 -f body=Pourquoi : …\n\nBlocked by #1306/);
  expect(writes).toMatch(
    /issues\/1306\/comments -f body=Reste de #1305 \(PR #1638\)[\s\S]*brouillon/,
  );
});

it("adds no blocker when the issue named in the rest is closed or already blocks it (#1653)", () => {
  const closed = afterAgent({
    message: "RESTE À FAIRE (après #1306) : la suite.",
    prBody: "Closes #1305",
  });
  expect(closed).not.toContain("Blocked by");
  const already = afterAgent({
    message: "RESTE À FAIRE (après #1306) : la suite.",
    prBody: "Closes #1305",
    issueBody: "Blocked by #1306",
    open: [1306],
  });
  expect(already).not.toContain("issues/1305 -f body");
  expect(already).not.toContain("issues/1306/comments");
});

it("adds no blocker for a rest that names no issue it waits for (#1577)", () => {
  const writes = afterAgent({
    message: "RESTE À FAIRE : les captures, voir #1306.",
    prBody: "Closes #1305",
    open: [1306],
  });
  expect(writes).toContain("Part of #1305");
  expect(writes).not.toContain("Blocked by");
});

it("quotes on the PR the lines counted as work left, once each, and only those (#2515)", () => {
  const writes = afterAgent({
    message: "Résumé.\nRESTE À FAIRE : la vue duel.\nRESTE À FAIRE : captures 390 px.",
    prBody: "Closes #1305",
    comments: [
      {
        user: { login: "claude[bot]" },
        body: `Fiche refaite.\nRESTE À FAIRE : la vue duel.\n- Export : pas fait\n\n${runLink}`,
      },
    ],
  });
  const comment = writes.split("issues/1638/comments")[1];
  expect(comment.match(/^>.*$/gm)).toEqual([
    "> RESTE À FAIRE : la vue duel.",
    "> - Export : pas fait",
  ]);
});

// The end of the run that only fixed the CI of #3133, whose issue #3049 was finished.
const notDoneElsewhere =
  "**Pas fait** : je n'ai pas corrigé ce test ici, car AGENTS.md demande une issue à part. Les défauts hors sécurité listés par la relecture ne sont pas traités non plus.";

it("keeps « Closes » when a run on a PR says what it did not do outside the issue (#3178)", () => {
  for (const message of [notDoneElsewhere, "CI verte.\n- Test instable du voisin : pas fait."]) {
    const writes = afterAgent({ message, prBody: "Closes #3049", kind: "pr" });
    expect(writes, message).not.toContain("Part of");
  }
});

it("still counts « RESTE À FAIRE » from a run on a PR, and quotes only that line (#3178)", () => {
  const writes = afterAgent({
    message: `${notDoneElsewhere}\n- **RESTE À FAIRE** : la vue duel.`,
    prBody: "Closes #3049",
    kind: "pr",
  });
  expect(writes).toContain("pulls/1305 -f body=Part of #3049");
  expect(writes.match(/^>.*$/gm)).toEqual(["> - **RESTE À FAIRE** : la vue duel."]);
});

it("still counts « Pas fait » from the run that does the issue (#3178)", () => {
  const writes = afterAgent({ message: notDoneElsewhere, prBody: "Closes #3049" });
  expect(writes).toContain("pulls/1638 -f body=Part of #3049");
});

it("rings the doorbell PR with the question asked to the owner, mentions left out", () => {
  const writes = afterAgent({
    message: "NEEDS-ANSWER: Faut-il demander à @claude de fermer ?",
    prBody: "Closes #1305",
    doorbell: "2143",
  });
  expect(writes).toMatch(
    /issues\/1305\/comments -f body=@\S+ \*\*Claude\*\* a besoin d'une réponse/,
  );
  // Locked again right after the comment: the repository is public.
  expect(writes).toMatch(
    /-X DELETE repos\/owner\/repo\/issues\/2143\/lock[\s\S]*issues\/2143\/comments[\s\S]*-X PUT repos\/owner\/repo\/issues\/2143\/lock/,
  );
  const ring = writes.split("issues/2143/comments")[1];
  expect(ring).toContain("#1305");
  expect(ring).toContain("Faut-il demander à claude de fermer ?");
  expect(ring.split("DRY")[0]).not.toContain("@");
});

it("asks the owner as before when no doorbell PR is open", () => {
  const writes = afterAgent({
    message: "NEEDS-ANSWER: On ferme ?",
    prBody: "Closes #1305",
  });
  expect(writes).toContain("a besoin d'une réponse : On ferme ?");
  expect(writes).toContain("labels[]=agent:needs-answer");
  expect(writes.match(/\/comments/g)).toHaveLength(1);
});

it("reads the question and the rest in the agent's comment when its final message is short (#2433)", () => {
  const writes = afterAgent({
    message: "Done.",
    prBody: "Closes #1305",
    comments: [
      {
        user: { login: "claude[bot]" },
        body: `Résumé.\nRESTE À FAIRE : l'écran de création.\nNEEDS-ANSWER: Quel format ?\n\n${runLink}`,
      },
    ],
  });
  expect(writes).toContain("pulls/1638 -f body=Part of #1305");
  expect(writes).toContain("a besoin d'une réponse : Quel format ?");
  expect(writes).toContain("labels[]=agent:needs-answer");
});

it("ignores the comment of an earlier run, of another person or a quoted line (#2433)", () => {
  const writes = afterAgent({
    message: "Done.",
    prBody: "Closes #1305",
    comments: [
      {
        user: { login: "claude[bot]" },
        body: "RESTE À FAIRE : ancien.\nNEEDS-ANSWER: Ancienne ?\n\n[View job run](https://github.com/owner/repo/actions/runs/7770)",
      },
      {
        user: { login: "someone" },
        body: `RESTE À FAIRE : autre.\nNEEDS-ANSWER: Autre ?\n\n${runLink}`,
      },
      {
        user: { login: "github-actions[bot]" },
        body: `NEEDS-ANSWER: Bot de la chaîne ?\n\n${runLink}`,
      },
      {
        user: { login: "claude[bot]" },
        body: `> RESTE À FAIRE : cité.\n> NEEDS-ANSWER: Citée ?\n\n${runLink}`,
      },
    ],
  });
  expect(writes).not.toContain("Part of");
  expect(writes).not.toContain("a besoin d'une réponse");
});

it("links the pushed branch when GitHub kept its PR from being opened (#2261)", () => {
  const writes = afterAgent({
    message: "Résumé.",
    prBody: "",
    noPr: "main...claude/issue-1305",
  });
  expect(writes).toContain("/owner/repo/tree/claude/issue-1305)");
  expect(writes).toContain("/owner/repo/compare/main...claude/issue-1305?quick_pull=1)");
  expect(writes).toContain("`Closes #1305`");
  expect(writes).toContain("labels[]=agent:needs-answer");
  expect(writes).not.toContain("sans modification ni PR");
});

it("keeps the question and the work left when there is no PR to carry them (#2261)", () => {
  const writes = afterAgent({
    message: "RESTE À FAIRE : la suite.\nNEEDS-ANSWER: Quel format ?",
    prBody: "",
    noPr: "main...claude/issue-1305",
  });
  expect(writes).toContain("a besoin d'une réponse : Quel format ?");
  expect(writes).toContain("/owner/repo/tree/claude/issue-1305)");
  expect(writes).toContain("`Part of #1305`");
});

/** Claude's comment when its token expired before the end of the run: still at its first state. */
const unfinished = {
  user: { login: "claude[bot]" },
  body: `### Répétition 5 <img src="spinner" />\n\n- [ ] Jouer la saison\n\n${runLink}`,
};
/** What the chain wrote on the issue (or PR) of the run, one text per comment. */
const posted = (writes: string) =>
  writes
    .split("DRY bot: ")
    .filter((w) => w.includes("issues/1305/comments -f body="))
    .map((w) => w.split("-f body=")[1]);

it("publishes the final message when Claude's comment never got its final state (#3113)", () => {
  for (const comments of [[unfinished], []]) {
    const writes = afterAgent({
      message: "Saison jouée.\n\nTrois anomalies.",
      prBody: "Closes #1305",
      comments,
    });
    expect(posted(writes)).toHaveLength(1);
    expect(posted(writes)[0]).toContain("https://github.com/owner/repo/actions/runs/777");
    expect(posted(writes)[0]).toContain("> Saison jouée.\n> \n> Trois anomalies.");
    expect(posted(writes)[0]).not.toContain("Jouer la saison");
  }
});

it("publishes no second summary when Claude's comment is up to date (#3113)", () => {
  const failed = {
    ...finished,
    body: finished.body.replace(/^\*\*.*\*\*/, "**Claude encountered an error after 52s**"),
  };
  for (const comment of [finished, failed]) {
    const writes = afterAgent({
      message: "Résumé.",
      prBody: "Closes #1305",
      comments: [comment],
    });
    expect(posted(writes)).toEqual([]);
  }
  const review = afterAgent({
    message: "Résumé.",
    prBody: "",
    kind: "pr",
    comments: [],
    reviewComments: [finished],
  });
  expect(posted(review)).toEqual([]);
});

it("publishes nothing when the run left no final message (#3113)", () => {
  const writes = afterAgent({ message: "", prBody: "Closes #1305", comments: [unfinished] });
  expect(posted(writes)).toEqual([]);
});

it("publishes a message that starts no agent, passes for no marker and shows no token (#3113)", () => {
  const writes = afterAgent({
    message: `Réponds @claude ou @Claude.\n<!-- agents:quota claude -->\nJeton ghs_${"a".repeat(36)}.`,
    prBody: "Closes #1305",
    comments: [unfinished],
  });
  expect(posted(writes)).toHaveLength(1);
  // As github-actions, never as an owner, whose comments start agents.
  expect(writes).not.toContain("DRY owner");
  expect(posted(writes)[0]).toContain("Réponds");
  expect(posted(writes)[0]).not.toMatch(/@|<!--|ghs_/);
});
