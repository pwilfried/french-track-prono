import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

const sha = "abcdef1234567890";

/** A full e2e pass against pre-production: its commit, when it started, how it ended. */
type Pass = {
  sha?: string;
  at?: string;
  title?: string;
  state?: "success" | "failure" | "cancelled" | "timed_out" | "running";
  id?: number;
  /** It stopped before any test on a starved pre-production database (#2084). */
  slow?: boolean;
  /** It stopped before any test on a refused access to that database (#2723). */
  refused?: boolean;
  /** When it ended (updated_at). */
  endedAt?: string;
};

/** The owner's go (#…, 22 Nov 2026): the « Go prod » issue, or none yet. */
type Go = { state: "open" | "completed" | "not_planned"; sha?: string } | null;

/** The last closing of the go issue (#2722): by default the owner's own click. */
type Closing = { by?: string; closer?: "PullRequest" | "Commit" | "ProjectV2"; reason?: string };

/**
 * Runs ci/agents/release.sh against a fake gh that answers the GitHub API from these fixtures
 * (through the same --jq filters); writes are only printed (DRY_RUN). v0.17 is finished, its last
 * issue closed at 18:00. A run name ending with "!" failed, one ending with "…" is still going.
 */
function release({
  runs,
  e2e,
  go,
  description,
  sameCommit,
  launch,
  changed,
  regressionClosedAt,
  patch,
  milestones,
  openIssues,
  comments,
  closedListed,
  behind,
  vercelPaused,
  shipped,
  goComments,
  closing,
  defects,
  breakCheck,
  notices,
  ciLog,
  mainMoves,
}: {
  runs?: string[];
  e2e?: Pass[];
  go?: Go;
  description?: string;
  sameCommit?: boolean;
  /** Open issues of the launch checklist (#1358): none by default. */
  launch?: number[];
  /** Files changed between the old failed pass and main (#1396). */
  changed?: string[];
  /** When the milestone's pre-production failure issue (#1527) was closed, if it was. */
  regressionClosedAt?: string;
  /** The version is the patch milestone of v0.17.0's REX actions (#1635), tagged v0.17.1. */
  patch?: boolean;
  /** Every milestone title, open or closed (the REX picks a free patch number, #1635). */
  milestones?: string[];
  /** Issues still open in the milestone: none by default; `regression` ones a failed pass filed. */
  openIssues?: { number: number; regression?: boolean }[];
  /** Repository comments since the previous tag (agents' markers: PR sent back, quota, #1697); null: unreadable. */
  comments?: string[] | null;
  /** false: the milestone counts its closed issues, but the list does not show them yet (#1719). */
  closedListed?: boolean;
  /** Commits the version's last merged PR is not in (#1719). */
  behind?: string[];
  /** The Vercel team is paused: every page answers DEPLOYMENT_PAUSED. */
  vercelPaused?: boolean;
  /** Files changed since the previous tag (#2294): an app page by default; null: unreadable. */
  shipped?: (string | { filename: string; previous_filename: string })[] | null;
  /** Comments already on the go issue. */
  goComments?: string[];
  /** How the go issue was closed (#2722); null: GitHub does not say. */
  closing?: Closing | null;
  /** Issues of defects seen by the security reviews (#3206): none by default; null: unreadable. */
  defects?: { number: number; pr: number; state?: "open" | "closed"; by?: string }[] | null;
  /** Comments on the version's closed break check (#91); none by default: the version has none. */
  breakCheck?: { by?: string; body: string }[];
  /** Issues already saying that a red main holds a version (#3360): none by default; null: unreadable. */
  notices?: { number: number; sha: string; state?: "open" | "closed"; by?: string }[] | null;
  /** The log of main's failed jobs. */
  ciLog?: string;
  /** Another PR is merged into main right after the script read its last commit. */
  mainMoves?: boolean;
} = {}) {
  const latest = patch ? "v0.17.0" : "v0.16.0";
  const tag = patch ? "v0.17.1" : "v0.17.0";
  const title = patch ? "v0.17.1 Actions du REX v0.17.0" : "v0.17 Ligues thématiques";
  // By default the owner has given the go on the commit of the first green pass.
  const passed = (e2e ?? [{}]).filter((pass) => (pass.state ?? "success") === "success").at(-1);
  const goes =
    go === null
      ? []
      : [
          {
            number: 90,
            state: (go?.state ?? "completed") === "open" ? "open" : "closed",
            state_reason: go?.state === "open" ? null : (go?.state ?? "completed"),
            body: `ready\n<!-- release-go:${tag} -->\n<!-- release-sha:${go?.sha ?? passed?.sha ?? sha} -->`,
          },
        ];
  const shippedFiles =
    shipped === null
      ? {}
      : {
          files: (shipped ?? ["src/app/page.tsx", "ci/agents/lib.sh"]).map((file) =>
            typeof file === "string" ? { filename: file } : file,
          ),
        };
  const noticeIssues = (notices ?? []).map(({ number, sha: red, state, by }) => ({
    number,
    state: state ?? "open",
    user: { login: by ?? "github-actions[bot]" },
    body: `main est rouge\n<!-- agents:main-red-version sha=${red} -->`,
  }));
  const dir = mkdtempSync(join(tmpdir(), "agents-release-"));
  const api: Record<string, unknown> = {
    "repos/owner/repo/tags?per_page=100": [{ name: latest }],
    "repos/owner/repo/milestones?state=open&per_page=100": [
      { title, number: 7, open_issues: (openIssues ?? []).length, closed_issues: 5 },
    ],
    "repos/owner/repo/issues?milestone=7&state=open&per_page=100": (openIssues ?? []).map(
      ({ number, regression }) => ({
        number,
        body: regression ? "Échec en préprod\n<!-- preprod-regression:0123456789ab -->" : "To do",
      }),
    ),
    "repos/owner/repo/commits/main": { sha },
    [`repos/owner/repo/actions/runs?head_sha=${sha}&event=push&per_page=100`]: {
      workflow_runs: (runs ?? ["CI", "Pre-production"]).map((run, i) => ({
        id: 800 + i,
        html_url: `https://github.com/owner/repo/actions/runs/${800 + i}`,
        name: run.replace(/[!…]$/, ""),
        status: run.endsWith("…") ? "in_progress" : "completed",
        conclusion: run.endsWith("!") ? "failure" : run.endsWith("…") ? null : "success",
      })),
    },
    "repos/owner/repo/issues?milestone=7&state=closed&per_page=100": [
      ...(closedListed === false
        ? []
        : [
            { closed_at: "2026-11-15T17:00:00Z" },
            // The version's last merged PR (agents' PRs take their issue's milestone).
            {
              number: 42,
              closed_at: "2026-11-15T17:59:00Z",
              pull_request: { merged_at: "2026-11-15T17:59:00Z" },
            },
            { closed_at: "2026-11-15T18:00:00Z" },
            ...(breakCheck
              ? [
                  {
                    number: 91,
                    closed_at: "2026-11-15T17:30:00Z",
                    labels: [{ name: "docs" }, { name: "break-check" }],
                  },
                ]
              : []),
          ]),
      ...(regressionClosedAt
        ? [
            {
              closed_at: regressionClosedAt,
              body: "Échec en préprod\n<!-- preprod-regression:0123456789ab -->",
            },
          ]
        : []),
    ],
    // Full e2e passes against pre-production, newest first (#743, #967).
    "repos/owner/repo/actions/workflows/preprod.yml/runs?event=workflow_dispatch&branch=main&per_page=20":
      {
        workflow_runs: (e2e ?? [{}]).map((pass) => ({
          display_title: pass.title ?? "Pre-production e2e",
          id: pass.id ?? 555,
          head_sha: pass.sha ?? sha,
          created_at: pass.at ?? "2026-11-15T19:00:00Z",
          status: pass.state === "running" ? "in_progress" : "completed",
          conclusion: pass.state === "running" ? null : (pass.state ?? "success"),
          updated_at: pass.endedAt ?? "2026-11-15T19:40:00Z",
        })),
      },
    // The jobs of the failed passes and their annotations (#2084).
    ...Object.fromEntries(
      (e2e ?? [])
        .filter((pass) => pass.state === "failure")
        .flatMap((pass) => {
          const id = pass.id ?? 555;
          return [
            [`repos/owner/repo/actions/runs/${id}/jobs`, { jobs: [{ id: id * 10 }] }],
            [
              `repos/owner/repo/check-runs/${id * 10}/annotations`,
              pass.slow
                ? [{ title: "Process completed" }, { title: "preprod-db-slow" }]
                : pass.refused
                  ? [{ title: "preprod-db-refused" }]
                  : [],
            ],
          ];
        }),
    ),
    "repos/owner/repo/milestones?state=all&per_page=100": (milestones ?? [title]).map((t) => ({
      title: t,
    })),
    [`repos/owner/repo/compare/${latest}...0ld5ha0000000000`]: {
      ...shippedFiles,
      commits: [{ commit: { message: "feat: add a screen (#41)" } }],
    },
    // No commit when the previous version is tagged on this very commit (#1223).
    [`repos/owner/repo/compare/${latest}...${sha}`]: {
      ...shippedFiles,
      commits: sameCommit
        ? []
        : [
            { commit: { message: "feat: add a screen (#41)" } },
            { commit: { message: "chore: tidy the scripts (#42)" } },
          ],
    },
    "repos/owner/repo/compare/0ld5ha0000000000...abcdef1234567890": {
      files: (changed ?? ["src/app/page.tsx"]).map((filename) => ({ filename })),
    },
    "repos/owner/repo/pulls/41/files?per_page=100": [{ filename: "src/app/page.tsx" }],
    "repos/owner/repo/pulls/42/files?per_page=100": [{ filename: "ci/agents/lib.sh" }],
    "repos/owner/repo/pulls/41": { title: "feat: add a screen" },
    "repos/owner/repo/pulls/42": {
      title: "chore: tidy the scripts",
      merge_commit_sha: "m3rge00000000000",
    },
    ...Object.fromEntries(
      [sha, "0ld5ha0000000000"].map((s) => [
        `repos/owner/repo/compare/m3rge00000000000...${s}`,
        { status: (behind ?? []).includes(s) ? "behind" : "ahead" },
      ]),
    ),
    "repos/owner/repo/milestones/7": {
      description: description ?? "It works when the league is themed.",
    },
    "repos/owner/repo/issues?state=all&labels=release-go&per_page=100": goes,
    "repos/owner/repo/issues/91/comments": (breakCheck ?? []).map(({ by, body }) => ({
      user: { login: by ?? "claude[bot]" },
      body,
    })),
    ...(defects === null
      ? {}
      : {
          "repos/owner/repo/issues?state=all&labels=bug&per_page=100": [
            { number: 60, state: "open", title: "A bug", user: { login: "boss" } },
            ...(defects ?? []).map(({ number, pr, state, by }) => ({
              number,
              state: state ?? "open",
              title: `Defects outside security seen by the review of #${pr}`,
              user: { login: by ?? "github-actions[bot]" },
            })),
          ],
        }),
    "repos/owner/repo/issues/90/comments": (goComments ?? []).map((body) => ({ body })),
    ...(closing === null
      ? {}
      : {
          graphql: {
            data: {
              repository: {
                issue: {
                  timelineItems: {
                    nodes: [
                      {
                        id: "CE_1",
                        stateReason: closing?.reason ?? "COMPLETED",
                        actor: { login: closing?.by ?? "boss" },
                        closer: closing?.closer ? { __typename: closing.closer } : null,
                      },
                    ],
                  },
                },
              },
            },
          },
        }),
    [`repos/owner/repo/commits/${latest}`]: {
      commit: { committer: { date: "2026-11-10T08:00:00Z" } },
    },
    ...(comments === null
      ? {}
      : {
          "repos/owner/repo/issues/comments?since=2026-11-10T08:00:00Z&per_page=100": (
            comments ?? []
          ).map((body) => ({ body })),
        }),
    ...(notices === null
      ? {}
      : {
          "repos/owner/repo/issues?state=open&labels=needs-human&per_page=100": noticeIssues.filter(
            ({ state }) => state === "open",
          ),
          "repos/owner/repo/issues?state=all&labels=needs-human&per_page=100": noticeIssues,
        }),
    "repos/owner/repo/issues?state=open&labels=launch-checklist&per_page=100": (launch ?? []).map(
      (number) => ({ number }),
    ),
  };
  writeFileSync(join(dir, "api.json"), JSON.stringify(api));
  writeFileSync(join(dir, "ci.log"), ciLog ?? "");
  if (mainMoves) writeFileSync(join(dir, "moves"), "");
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
# A path without a fixture fails, as a missing file does (docs/rex/<tag>.md).
set -o pipefail
[ "$1 $2" = "run view" ] && { cat "${dir}/ci.log"; exit; }
[ "$1" = api ] || exit 0
shift
path="" jq_filter="."
while [ $# -gt 0 ]; do
  case $1 in
    --jq) jq_filter=$2; shift 2 ;;
    --paginate) shift ;;
    -X | -f | -F) shift 2 ;;
    *) path=$1; shift ;;
  esac
