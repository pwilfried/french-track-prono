import { spawnSync } from "node:child_process";

import { expect, it } from "vitest";

/** The identifier ci/agents/security-review.sh gives the diff of a PR (#2832). */
function diffId(diff: string) {
  const run = spawnSync(
    "bash",
    ["-c", '. ci/agents/lib.sh; . ci/agents/security-review.sh; diff_id "$(cat)" 0123456789abcdef'],
    { input: diff, encoding: "utf8", env: { ...process.env, GITHUB_REPOSITORY: "owner/repo" } },
  );
  expect(run.status, run.stderr).toBe(0);
  const id = run.stdout.trim();
  expect(id).toMatch(/^[0-9a-f]{12}$/);
  // Not the commit, the fallback for an unreadable diff.
  expect(id).not.toBe("0123456789ab");
  return id;
}

/** The diff of one file, a hunk per list of lines, its counts worked out as git does. */
function file(path: string, ...hunks: string[][]) {
  const body = hunks.map((lines, i) => {
    const count = (sign: string) =>
      lines.filter((l) => l.startsWith(" ") || l.startsWith(sign)).length;
    const at = 10 + i * 40;
    return `@@ -${at},${count("-")} +${at},${count("+")} @@ section\n${lines.join("\n")}\n`;
  });
  return `diff --git a/${path} b/${path}\nindex 111..222 100644\n--- a/${path}\n+++ b/${path}\n${body.join("")}`;
}

const sql = (context = " select 1;", added = "+select 2;") =>
  file("supabase/migrations/20261227021360_x.sql", [context, "-select 0;", added]);
const design = (context = " pseudo et dossard", added = "+la tenue") =>
  file("docs/DESIGN.md", [context, "-le maillot", added, " fin"]);

it("keeps the identifier when only a context line under docs/ changes", () => {
  const before = diffId(design() + sql());
  expect(diffId(design(" pseudo et tête du joueur") + sql())).toBe(before);
  expect(diffId(sql() + design(" pseudo et tête du joueur"))).toBe(before);
});

it("keeps the identifier when main joins two hunks under docs/ or moves them", () => {
  const apart = file("docs/a.md", [" x", "+one", " y"], [" z", "+two"]);
  const joined = file("docs/a.md", [" x", "+one", " y", " z", "+two"]);
  expect(diffId(joined + sql())).toBe(diffId(apart + sql()));
});

it("changes the identifier with an added or removed line, under docs/ too", () => {
  const ids = [
    design() + sql(),
    design(undefined, "+une autre tenue") + sql(),
    design().replace("-le maillot", "-le short") + sql(),
    design() + sql(undefined, "+select 3;"),
    design() + sql().replace("-select 0;", "-select 9;"),
  ].map(diffId);
  expect(new Set(ids).size).toBe(ids.length);
});

it("changes the identifier with a context line outside docs/", () => {
  expect(diffId(design() + sql(" select 7;"))).not.toBe(diffId(design() + sql()));
  const elsewhere = (context: string) => diffId(file("src/docs/a.ts", [context, "+b"]));
  expect(elsewhere(" a")).not.toBe(elsewhere(" c"));
});

it("does not take changed lines that look like a docs/ header for one", () => {
  const forged = (context: string) =>
    diffId(
      file(
        "supabase/migrations/20261227021360_x.sql",
        ["--- a/docs/a.md", "+++ b/docs/a.md"],
        [context, "+select 2;"],
      ),
    );
  expect(forged(" select 1;")).not.toBe(forged(" select 7;"));
});

it("keeps the context of a file moved out of docs/", () => {
  const moved = (context: string) =>
    diffId(file("docs/a.ts", [context, "+b"]).replaceAll("b/docs/a.ts", "b/src/a.ts"));
  expect(moved(" a")).not.toBe(moved(" c"));
});

it("gives a diff of docs/ alone an identifier of its content", () => {
  expect(diffId(design())).not.toBe(diffId(design(undefined, "+une autre tenue")));
  expect(diffId(design())).toBe(diffId(design(" pseudo et tête du joueur")));
});
