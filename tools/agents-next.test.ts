import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const label = (...names: string[]) => names.map((name) => ({ name }));
const milestone = { title: "v0.13.1 Test" };

/** Runs ci/agents/next.sh against a fake gh that knows these issues; nothing is written. */
function next(
  issues: {
    number: number;
    labels: { name: string }[];
    assignees?: { login: string }[];
    body?: string;
  }[],
  {
    prs = [],
    milestones = [],
    merged = [],
    claimedAt = {},
    openIssues = [],
  }: {
    prs?: {
      number: number;
      labels: { name: string }[];
      body: string;
      files?: { path: string }[];
      milestone?: { title: string } | null;
    }[];
    milestones?: { title: string; open_issues: number; closed_issues: number }[];
    /** Merged PRs, newest first. */
    merged?: { number: number; body: string; mergedAt: string }[];
    /** When each issue last got agent:claude. */
    claimedAt?: Record<number, string>;
    /** Open issues outside the milestone (blockers). */
    openIssues?: number[];
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "agents-next-"));
  writeFileSync(join(dir, "state.json"), JSON.stringify(issues.map((i) => ({ ...i, milestone }))));
  writeFileSync(
    join(dir, "issues.json"),
    JSON.stringify(
      issues.map((i) => ({ ...i, title: `Issue ${i.number}`, body: i.body ?? "", blockedBy: [] })),
    ),
  );
  writeFileSync(join(dir, "prs.json"), JSON.stringify(prs));
  writeFileSync(join(dir, "merged.json"), JSON.stringify(merged));
  const open = [...issues.map((i) => i.number), ...openIssues];
  writeFileSync(
    join(dir, "milestones.txt"),
    milestones.map((m) => `${m.title}\t${m.open_issues}`).join("\n") +
      (milestones.length ? "\n" : ""),
  );
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
case "$*" in
  *"issue list"*--milestone*) cat "${dir}/issues.json" ;;
  *"issue list"*) cat "${dir}/state.json" ;;
  *"pr list"*"--state merged"*) cat "${dir}/merged.json" ;;
  *"pr list"*milestone*) cat "${dir}/prs.json" ;;
  *"pr list"*) jq 'map(del(.milestone))' "${dir}/prs.json" ;;
  *milestones*) cat "${dir}/milestones.txt" ;;
${Object.entries(claimedAt)
  .map(([n, at]) => `  *"issues/${n}/events"*) echo "${at}" ;;`)
  .join("\n")}
  *"issues/"*/events*) ;;
${open.map((n) => `  *"issues/${n} "*) echo open ;;`).join("\n")}
  *"issues/"*) echo closed ;;
esac
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  return execFileSync("bash", ["ci/agents/next.sh"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
    },
  });
}

it("skips an issue taken in a local session (agent:local), which holds no slot (#583)", () => {
  const out = next([
    { number: 10, labels: label("feature", "p1", "agent:local") },
    { number: 11, labels: label("feature", "p2") },
  ]);
  expect(out).toContain("Claude: 0 of 2 slot(s) busy");
  expect(out).toContain("Next: #11");
  expect(out).not.toContain("Next: #10");
});

it("picks an issue of the current milestone without the agent:ready label (#655)", () => {
  const out = next([{ number: 20, labels: label("feature", "p1") }]);
  expect(out).toContain("Next: #20");
});

it("never picks an issue held back by a label or assigned to a person (#655)", () => {
  const out = next([
    { number: 30, labels: label("feature", "p1", "agent:blocked") },
    { number: 31, labels: label("feature", "p1", "needs-human") },
    { number: 32, labels: label("feature", "p1", "after-ui") },
    { number: 33, labels: label("feature", "p1"), assignees: [{ login: "someone" }] },
  ]);
  expect(out).not.toContain("Next:");
  expect(out).toContain("Nothing ready in v0.13.1 Test.");
});

it("picks no feature while the milestone-plan issue is open (#655)", () => {
  const out = next([
    { number: 40, labels: label("milestone-plan") },
    { number: 41, labels: label("feature", "p1") },
  ]);
  expect(out).toContain("Next: #40");
  expect(out).toContain("#41: features wait for the milestone-plan");
  expect(out).not.toContain("Next: #41");
});