done
if [ "$path" = repos/owner/repo/commits/main ] && [ -e "${dir}/moves" ]; then
  [ -e "${dir}/moved" ] && { echo fedcba0987654321; exit; }
  touch "${dir}/moved"
fi
jq -c --arg p "$path" '.[$p] // error("no fixture for " + $p)' "${dir}/api.json" | jq -r "$jq_filter"
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  // No real request to the pre-production site.
  writeFileSync(
    join(dir, "curl"),
    `#!/usr/bin/env bash\necho "${vercelPaused ? "503 DEPLOYMENT_PAUSED" : "200 French Track Prono"}"\n`,
  );
  chmodSync(join(dir, "curl"), 0o755);
  // stdout, then the writes DRY_RUN printed instead of doing them (stderr).
  const run = spawnSync("bash", ["ci/agents/release.sh"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      AGENTS_OWNER: "boss",
      DRY_RUN: "1",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
      RELEASE_NOW: "2026-11-15T21:00:00Z",
    },
  });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout + run.stderr;
}

it("asks the owner for a go once the version is green in pre-production, without tagging", () => {
  const out = release({ go: null });
  expect(out).toContain("Go prod v0.17.0");
  expect(out).toContain("--label release-go");
  expect(out).toContain("- [ ] #41 feat: add a screen");
  expect(out).not.toContain("#42 ");
  expect(out).toContain("release-sha:abcdef1234567890");
  expect(out).toContain("waiting for the owner's go");
  expect(out).not.toContain("Tagging");
});

