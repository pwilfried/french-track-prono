import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { expect, it } from "vitest";

/**
 * A runner after Claude's step (#2735): `work` is its clone, with `branch` checked out and one
 * commit that was never pushed; `server` stands for GitHub, and gh is a fake that logs its calls.
 */
function runner(branch = "claude/issue-7") {
  const dir = mkdtempSync(join(tmpdir(), "agents-push-left-"));
  const server = join(dir, "server/owner/repo.git");
  const work = join(dir, "work");
  const git = (cwd: string, ...args: string[]) =>
    execFileSync("git", ["-c", "user.name=agent", "-c", "user.email=agent@example.test", ...args], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const commit = (message: string) => {
    git(work, "commit", "-q", "--allow-empty", "-m", message);
    return git(work, "rev-parse", "HEAD");
  };
  mkdirSync(server, { recursive: true });
  mkdirSync(work);
  git(server, "init", "-q", "--bare", "-b", "main");
  git(work, "init", "-q", "-b", "main");
  git(work, "remote", "add", "origin", `file://${server}`);
  commit("chore: start");
  git(work, "push", "-q", "origin", "main");
  if (branch !== "main") git(work, "checkout", "-q", "-b", branch);
  const left = commit("fix: the work of an hour");

  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
echo "$*" >> "${dir}/calls"
case "$*" in
  *compare/*ahead_by*) echo 1 ;;
  *compare/*) echo "fix: the work of an hour" ;;
  "pr create"*) echo "https://github.com/owner/repo/pull/42" ;;
  *"pulls/8 "*) echo "owner/repo:feat/8-screen" ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  writeFileSync(join(dir, "calls"), "");
  writeFileSync(join(dir, "output"), "");

  return {
    work,
    left,
    git,
    commit,
    /** The commit GitHub has for a branch, "" when it has none. */
    onServer: (name: string) =>
      git(
        dir,
        `--git-dir=${server}`,
        "for-each-ref",
        "--format=%(objectname)",
        `refs/heads/${name}`,
      ),
    refusePushes: () => {
      mkdirSync(join(server, "hooks"), { recursive: true });
      writeFileSync(join(server, "hooks/pre-receive"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    },
    calls: () => readFileSync(join(dir, "calls"), "utf8"),
    output: () => readFileSync(join(dir, "output"), "utf8").trim(),
    run: (script: string, env: Record<string, string> = {}, args: string[] = []) =>
      spawnSync("bash", [resolve("ci/agents", script), ...args], {
        cwd: work,
        encoding: "utf8",
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          GITHUB_REPOSITORY: "owner/repo",
          GITHUB_SERVER_URL: `file://${dir}/server`,
          GITHUB_OUTPUT: join(dir, "output"),
          GITHUB_RUN_ID: "777",
          RUNNER_TEMP: dir,
          AGENTS_OWNER: "owner",
          AGENTS_RETRY_PAUSE: "0",
          DRY_RUN: "",
          BOT_TOKEN: "bot",
          PAT_TOKEN: "pat",
          KIND: "issue",
          NUMBER: "7",
          BRANCH: "",
          BASE: "",
          PR: "",
          LOG: "",
          MESSAGE: "Done.",
          STATUS: "success",
          AUTO: "true",
          ...env,
        },
      }),
  };
}

it("pushes the commit left on the runner, then opens the PR (#2735)", () => {
  const r = runner();
  const run = r.run("open-pr.sh", { BRANCH: "claude/issue-7", BASE: "main", TITLE: "Work" }, [
    "claude",
  ]);
  expect(run.status, run.stderr).toBe(0);
  expect(r.onServer("claude/issue-7")).toBe(r.left);
  expect(r.output()).toBe("number=42");
});

it("pushes the commit left on the branch of a PR, whatever the outcome of the run (#2735)", () => {
  const r = runner("feat/8-screen");
  const run = r.run("after-agent.sh", { KIND: "pr", NUMBER: "8", STATUS: "failure" });
  expect(run.status, run.stderr).toBe(0);
  expect(r.onServer("feat/8-screen")).toBe(r.left);
  expect(r.calls()).not.toContain("n'ont pas pu être poussés");
});

it("adds the last commits to a branch pushed earlier in the run (#2735)", () => {
  const r = runner();
  r.git(r.work, "push", "-q", "origin", "claude/issue-7");
  const last = r.commit("fix: the end");
  expect(r.run("push-left.sh").status).toBe(0);
  expect(r.onServer("claude/issue-7")).toBe(last);
});

it("does nothing when every commit was pushed", () => {
  const r = runner();
  r.git(r.work, "push", "-q", "origin", "claude/issue-7");
  r.refusePushes();
  expect(r.run("push-left.sh")).toMatchObject({ status: 0, stdout: "" });
});

it.each(["main", "feat/someone-else"])("never pushes %s", (branch) => {
  const r = runner(branch);
  const before = r.onServer(branch);
  expect(r.run("push-left.sh").status).toBe(1);
  expect(r.onServer(branch)).toBe(before);
});

it("never forces: a branch that moved on GitHub keeps its commits", () => {
  const r = runner();
  r.git(r.work, "checkout", "-q", "-b", "other", "main");
  const theirs = r.commit("fix: pushed by someone else");
  r.git(r.work, "push", "-q", "origin", "other:claude/issue-7");
  r.git(r.work, "checkout", "-q", "claude/issue-7");
  expect(r.run("push-left.sh").status).toBe(1);
  expect(r.onServer("claude/issue-7")).toBe(theirs);
});

it("runs no hook of the agent's clone and follows none of its URL rewrites with the token", () => {
  const r = runner();
  writeFileSync(join(r.work, ".git/hooks/pre-push"), `#!/bin/sh\ntouch "${r.work}/hooked"\n`, {
    mode: 0o755,
  });
  r.git(r.work, "config", "url.file:///elsewhere/.insteadOf", "file:///");
  expect(r.run("push-left.sh").status).toBe(0);
  expect(r.onServer("claude/issue-7")).toBe(r.left);
  expect(existsSync(join(r.work, "hooked"))).toBe(false);
});

it.each([
  { kind: "issue", number: "7", branch: "claude/issue-7", status: "success" },
  { kind: "issue", number: "7", branch: "claude/issue-7", status: "failure" },
  { kind: "pr", number: "8", branch: "feat/8-screen", status: "success" },
])(
  "tells the owner when GitHub refuses the push ($kind, $status) (#2735)",
  ({ kind, number, branch, status }) => {
    const r = runner(branch);
    r.refusePushes();
    if (kind === "issue" && status === "success") {
      const env = { BRANCH: branch, BASE: "main", TITLE: "Work" };
      expect(r.run("open-pr.sh", env, ["claude"]).status).toBe(1);
    }
    const run = r.run("after-agent.sh", { KIND: kind, NUMBER: number, STATUS: status });
    expect(run.status, run.stderr).toBe(0);
    expect(r.calls()).toContain("n'ont pas pu être poussés");
    expect(r.calls()).toContain(`issues/${number}/labels -f labels[]=agent:needs-answer`);
    expect(r.calls()).not.toContain("sans modification ni PR");
    expect(r.calls()).not.toContain("Ouvrir la PR");
  },
);
