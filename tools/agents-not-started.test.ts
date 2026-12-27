import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const bot = "github-actions[bot]";
const claim = { user: { login: bot }, body: "**Claude** prend cette tâche.\n\nPlan" };
const restart = {
  user: { login: bot },
  body: "Je le relance, une fois.\n<!-- agents:not-started -->",
};

/** Runs ci/agents/not-started.sh with a fake gh; returns the writes it would make. */
function notStarted({
  comments,
  auto = "true",
  body = "",
  pat = "pat",
}: {
  comments: { user: { login: string }; body: string }[];
  auto?: string;
  body?: string;
  pat?: string;
}) {
  const dir = mkdtempSync(join(tmpdir(), "agents-not-started-"));
  writeFileSync(join(dir, "comments.json"), JSON.stringify(comments));
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case "$*" in
  *"issues/1305/comments --jq "*) jq -r "\${@: -1}" "${dir}/comments.json" ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  const run = spawnSync("bash", ["ci/agents/not-started.sh"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      GITHUB_RUN_ID: "777",
      AGENTS_OWNER: "owner",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: pat,
      NUMBER: "1305",
      AUTO: auto,
      BODY: body,
    },
  });
  expect(run.status, run.stderr).toBe(0);
  return run.stderr;
}

it("frees the slot and starts the issue again the first time", () => {
  const writes = notStarted({ comments: [claim] });
  expect(writes).toContain("<!-- agents:not-started -->");
  expect(writes).toContain("DRY owner: gh api -X POST repos/owner/repo/issues/1305/labels");
  expect(writes).not.toContain("agent:needs-answer");
});

it("asks the owner the second time in a row, without another start", () => {
  const writes = notStarted({ comments: [claim, restart, claim] });
  expect(writes).toContain("deux fois de suite");
  expect(writes).toContain("agent:needs-answer");
  expect(writes).not.toContain("DRY owner");
});

it("starts it again when a run got going since the last restart", () => {
  const writes = notStarted({ comments: [claim, restart, claim, claim] });
  expect(writes).toContain("DRY owner");
  expect(writes).not.toContain("agent:needs-answer");
});

it("ignores a restart marker written by a stranger", () => {
  const stranger = { user: { login: "stranger" }, body: restart.body };
  expect(notStarted({ comments: [stranger, claim] })).toContain("DRY owner");
});

it("posts the owner's request again when a comment had started Claude", () => {
  const writes = notStarted({
    comments: [claim],
    auto: "false",
    body: "@claude corrige le test rouge",
  });
  expect(writes).toContain("-f body=@claude corrige le test rouge");
  expect(writes).not.toContain("labels[]=agent:claude");
});

it("asks the owner at once without the token that can start Claude", () => {
  const writes = notStarted({ comments: [claim], pat: "bot" });
  expect(writes).toContain("AGENTS_PAT");
  expect(writes).toContain("agent:needs-answer");
});