it("keeps waiting while the go issue is open", () => {
  const out = release({ go: { state: "open" } });
  expect(out).toContain("waits for the owner's go (#90)");
  expect(out).not.toContain("issue create");
  expect(out).not.toContain("Tagging");
});

it("does not tag while the Vercel team is paused, even with the go: the migrations would go alone", () => {
  const out = release({ vercelPaused: true });
  expect(out).toContain("no tag until it answers again");
  expect(out).not.toContain("Tagging");
  expect(out).not.toContain("refs/tags/");
  expect(out).not.toContain("state=closed");
});

it("does not tag a version whose go was refused", () => {
  const out = release({ go: { state: "not_planned" } });
  expect(out).toContain("go refused");
  expect(out).not.toContain("Tagging");
});

it("tags the commit of the go once the owner closed the go issue", () => {
  const out = release();
  expect(out).toContain("Tagging v0.17.0 on abcdef1 (go in #90)");
  expect(out).toContain("refs/tags/v0.17.0");
  expect(out).not.toContain("--label release-go");
  expect(out).toContain("milestones/7 -f state=closed");
  expect(out).toContain("v0.17.0 tagged");
});

it.each<[string, Closing]>([
  ["an agent closed", { by: "claude" }],
  ["the merge of a PR by the owner closed", { closer: "PullRequest" }],
  ["a commit of the owner closed", { closer: "Commit" }],
  // Break check of v0.72.1.
  ["a project board closed", { closer: "ProjectV2" }],
  ["a deleted account closed", { by: "" }],
  ["an account named like the owner closed", { by: "bos" }],
  ["the owner refused, then someone marked as completed", { reason: "NOT_PLANNED" }],
])("does not take for a go an issue that %s, and tells the owner (#2722)", (_, closing) => {
  const out = release({ closing });
  expect(out).toContain("issues/90/comments -f body=@boss");
  expect(out).toContain("is not the owner's go");
  expect(out).not.toContain("Tagging");
  expect(out).not.toContain("refs/tags/");
});

it("tells the owner only once per closing that it is not a go (#2722)", () => {
  const goComments = ["Pas un go\n<!-- agents:go-not-owner CE_1 -->"];
  const out = release({ closing: { by: "claude" }, goComments });
  expect(out).toContain("is not the owner's go");
  expect(out).not.toContain("issues/90/comments -f body=");
  expect(out).not.toContain("Tagging");
});

it("tells the owner again when an agent closed the go issue another time (#2722)", () => {
  const goComments = ["Pas un go\n<!-- agents:go-not-owner CE_0 -->"];
  const out = release({ closing: { by: "claude" }, goComments });
  expect(out).toContain("issues/90/comments -f body=@boss");
});

