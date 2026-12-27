import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

type Call = "compare" | "list" | "create" | "edit";

/**
 * Runs ci/agents/open-pr.sh against a fake gh. `failures` says how many times each call fails with
 * the GraphQL error of run 51372638009 before it answers; `createdAnyway` makes a failed creation
 * leave its PR behind.
 */
function openPr({
  failures = {},
  createdAnyway = false,
  createdOnTry = 1,
  pushed = true,
}: {
  failures?: Partial<Record<Call, number>>;
  createdAnyway?: boolean;
  /** The first failed creation that leaves its PR behind. */
  createdOnTry?: number;
  pushed?: boolean;
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "agents-open-pr-"));
  for (const [call, times] of Object.entries(failures)) {
    writeFileSync(join(dir, `${call}.failures`), String(times));
  }
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash
dir="${dir}"
echo "$*" >> "$dir/calls"
fail() {
  local left
  left=$(cat "$dir/$1.failures" 2>/dev/null || echo 0)
  [ "$left" -gt 0 ] || return 1
  echo $((left - 1)) > "$dir/$1.failures"
  echo "GraphQL: Something went wrong while executing your query." >&2
}
case "$*" in
  *compare/*ahead_by*)
    ${pushed ? "" : 'echo "gh: Not Found (HTTP 404)" >&2; exit 1'}
    fail compare && exit 1
    echo 1 ;;
  *compare/*) echo "fix: retry the PR" ;;
  "pr list"*) fail list && exit 1; [ -f "$dir/pr" ] && echo 42 ;;
  "pr create"*)
    echo >> "$dir/creations"
    if fail create; then
      ${createdAnyway ? `[ "$(wc -l < "$dir/creations")" -ge ${createdOnTry} ] && touch "$dir/pr"` : ":"}
      exit 1
    fi
    echo "https://github.com/owner/repo/pull/42" ;;
  "pr edit"*) fail edit && exit 1 ;;
  *"issues/7 "*".labels[].name | select"*) printf -- '--label\\nbug\\n--milestone\\nv0.72 Tests\\n' ;;
  *"issues/7 "*) echo bug ;;
esac
exit 0
`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  writeFileSync(join(dir, "output"), "");
  const run = spawnSync("bash", ["ci/agents/open-pr.sh", "claude"], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${dir}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      GITHUB_OUTPUT: join(dir, "output"),
      RUNNER_TEMP: dir,
      AGENTS_RETRY_PAUSE: "0",
      DRY_RUN: "",
      BOT_TOKEN: "bot",
      PAT_TOKEN: "pat",
      NUMBER: "7",
      BRANCH: "claude/issue-7",
      BASE: "main",
      TITLE: "Retry",
    },
  });
  const marker = join(dir, "agents-no-pr");
  return {
    status: run.status,
    output: readFileSync(join(dir, "output"), "utf8").trim(),
    noPr: existsSync(marker) ? readFileSync(marker, "utf8").trim() : "",
    calls: readFileSync(join(dir, "calls"), "utf8").split("\n"),
  };
}

const count = (calls: string[], start: string) => calls.filter((c) => c.startsWith(start)).length;

it("opens the PR when the lookup and the creation fail for a moment (#2261)", () => {
  const run = openPr({ failures: { compare: 1, list: 1, create: 1 } });
  expect(run).toMatchObject({ status: 0, output: "number=42", noPr: "" });
  expect(count(run.calls, "pr create")).toBe(2);
});

it.each(["compare", "list", "create"] as const)(
  "tries 3 more times, then leaves the branch to report when the %s keeps failing (#2261)",
  (call) => {
    const run = openPr({ failures: { [call]: 99 } });
    expect(run).toMatchObject({ status: 1, output: "", noPr: "main...claude/issue-7" });
    const start = { compare: "api repos/owner/repo/compare", list: "pr list", create: "pr create" };
    // One more lookup after the last try (#2724).
    expect(count(run.calls, start[call])).toBe(call === "list" ? 5 : 4);
  },
);

it("labels the PR a failed creation left behind instead of opening another (#2261)", () => {
  const run = openPr({ failures: { create: 1 }, createdAnyway: true });
  expect(run).toMatchObject({ status: 0, output: "number=42" });
  expect(count(run.calls, "pr create")).toBe(1);
  expect(run.calls).toContain("pr edit 42 -R owner/repo --add-label bug --milestone v0.72 Tests");
});

it.each([
  { lookups: 3, createdOnTry: 1 },
  { lookups: 0, createdOnTry: 4 },
])(
  "takes the PR the creation of the last try left behind, after $lookups failed lookups (#2724)",
  ({ lookups, createdOnTry }) => {
    const run = openPr({
      failures: { list: lookups, create: 99 },
      createdAnyway: true,
      createdOnTry,
    });
    expect(run).toMatchObject({ status: 0, output: "number=42", noPr: "" });
    expect(count(run.calls, "pr create")).toBe(4 - lookups);
    expect(run.calls).toContain("pr edit 42 -R owner/repo --add-label bug --milestone v0.72 Tests");
  },
);

// Break check of v0.72.1: reported as missing, the PR would be opened a second time.
it("still reports a PR it found when its labels cannot be set", () => {
  const run = openPr({ failures: { create: 1, edit: 99 }, createdAnyway: true });
  expect(run).toMatchObject({ status: 0, output: "number=42", noPr: "" });
  expect(count(run.calls, "pr create")).toBe(1);
});

// Break check of v0.72: a creation without a lookup first could open a second PR.
it("creates no PR while GitHub cannot say whether the branch has one", () => {
  const run = openPr({ failures: { list: 99 } });
  expect(count(run.calls, "pr create")).toBe(0);
});

it("opens nothing, without trying again, for a branch that was never pushed", () => {
  const run = openPr({ pushed: false });
  expect(run).toMatchObject({ status: 0, output: "", noPr: "" });
  expect(run.calls.filter(Boolean)).toHaveLength(1);
});
