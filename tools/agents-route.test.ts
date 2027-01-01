import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const label = (...names: string[]) => names.map((name) => ({ name }));

/** Runs ci/agents/route.sh on an @claude comment on issue #90 against a fake gh; nothing is written. */
function route({
  labels,
  issues = [],
  prs = [],
  milestones = [],
  pullRequest = false,
  prFiles = [],
  body = "@claude Décision : garde la règle.",
}: {
  labels: { name: string }[];
  issues?: { number: number; labels: { name: string }[] }[];
  prs?: {
    number: number;
    labels: { name: string }[];
    body: string;
    files?: { path: string }[];
    milestone?: { title: string };
  }[];
  /** Open milestones, the version to tag first. */
  milestones?: string[];
  pullRequest?: boolean;
  prFiles?: string[];
  body?: string;
}) {
  const dir = mkdtempSync(join(tmpdir(), "agents-route-"));
  for (const f of ["route.sh", "lib.sh"]) copyFileSync(`ci/agents/${f}`, join(dir, f));
  writeFileSync(join(dir, "probe.sh"), "#!/usr/bin/env bash\n");
  chmodSync(join(dir, "probe.sh"), 0o755);
  writeFileSync(join(dir, "issues.json"), JSON.stringify([{ number: 90, labels }, ...issues]));
  writeFileSync(join(dir, "prs.json"), JSON.stringify(prs));
  writeFileSync(join(dir, "milestones.txt"), milestones.map((m) => `${m}\t1\n`).join(""));
  writeFileSync(join(dir, "pr-files.txt"), prFiles.map((f) => `${f}\n`).join(""));
  writeFileSync(join(dir, "labels.txt"), labels.map((l) => l.name).join(","));
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case "$*" in
  *"issue list"*) cat "${dir}/issues.json" ;;
  *"pr list"*milestone*) cat "${dir}/prs.json" ;;
  *"pr list"*) jq 'map(del(.milestone))' "${dir}/prs.json" ;;
  *milestones*) cat "${dir}/milestones.txt" ;;
  *"pulls/90/files"*) cat "${dir}/pr-files.txt" ;;
  *"issues/comments?since"*) ;;
  *"issues/90 "*"pull_request"*) echo ${pullRequest} ;;
  *"issues/90 "*"labels"*) cat "${dir}/labels.txt" ;;
  *"issues/90 "*) echo "Body" ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  const output = join(dir, "output.txt");
  writeFileSync(output, "");
  const run = spawnSync("bash", [join(dir, "route.sh")], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      GITHUB_OUTPUT: output,
      AGENTS_OWNER: "owner",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
      EVENT: "issue_comment",
      ACTION: "created",
      BODY: body,
      SENDER: "owner",
      NUMBER: "90",
    },
  });
  expect(run.status).toBe(0);
  return run.stdout + run.stderr + readFileSync(output, "utf8");
}

it("holds an @claude comment on a zone:db issue while another one is with Claude (#1654)", () => {
  const out = route({
    labels: label("bug", "zone:db"),
    issues: [{ number: 91, labels: label("zone:db", "agent:working-claude") }],
  });
  expect(out).toContain("#90: waits for the migration in progress");
  expect(out).not.toContain("agent:working-claude");
});

it("holds an @claude comment on a zone:db issue while a PR adds a migration (#1654)", () => {
  const out = route({
    labels: label("bug", "zone:db"),
    prs: [
      {
        number: 92,
        labels: label("feature"),
        body: "Closes #89",
        files: [{ path: "supabase/migrations/20261214190000_spy.sql" }],
      },
    ],
  });
  expect(out).toContain("#90: waits for the migration in progress");
});

it("counts the migration of an agent:held PR only when it is of the version to tag (#3137)", () => {
  const withHeldPrOf = (title: string) =>
    route({
      labels: label("bug", "zone:db"),
      milestones: ["v0.77.1 Fixes", "v0.78.0 Next"],
      prs: [
        {
          number: 94,
          labels: label("bug", "agent:held"),
          body: "Closes #89",
          files: [{ path: "supabase/migrations/20261229073032_names.sql" }],
          milestone: { title },
        },
      ],
    });
  expect(withHeldPrOf("v0.77.1 Fixes")).toContain("#90: waits for the migration in progress");
  expect(withHeldPrOf("v0.78.0 Next")).toContain("agent:working-claude");
});

it("starts a zone:db issue whose own PR is the one adding the migration (#1654)", () => {
  const out = route({
    labels: label("bug", "zone:db"),
    prs: [{ number: 93, labels: label("zone:db"), body: "Part of #90" }],
  });
  expect(out).not.toContain("waits for the migration");
  expect(out).toContain("agent:working-claude");
});

it("starts an issue outside zone:db while a migration is in progress (#1654)", () => {
  const out = route({
    labels: label("bug"),
    issues: [{ number: 91, labels: label("zone:db", "agent:working-claude") }],
  });
  expect(out).not.toContain("waits for the migration");
  expect(out).toContain("agent:working-claude");
});

it("asks for a local database for a zone:db issue (#2221)", () => {
  expect(route({ labels: label("bug", "zone:db") })).toContain("database=true");
});

it("asks for a local database for a break check, which replays its attacks in pgTAP (#2221)", () => {
  expect(route({ labels: label("break-check") })).toContain("database=true");
});

it("asks for a local database for a PR that adds a migration without the label (#2221)", () => {
  const out = route({
    labels: label("bug"),
    pullRequest: true,
    prFiles: ["src/domain/scoring.ts", "supabase/migrations/20261223150000_quit.sql"],
  });
  expect(out).toContain("database=true");
});

it.each(["feature", "zone:app"])(
  "asks for a local database for a %s issue or PR, which may write an end-to-end spec (#2635)",
  (name) => {
    expect(route({ labels: label(name) })).toContain("database=true");
    expect(route({ labels: label(name), pullRequest: true })).toContain("database=true");
  },
);

it("asks for a local database for a PR that touches the end-to-end tests (#2635)", () => {
  const out = route({
    labels: label("bug"),
    pullRequest: true,
    prFiles: ["src/domain/scoring.ts", "e2e/final-result.spec.ts"],
  });
  expect(out).toContain("database=true");
});

it("starts no local database for the other issues and PRs (#2221)", () => {
  expect(route({ labels: label("bug") })).toContain("database=false");
  const pr = route({
    labels: label("bug", "zone:ci"),
    pullRequest: true,
    prFiles: ["src/domain/scoring.ts", "tools/e2e-fixtures.test.ts"],
  });
  expect(pr).toContain("database=false");
  expect(pr).not.toContain("database=true");
});

it("runs a security review on Sonnet, without a database, and on Opus for a p1 PR (#1360)", () => {
  const review = (...names: string[]) =>
    route({
      labels: label(...names),
      pullRequest: true,
      body: "@claude 🔐 Relecture sécurité\n<!-- agents:security-review diff=abc -->",
    });
  const out = review("zone:db", "p2");
  expect(out).toContain("model=claude-sonnet-5-6");
  expect(out).toContain("database=false");
  expect(out).toContain("claude=true");
  expect(out).not.toContain("Il ouvrira une PR");
  expect(review("zone:db", "p1")).toContain("model=claude-opus-5-6");
});