it("waits for the next sweep, without a word to the owner, when the closing is unreadable (#2722)", () => {
  const out = release({ closing: null });
  expect(out).toContain("cannot read who closed #90");
  expect(out).not.toContain("issues/90/comments -f body=");
  expect(out).not.toContain("Tagging");
});

it("waits for the next sweep when the pre-production deploy of main's commit failed", () => {
  const out = release({ runs: ["CI", "Pre-production!"], e2e: [] });
  expect(out).toContain("the pre-production deploy of abcdef1 failed: no tag");
  expect(out).not.toContain("Tagging");
});

it("waits while the pre-production deploy of main's commit is still going", () => {
  const out = release({ runs: ["CI", "Pre-production…"], e2e: [] });
  expect(out).toContain("main's runs are still going");
  expect(out).not.toContain("Tagging");
});

it("tags a finished version when there is no pre-production run on main's commit", () => {
  const out = release({ runs: ["CI"], e2e: [] });
  expect(out).toContain("Tagging v0.17.0 on abcdef1");
});

it("does not tag while main's CI is red", () => {
  const out = release({ runs: ["CI!", "Pre-production"], e2e: [] });
  expect(out).toContain("main is red");
  expect(out).not.toContain("Tagging");
});

const redMain = { runs: ["CI!", "Pre-production"], e2e: [] };

it("tells the owner that a red main holds a finished version, with the run and its failed tests (#3360)", () => {
  const out = release({
    ...redMain,
    ciLog:
      "checks\tTest\t2027-01-02T05:55:00Z  FAIL  src/infra/preprod-owner.test.ts > keeps the owner\n",
  });
  expect(out).toContain("issue create -R owner/repo --label needs-human --title");
  expect(out).toContain("@boss v0.17.0 est finie, mais `main` est rouge sur abcdef1");
  expect(out).toContain("- [CI](https://github.com/owner/repo/actions/runs/800) (failure)");
  expect(out).not.toContain("actions/runs/801)");
  expect(out).toContain("- `src/infra/preprod-owner.test.ts > keeps the owner`");
  expect(out).toContain("<!-- agents:main-red-version sha=abcdef1234567890 -->");
  expect(out).not.toMatch(/rerun|dispatches|--milestone/);
});

it("still tells the owner when the log names no failed test (#3360)", () => {
  const out = release(redMain);
  expect(out).toContain("issue create");
  expect(out).toContain("aucun test reconnu dans le journal");
});

it("tells the owner when main's pre-production run holds the version (#3360)", () => {
  const out = release({ runs: ["CI", "Pre-production!"], e2e: [] });
  expect(out).toContain("- [Pre-production](https://github.com/owner/repo/actions/runs/801)");
});

it.each(["open", "closed"] as const)(
  "says only once per commit that main is red, the notice being %s (#3360)",
  (state) => {
    const out = release({ ...redMain, notices: [{ number: 95, sha, state }] });
    expect(out).toContain("main is red");
    expect(out).not.toContain("issue create");
    expect(out).not.toContain("issues/95");
  },
);

it("says it again on another red commit, and closes the older notice as outdated (#3360)", () => {
  const out = release({ ...redMain, notices: [{ number: 95, sha: "0123456789abcdef" }] });
  expect(out).toContain("issue create");
  expect(out).toContain("issues/95 -f state=closed -f state_reason=not_planned");
  expect(out).toContain("issues/95/comments -f body=Dépassé");
});

it("closes the notice once main is green again (#3360)", () => {
  // Same commit, its failed jobs run again by hand; also while the version got a new open issue.
  for (const more of [{}, { openIssues: [{ number: 1700 }] }]) {
    const out = release({ e2e: [], notices: [{ number: 95, sha }], ...more });
    expect(out).toContain("issues/95 -f state=closed -f state_reason=completed");
    expect(out).toContain("issues/95/comments -f body=`main` est de nouveau vert");
  }
});

it("keeps the notice while main's runs are still going, and never closes someone else's (#3360)", () => {
  const going = release({ runs: ["CI…"], e2e: [], notices: [{ number: 95, sha }] });
  expect(going).not.toContain("issues/95");
  const foreign = release({ e2e: [], notices: [{ number: 95, sha, by: "someone" }] });
  expect(foreign).not.toContain("issues/95");
});

it("says nothing of a red main that does not hold a version (#3360)", () => {
  expect(release({ ...redMain, openIssues: [{ number: 1700 }] })).not.toContain("issue create");
  // The green pass of an older commit is the one to tag.
  const passed = release({ ...redMain, e2e: [{ sha: "0ld5ha0000000000" }] });
  expect(passed).toContain("Tagging v0.17.0 on 0ld5ha0");
  expect(passed).not.toContain("main` est rouge");
});

it("waits for all of main's runs before telling the owner, so that no failure is left out (#3360)", () => {
  const out = release({ runs: ["CI…", "Pre-production!"], e2e: [] });
  expect(out).not.toContain("issue create");
});

it("says nothing of a commit that main has just left: its CI is cancelled by the next one (#3360)", () => {
  const out = release({ ...redMain, mainMoves: true });
  expect(out).toContain("main is red");
  expect(out).not.toContain("issue create");
});

it("waits for the next sweep to tell the owner when the notices cannot be read (#3360)", () => {
  const out = release({ ...redMain, notices: null });
  expect(out).toContain("main is red");
  expect(out).not.toContain("issue create");
});

it("starts the full e2e suite against pre-production once, before the tag (#743)", () => {
  const out = release({ e2e: [] });
  expect(out).toContain("actions/workflows/preprod.yml/dispatches -f ref=main -f inputs[e2e]=true");
  expect(out).not.toContain("Tagging");
});

