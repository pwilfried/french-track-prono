import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

/** Runs ci/agents/after-agent.sh for a run on an issue that opened a PR; writes are only logged. */
function afterAgent({
  message,
  prBody,
  issueBody = "",
  open = [],
}: {
  message: string;
  prBody: string;
  issueBody?: string;
  open?: number[];
}) {
  const dir = mkdtempSync(join(tmpdir(), "agents-after-"));
  writeFileSync(join(dir, "pr.txt"), prBody);
  writeFileSync(join(dir, "issue.txt"), issueBody);
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case "$*" in
  *"pulls/1638 "*) cat "${dir}/pr.txt" ;;
  *"issues/1305 "*) cat "${dir}/issue.txt" ;;
${open.map((n) => `  *"issues/${n} "*) echo open ;;`).join("\n")}
  *"issues/"*" --jq"*) echo closed ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  const run = spawnSync("bash", ["ci/agents/after-agent.sh"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
      STATUS: "success",
      MESSAGE: message,
      PR: "1638",
      NUMBER: "1305",
      KIND: "issue",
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