it("picks the features p1 first, then refactor-check, then docs-check (#655)", () => {
  const out = next([
    { number: 50, labels: label("docs-check") },
    { number: 51, labels: label("refactor-check") },
    { number: 52, labels: label("feature", "p2") },
    { number: 53, labels: label("feature", "p1") },
  ]);
  expect(out).toMatch(/Next: #53[\s\S]*Next: #52/);
  expect(out).not.toContain("Next: #51");
  expect(out).not.toContain("Next: #50");
});

it("picks refactor-check once no feature is left, docs-check after it (#655)", () => {
  expect(
    next([
      { number: 60, labels: label("refactor-check") },
      { number: 61, labels: label("docs-check") },
    ]),
  ).toContain("Next: #60");
  expect(next([{ number: 61, labels: label("docs-check") }])).toContain("Next: #61");
});

it("picks break-check after refactor-check and before docs-check", () => {
  const out = next([
    { number: 70, labels: label("refactor-check") },
    { number: 71, labels: label("break-check") },
    { number: 72, labels: label("docs-check") },
  ]);
  expect(out).toContain("Next: #70");
  expect(out).toContain("#71: break-check waits for refactor-check");
  expect(out).toContain("#72: docs-check waits for the rest");
  const later = next([
    { number: 71, labels: label("break-check") },
    { number: 72, labels: label("docs-check") },
  ]);
  expect(later).toContain("Next: #71");
  expect(later).toContain("#72: docs-check waits for the rest");
});

it("starts no zone:db issue while another one has an open PR (#1095)", () => {
  const out = next(
    [
      { number: 70, labels: label("feature", "p1", "zone:db") },
      { number: 71, labels: label("feature", "p2") },
    ],
    { prs: [{ number: 80, labels: label("zone:db"), body: "Closes #69" }] },
  );
  expect(out).toContain("#70: waits for the migration in progress");
  expect(out).toContain("Next: #71");
});

it("starts one zone:db issue at a time (#1095)", () => {
  const out = next([
    { number: 72, labels: label("feature", "p1", "zone:db") },
    { number: 73, labels: label("feature", "p2", "zone:db") },
  ]);
  expect(out).toContain("Next: #72");
  expect(out).toContain("#73: waits for the migration in progress");
});

it("ignores a zone:db PR held for a later tag (#1062)", () => {
  const out = next([{ number: 74, labels: label("feature", "p1", "zone:db") }], {
    milestones: [
      { title: "v0.13.1 Test", open_issues: 1, closed_issues: 0 },
      { title: "v0.14 Later", open_issues: 1, closed_issues: 0 },
    ],
    prs: [
      {
        number: 81,
        labels: label("zone:db", "agent:held"),
        body: "Closes #68",
        milestone: { title: "v0.14 Later" },
      },
    ],
  });
  expect(out).toContain("Next: #74");
});

it.each([
  ["of the version to tag", milestone],
  ["without a milestone", null],
])("counts the migration of a PR %s that is still agent:held after the tag (#3137)", (_, of) => {
  // v0.77.0 was tagged, #3110 (v0.77.1) was not released yet: #2953 (zone:db) started too early.
  const out = next([{ number: 2953, labels: label("bug", "p1", "zone:db") }], {
    milestones: [{ title: milestone.title, open_issues: 2, closed_issues: 0 }],
    prs: [
      {
        number: 3110,
        labels: label("bug", "agent:held"),
        body: "Closes #3073",
        files: [{ path: "supabase/migrations/20261229073032_names.sql" }],
        milestone: of,
      },
    ],
  });
  expect(out).toContain("#2953: waits for the migration in progress");
  expect(out).not.toContain("Next: #2953");
});

it("works one version ahead of the version waiting for its tag (#1062)", () => {
  const out = next([{ number: 75, labels: label("feature", "p1") }], {
    milestones: [
      { title: "v0.13 Done", open_issues: 0, closed_issues: 4 },
      { title: "v0.13.1 Test", open_issues: 1, closed_issues: 0 },
    ],
  });
  expect(out).toContain("Next: #75");
});

it("works through a patch milestone of REX actions without steering issues (#1635)", () => {
  const out = next(
    [
      { number: 77, labels: label("chore", "zone:ci", "p2") },
      { number: 78, labels: label("docs", "p2") },
    ],
    {
      milestones: [
        { title: "v0.13.1 Test", open_issues: 2, closed_issues: 0 },
        { title: "v0.13.2 Next", open_issues: 3, closed_issues: 1 },
      ],
    },
  );
  expect(out).toContain("Next: #77 (v0.13.1 Test)");
  expect(out).toContain("Next: #78 (v0.13.1 Test)");
  expect(out).not.toContain("wait");
});

it("starts nothing two versions ahead of the version waiting for its tag (#1062)", () => {
  const out = next([{ number: 76, labels: label("feature", "p1") }], {
    milestones: [
      { title: "v0.12 Done", open_issues: 0, closed_issues: 4 },
      { title: "v0.12.5 Held", open_issues: 2, closed_issues: 1 },
      { title: "v0.13.1 Test", open_issues: 1, closed_issues: 0 },
    ],
  });
  expect(out).toContain("more than one version ahead of v0.12 Done");
  expect(out).not.toContain("Next:");
});

it("starts no zone:db issue while a PR without the label adds a migration", () => {
  const out = next([{ number: 77, labels: label("feature", "p1", "zone:db") }], {
    prs: [
      {
        number: 82,
        labels: label("feature"),
        body: "Closes #67",
        files: [{ path: "supabase/migrations/20261130090000_search.sql" }],
      },
    ],
  });
  expect(out).toContain("#77: waits for the migration in progress");
  expect(out).not.toContain("Next: #77");
});

it("starts the database work of the next version only after the tag of the one before", () => {
  const out = next(
    [
      { number: 78, labels: label("feature", "p1", "zone:db") },
      { number: 79, labels: label("feature", "p2") },
    ],
    {
      milestones: [
        { title: "v0.13 Done", open_issues: 0, closed_issues: 4 },
        { title: "v0.13.1 Test", open_issues: 2, closed_issues: 0 },
      ],
    },
  );
  expect(out).toContain("#78: waits for the tag of v0.13 Done");
  expect(out).toContain("Next: #79");
});

it("gives back to the queue an issue whose Part of PR is merged and whose rest waits for an open issue (#1653)", () => {
  // v0.46: #1305's PR was only "Part of #1305" (its rest needs #1306); merged, #1305 kept
  // agent:claude and held the migration lock, so #1518 and #1637 (zone:db) waited.
  const out = next(
    [
      {
        number: 1305,
        labels: label("feature", "p2", "zone:db", "agent:claude"),
        body: "Blocked by #1306",
      },
      { number: 1518, labels: label("bug", "p1", "zone:db") },
      { number: 1637, labels: label("bug", "p2", "zone:db") },
    ],
    {
      merged: [{ number: 1638, body: "Part of #1305", mergedAt: "2026-12-14T10:00:00Z" }],
      claimedAt: { 1305: "2026-12-14T08:00:00Z" },
      openIssues: [1306],
    },
  );
  expect(out).toContain('#1305: its "Part of" PR is merged, back in the queue');
  expect(out).toContain("Claude: 0 of 2 slot(s) busy");
  expect(out).toContain("#1305: blocked by #1306");
  expect(out).toContain("Next: #1518");
  expect(out).toContain("#1637: waits for the migration in progress");
});

it("keeps the claim of an issue given to Claude again after its Part of PR was merged (#1653)", () => {
  const out = next([{ number: 1305, labels: label("feature", "p2", "zone:db", "agent:claude") }], {
    merged: [{ number: 1638, body: "Part of #1305", mergedAt: "2026-12-14T10:00:00Z" }],
    claimedAt: { 1305: "2026-12-14T11:00:00Z" },
  });
  expect(out).not.toContain("back in the queue");
  expect(out).toContain("Claude: 1 of 2 slot(s) busy");
});

it("keeps the claim while a run or an open PR works on the issue (#1653)", () => {
  const merged = [{ number: 1638, body: "Part of #1305", mergedAt: "2026-12-14T10:00:00Z" }];
  const claimedAt = { 1305: "2026-12-14T08:00:00Z" };
  const running = next(
    [{ number: 1305, labels: label("feature", "agent:claude", "agent:working-claude") }],
    { merged, claimedAt },
  );
  expect(running).not.toContain("back in the queue");
  const inPr = next([{ number: 1305, labels: label("feature", "agent:claude") }], {
    merged,
    claimedAt,
    prs: [{ number: 1700, labels: label("feature"), body: "Part of #1305" }],
  });
  expect(inPr).not.toContain("back in the queue");
});

it("gives back an issue whose rest is free to go, which is picked again (#1577, #1653)", () => {
  const out = next([{ number: 1305, labels: label("feature", "p2", "agent:claude") }], {
    merged: [
      { number: 1638, body: "Part of #13050\nPart of #1305.", mergedAt: "2026-12-14T10:00:00Z" },
    ],
    claimedAt: { 1305: "2026-12-14T08:00:00Z" },
  });
  expect(out).toContain("back in the queue");
  expect(out).toContain("Next: #1305");
});