it("waits while the full e2e suite runs against pre-production", () => {
  const out = release({ e2e: [{ state: "running" }] });
  expect(out).toContain("full e2e suite against pre-production is running");
  expect(out).not.toContain("dispatches");
  expect(out).not.toContain("Tagging");
});

it("does not tag nor start the suite again when the full e2e suite failed on main's commit", () => {
  const out = release({ e2e: [{ state: "failure" }] });
  expect(out).toContain("the full e2e suite against pre-production failed on abcdef1: no tag");
  expect(out).not.toContain("dispatches");
  expect(out).not.toContain("Tagging");
});

it("waits after a pass stopped on a starved pre-production database, without counting it (#2084)", () => {
  const out = release({
    e2e: [{ state: "failure", slow: true, endedAt: "2026-11-15T20:50:00Z" }],
  });
  expect(out).toContain("the pre-production database was starved during the last e2e pass");
  expect(out).toContain("next pass in 20 min at most");
  expect(out).not.toContain("failed on abcdef1: no tag");
  expect(out).not.toContain("dispatches");
});

it("starts a full pass on the same commit once the starved database had time to recover", () => {
  const out = release({
    e2e: [
      { state: "failure", slow: true, id: 556, endedAt: "2026-11-15T20:00:00Z" },
      { state: "failure", slow: true, id: 555, endedAt: "2026-11-15T19:00:00Z" },
    ],
  });
  expect(out).toContain("Not counted, the pre-production database was starved");
  expect(out).toContain("dispatches -f ref=main -f inputs[e2e]=true");
  expect(out).not.toContain("failed_run");
  expect(out).not.toContain("failed on abcdef1: no tag");
});

it("still counts a pass that failed on its tests after a starved one", () => {
  const out = release({
    e2e: [
      { state: "failure", id: 556, at: "2026-11-15T20:00:00Z" },
      { state: "failure", slow: true, id: 555 },
    ],
  });
  expect(out).toContain("failed on abcdef1: no tag");
  expect(out).not.toContain("dispatches");
});

// Break check of v0.72.1: started again every 30 min, a pass with a refused token would never end.
it("starts no other pass on the same commit after a refused access, even hours later", () => {
  const out = release({
    go: null,
    e2e: [{ state: "failure", refused: true, endedAt: "2026-11-15T19:05:00Z" }],
  });
  expect(out).toContain("failed on abcdef1: no tag");
  expect(out).not.toContain("dispatches");
  expect(out).not.toContain("Go prod v0.17.0");
});

it("asks for the go once the owner fixed a refused access and started a pass by hand", () => {
  const out = release({
    go: null,
    e2e: [
      { id: 556, at: "2026-11-15T20:00:00Z" },
      { id: 555, state: "failure", refused: true },
    ],
  });
  expect(out).toContain("Go prod v0.17.0");
  expect(out).not.toContain("flaky");
});

// Break check of v0.72: only a pass stopped by the probe is « slow »; a real error never gets a go.
it.each(["failure", "cancelled", "timed_out"] as const)(
  "neither asks for a go nor starts again after a pass that ended as %s on main's commit",
  (state) => {
    const out = release({ go: null, e2e: [{ state }] });
    expect(out).toContain("no tag");
    expect(out).not.toContain("issue create");
    expect(out).not.toContain("dispatches");
    expect(out).not.toContain("Tagging");
  },
);

it("tags the commit the full suite passed on, even when main has moved on since (#967)", () => {
  const out = release({ runs: ["CI", "Pre-production…"], e2e: [{ sha: "0ld5ha0000000000" }] });
  expect(out).toContain("Tagging v0.17.0 on 0ld5ha0");
  expect(out).toContain("object=0ld5ha0000000000");
  expect(out).not.toContain("dispatches");
});

it("ignores a pass started before the version's last issue closed, and starts a new one", () => {
  const out = release({ e2e: [{ at: "2026-11-15T17:30:00Z" }] });
  expect(out).toContain("dispatches -f ref=main -f inputs[e2e]=true");
  expect(out).not.toContain("Tagging");
});

it("starts a new pass on main's newer commit after a failed one on an older commit", () => {
  const out = release({ e2e: [{ sha: "0ld5ha0000000000", state: "failure" }] });
  expect(out).toContain("dispatches -f ref=main -f inputs[e2e]=true");
  expect(out).not.toContain("Tagging");
});

it("tags the first green pass of the version, not a later one still running (#969)", () => {
  const out = release({
    runs: ["CI", "Pre-production"],
    e2e: [{ state: "running", at: "2026-11-15T20:00:00Z" }, { sha: "0ld5ha0000000000" }],
  });
  expect(out).toContain("Tagging v0.17.0 on 0ld5ha0");
});

/** A tooling milestone with a go given ahead (#1635), its go issue still open. */
const advanceGo = {
  patch: true,
  go: { state: "open" as const },
  description: "It works when the chain is fixed.\nGo prod : donné",
};

it("takes a go given ahead in the milestone's description and tags at once", () => {
  // The chain has just closed the issue itself: GitHub may not list that closing yet (#2722).
  const out = release({
    ...advanceGo,
    shipped: ["ci/agents/lib.sh", "docs/SETUP.md"],
    closing: null,
  });
  expect(out).toContain("issues/90 -f state=closed -f state_reason=completed");
  expect(out).toContain("Tagging v0.17.1 on abcdef1 (go in #90)");
});

it.each([
  "ci/agents/release.sh",
  "docs/SETUP.md",
  "tools/agents-release.test.ts",
  "e2e/manager.spec.ts",
  "tools/fixtures/package.json",
])("keeps the go given ahead when only %s changed (#2721)", (file) => {
  const out = release({ ...advanceGo, shipped: [file] });
  expect(out).toContain("Tagging v0.17.1 on abcdef1 (go in #90)");
});

it("tags at a later sweep on a go given ahead that the chain closed with AGENTS_PAT (#2722)", () => {
  // The PAT's login is one of the owners (lib.sh).
  const out = release({ ...advanceGo, go: { state: "completed" }, closing: { by: "boss" } });
  expect(out).toContain("Tagging v0.17.1 on abcdef1 (go in #90)");
});

it("does not use a go given ahead when a PR of the next version is already merged (#2294)", () => {
  const out = release(advanceGo);
  expect(out).toContain("Go donné d'avance non utilisé");
  expect(out).toContain("- #41 feat: add a screen");
  expect(out).not.toContain("- #42 ");
  expect(out).toContain("waits for the owner's go (#90)");
  expect(out).not.toContain("state_reason=completed");
  expect(out).not.toContain("Tagging");
  expect(out).not.toContain("refs/tags/");
});

it.each([
  ["a migration", ["supabase/migrations/20261223140000_x.sql"]],
  ["a public file", ["public/icon.svg"]],
  ["the Next.js config (#2721)", ["next.config.ts"]],
  ["package.json (#2721)", ["package.json"]],
  ["package-lock.json (#2721)", ["package-lock.json"]],
  ["the Vercel config (#2721)", ["vercel.json"]],
  ["the TypeScript config (#2737)", ["tsconfig.json"]],
  ["the Node version (#2737)", [".nvmrc"]],
  ["a file moved out of src/", [{ filename: "docs/a.md", previous_filename: "src/a.md" }]],
  ["vercel.json moved away", [{ filename: "docs/v.json", previous_filename: "vercel.json" }]],
  ["a list GitHub cuts at 300 files", Array.from({ length: 300 }, (_, i) => `docs/${i}.md`)],
  ["an unreadable list", null],
])("does not use a go given ahead with %s (#2294)", (_, shipped) => {
  const out = release({ ...advanceGo, shipped });
  expect(out).toContain("Go donné d'avance non utilisé");
  expect(out).not.toContain("Tagging");
});

it("holds a go given ahead on the same app files as a full e2e rerun (#2737)", () => {
  const regex = (script: string, name: string) =>
    readFileSync(script, "utf8").match(new RegExp(`^${name}='(.*)'$`, "m"))?.[1];
  // Changes the tests only: nothing of it goes to production.
  const testsOnly = "playwright\\.config\\.ts$|";
  const rerun = regex("ci/agents/e2e-rerun-mode.sh", "APP");
  expect(rerun).toContain(testsOnly);
  expect(regex("ci/agents/release.sh", "app_re")).toBe(rerun?.replace(testsOnly, ""));
});

it("says only once why the go given ahead is not used (#2294)", () => {
  const out = release({ ...advanceGo, goComments: ["Pourquoi\n<!-- agents:go-ahead-unused -->"] });
  expect(out).not.toContain("Go donné d'avance non utilisé");
  expect(out).toContain("waits for the owner's go (#90)");
  expect(out).not.toContain("Tagging");
});

it("takes the owner's own go given ahead, even when the app changed (#2294)", () => {
  const out = release({
    go: { state: "open" },
    description: "It works when the league is themed.\nGo prod : donné par le propriétaire",
  });
  expect(out).toContain("issues/90 -f state=closed -f state_reason=completed");
  expect(out).toContain("Tagging v0.17.0 on abcdef1 (go in #90)");
});

// Break check of v0.72: an agent writes the go of a tooling milestone; only the exact words of the
// owner's go ship the app.
it.each([
  "Go prod : donné par Claude",
  "Go prod : donné par l'agent du REX, accord du propriétaire à demander",
  "Go prod : donné (« donné par le propriétaire » est réservé au propriétaire)",
  "Go prod : donné\npar le propriétaire",
  "La forme « Go prod : donné par le propriétaire » est réservée au propriétaire.",
])("does not take « %s » for the owner's own go when the app changed", (line) => {
  const out = release({ ...advanceGo, description: `It works when the chain is fixed.\n${line}` });
  expect(out).toContain("waits for the owner's go (#90)");
  expect(out).not.toContain("state_reason=completed");
  expect(out).not.toContain("Tagging");
});

it("keeps waiting for the go when the description gives none", () => {
  const out = release({ go: { state: "open" }, description: "Go prod après la recette." });
  expect(out).not.toContain("state_reason=completed");
  expect(out).not.toContain("Tagging");
});

it("tags a version on the same commit as the previous tag (#1223)", () => {
  const out = release({ go: { state: "completed" }, sameCommit: true });
  expect(out).toContain("v0.17.0 tagged");
});

it("reminds the owner of the open launch checklist in the go issue (#1358)", () => {
  const out = release({ go: null, launch: [1358] });
  expect(out).toContain("Avant d'ouvrir la prod aux joueurs");
  expect(out).toContain("#1358");
});

it("lists in the go issue the review defects the break check does not cite (#3206)", () => {
  const out = release({
    go: null,
    defects: [
      { number: 70, pr: 41 },
      { number: 71, pr: 41, state: "closed" },
      { number: 72, pr: 42 },
      { number: 73, pr: 4 }, // a PR of another version
      { number: 74, pr: 42, by: "someone" },
    ],
    breakCheck: [
      // The chain quotes the issue: not the report.
      { by: "github-actions[bot]", body: "D'après l'issue :\n> rejouer #71" },
      { body: "Bilan : #70 confirmé, voir aussi #720." },
    ],
  });
  expect(out).toContain("- [ ] #71 (relecture de #41, fermée)");
  expect(out).toContain("- [ ] #72 (relecture de #42, ouverte)");
  expect(out).not.toMatch(/#(70|73|74) \(relecture/);
  expect(out).not.toContain("- aucun défaut");
});

it("keeps in the go issue a defect that only a stranger cites on the break check (#3206)", () => {
  const out = release({
    go: null,
    defects: [
      { number: 70, pr: 41 },
      { number: 71, pr: 42 },
    ],
    breakCheck: [
      { by: "someone", body: "#70 #71" },
      { by: "other-app[bot]", body: "#70 #71" },
      // A part of the owner's login, and the chain's words in someone else's comment.
      { by: "bos", body: "#70 #71" },
      { by: "someone", body: "Résumé de **Claude** (run) : #70 #71" },
    ],
  });
  expect(out).toContain("- [ ] #70 (relecture de #41, ouverte)");
  expect(out).toContain("- [ ] #71 (relecture de #42, ouverte)");
  expect(out).not.toContain("- aucun défaut");
});

it("takes for the report what an owner wrote, or the summary the chain published for Claude (#3206)", () => {
  const out = release({
    go: null,
    defects: [
      { number: 70, pr: 41 },
      { number: 71, pr: 42 },
    ],
    breakCheck: [
      { by: "boss", body: "#70 : faux" },
      // after-agent.sh, when the run outlived Claude's token.
      {
        by: "github-actions[bot]",
        body: "Résumé de **Claude** ([run](https://github.com/owner/repo/actions/runs/1)), qui n'a pas pu finir son propre commentaire :\n\n> #71 rejoué",
      },
    ],
  });
  expect(out).toContain("- aucun défaut");
});

it("lists every review defect of a version without a break check (#3206)", () => {
  const out = release({ go: null, patch: true, defects: [{ number: 70, pr: 41 }] });
  expect(out).toContain("- [ ] #70 (relecture de #41, ouverte)");
});

it("says in the go issue that no review defect was left out (#3206)", () => {
  const none = "- aucun défaut";
  expect(release({ go: null })).toContain(none);
  expect(release({ go: null, sameCommit: true })).toContain(none);
  const cited = { defects: [{ number: 70, pr: 41 }], breakCheck: [{ body: "#70 écarté" }] };
  expect(release({ go: null, ...cited })).toContain(none);
});

it("asks for the go without claiming there is no defect when they cannot be read (#3206)", () => {
  const out = release({ go: null, defects: null });
  expect(out).toContain("liste illisible");
  expect(out).not.toContain("- aucun défaut");
  expect(out).toContain("waiting for the owner's go");
});

it("says nothing about the launch once its checklist is closed", () => {
  const out = release({ go: null });
  expect(out).not.toContain("Avant d'ouvrir la prod aux joueurs");
});

const oldFailure = { sha: "0ld5ha0000000000", state: "failure" as const, id: 777 };

it("reruns only the failed tests when only e2e/ changed since the failed pass (#1396)", () => {
  const out = release({ e2e: [oldFailure], changed: ["e2e/manager.spec.ts"] });
  expect(out).toContain("starting a partial e2e pass (the failed tests of run 777)");
  expect(out).toContain("-f inputs[e2e]=true -f inputs[failed_run]=777");
});

it("reruns only the failed tests after the fix closed the pre-production failure issue (#1527)", () => {
  const out = release({
    e2e: [{ ...oldFailure, at: "2026-11-15T19:00:00Z" }],
    changed: ["e2e/manager.spec.ts"],
    regressionClosedAt: "2026-11-15T20:00:00Z",
  });
  expect(out).toContain("starting a partial e2e pass (the failed tests of run 777)");
});

it("reruns the full suite when an app file changed besides e2e/", () => {
  const out = release({ e2e: [oldFailure], changed: ["e2e/manager.spec.ts", "src/app/page.tsx"] });
  expect(out).toContain("starting the full e2e suite");
  expect(out).not.toContain("failed_run");
});

it("tags on a green partial pass and lists both passes in the go issue", () => {
  const out = release({
    go: null,
    e2e: [
      { state: "success", at: "2026-11-15T21:00:00Z", title: "Pre-production e2e partiel" },
      { ...oldFailure, at: "2026-11-15T19:00:00Z" },
    ],
  });
  expect(out).toContain("complet sur 0ld5ha0 (échec), puis partiel sur abcdef1");
});

it("does not tag when the partial pass is green on the failed pass's own commit (flaky)", () => {
  const out = release({
    e2e: [
      { sha: "0ld5ha0000000000", at: "2026-11-15T21:00:00Z", title: "Pre-production e2e partiel" },
      { ...oldFailure, at: "2026-11-15T19:00:00Z" },
    ],
  });
  expect(out).toContain("flaky test, no tag");
  expect(out).not.toContain("Tagging");
});

it("tags a patch milestone of REX actions that has no steering issues (#1635)", () => {
  const asked = release({ patch: true, go: null });
  expect(asked).toContain("Go prod v0.17.1");
  const out = release({ patch: true });
  expect(out).toContain("Tagging v0.17.1 on abcdef1 (go in #90)");
  expect(out).toContain("refs/tags/v0.17.1");
});

it("asks the REX to put its chain and rule actions in the patch milestone vX.Y.1 (#1635)", () => {
  const out = release();
  expect(out).toContain("REX v0.17.0");
  expect(out).toContain("`v0.17.1 Actions du REX v0.17.0`");
  expect(out).toContain("`p2`");
  expect(out).toContain("milestone-plan");
  expect(out).toContain("Sans action de ce genre, pas de milestone");
  expect(out).not.toContain("issue sans milestone");
});

it("gives the go ahead in the REX milestone only when no action touches the app (#1635, #2294)", () => {
  const out = release();
  expect(out).toContain("« Go prod : donné »");
  expect(out).toMatch(
    /aucune de ces actions ne touche `src\/`, `supabase\/`, `public\/`, `next\.config\.ts`, `package\.json`, `package-lock\.json`, `tsconfig\.json`, `vercel\.json` ni `\.nvmrc`/,
  );
  expect(out).toContain("réservée au propriétaire");
});

it("asks a short REX of an actions milestone, with a new one only for its own changes or a blocker (#1688)", () => {
  const out = release({ patch: true, regressionClosedAt: "2026-11-15T18:30:00Z" });
  expect(out).toContain("REX v0.17.1 (jalon d'actions)");
  expect(out).toContain("REX d'un jalon d'actions");
  expect(out).toMatch(/court : .*sans récit/);
  expect(out).toMatch(/vient des changements de ce jalon, ou s'il bloque la chaîne/);
  expect(out).toMatch(/défaut ancien de la chaîne.*`p2`, sans milestone/);
});

it("keeps the usual REX for a feature milestone (#1688)", () => {
  const out = release();
  expect(out).toContain("--title REX v0.17.0 --body");
  expect(out).not.toContain("jalon d'actions");
});

it("takes the next free patch number when vX.Y.1 already exists (#1635)", () => {
  const out = release({
    milestones: ["v0.17 Ligues thématiques", "v0.17.1 Découpage", "v0.17.2 Autre"],
  });
  expect(out).toContain("`v0.17.3 Actions du REX v0.17.0`");
});

it("starts the e2e pass when only a pre-production regression issue is still open (#1684)", () => {
  const out = release({
    e2e: [{ ...oldFailure, at: "2026-11-15T19:00:00Z" }],
    changed: ["e2e/manager.spec.ts"],
    openIssues: [{ number: 1680, regression: true }],
  });
  expect(out).not.toContain("not finished");
  expect(out).toContain("starting a partial e2e pass (the failed tests of run 777)");
});

it("starts the full e2e suite when only a regression issue is open and the app changed (#1684)", () => {
  const out = release({
    e2e: [{ ...oldFailure, at: "2026-11-15T19:00:00Z" }],
    openIssues: [{ number: 1680, regression: true }],
  });
  expect(out).toContain("starting the full e2e suite");
});

it("keeps holding the version while an open issue has no regression marker (#1684)", () => {
  const out = release({
    openIssues: [{ number: 1680, regression: true }, { number: 1700 }],
  });
  expect(out).toContain("v0.17.0: 1 open issue(s), 5 closed: not finished.");
  expect(out).not.toContain("dispatches");
  expect(out).not.toContain("Tagging");
});

it("neither asks for the go nor tags until the green pass closed the regression issue (#1684)", () => {
  const out = release({ go: null, openIssues: [{ number: 1680, regression: true }] });
  expect(out).toContain("regression issue(s) are still open: #1680");
  expect(out).not.toContain("issue create");
  expect(out).not.toContain("Tagging");
});

it("tags an actions milestone without incident and opens no REX (#1697)", () => {
  const out = release({ patch: true, comments: ["Suivante : je la donne à Claude."] });
  expect(out).toContain("Tagging v0.17.1");
  expect(out).toContain("No REX for v0.17.1: an actions milestone without incident");
  expect(out).not.toContain("--title REX");
});

it("keeps the REX of an actions milestone that had a red e2e pass in pre-production (#1697)", () => {
  const out = release({ patch: true, regressionClosedAt: "2026-11-15T18:30:00Z" });
  expect(out).toContain("REX v0.17.1 (jalon d'actions)");
  expect(out).toContain("Incidents relevés : passage e2e rouge en préprod");
});

it("keeps the REX of an actions milestone with a PR sent back to Claude or a quota cut (#1697)", () => {
  const sentBack = release({
    patch: true,
    comments: ["CI rouge\n<!-- agents:fix sha=abc1234 -->"],
  });
  expect(sentBack).toContain("REX v0.17.1 (jalon d'actions)");
  expect(sentBack).toContain("PR renvoyée à Claude");
  const quota = release({ patch: true, comments: ["Plus de quota\n<!-- agents:quota claude -->"] });
  expect(quota).toContain("REX v0.17.1 (jalon d'actions)");
  expect(quota).toContain("coupure de quota");
});

it("keeps the REX of an actions milestone when its incidents cannot be read (#1697)", () => {
  const out = release({ patch: true, comments: null });
  expect(out).toContain("REX v0.17.1 (jalon d'actions)");
});

it("neither asks for the go nor tags while the milestone's closed issues are not listed yet (#1719)", () => {
  const out = release({
    go: null,
    closedListed: false,
    e2e: [
      { at: "2026-11-13T19:33:00Z", title: "Pre-production e2e partiel" },
      { ...oldFailure, at: "2026-11-13T18:00:00Z" },
    ],
  });
  expect(out).toContain("none is listed yet");
  expect(out).not.toContain("issue create");
  expect(out).not.toContain("dispatches");
  expect(out).not.toContain("Tagging");
});

it("does not count a pass started before the milestone's last close, even a partial one (#1719)", () => {
  const out = release({
    go: null,
    e2e: [
      { at: "2026-11-13T19:33:00Z", title: "Pre-production e2e partiel" },
      { ...oldFailure, at: "2026-11-13T18:00:00Z" },
    ],
  });
  expect(out).not.toContain("issue create");
  expect(out).not.toContain("Tagging");
  expect(out).toContain("starting the full e2e suite");
});

it("neither asks for the go nor tags a commit that misses the version's last merged PR (#1719)", () => {
  const asked = release({
    go: null,
    e2e: [{ sha: "0ld5ha0000000000" }],
    behind: ["0ld5ha0000000000"],
  });
  expect(asked).toContain("does not hold #42");
  expect(asked).not.toContain("issue create");
  const out = release({
    go: { state: "completed", sha: "0ld5ha0000000000" },
    behind: ["0ld5ha0000000000"],
  });
  expect(out).toContain("does not hold #42");
  expect(out).not.toContain("Tagging");
});
