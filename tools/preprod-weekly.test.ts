import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { expect, it } from "vitest";

/** The weekly full pass on pre-production (#1592): three batches, never holding a tag. */
const batches = (files: string[]) => {
  const dir = join(mkdtempSync(join(tmpdir(), "weekly-")), "e2e");
  mkdirSync(dir);
  for (const f of files) writeFileSync(join(dir, f), "");
  const run = spawnSync("bash", ["ci/preprod/weekly-batches.sh", dir], { encoding: "utf8" });
  return Object.fromEntries(
    run.stdout
      .trim()
      .split("\n")
      .map((line) => {
        const [key, value] = line.split("=");
        return [
          key,
          value
            .split(" ")
            .filter(Boolean)
            .map((p) => p.split("/").pop()),
        ];
      }),
  );
};

it("splits every spec file into three batches, once each, helpers left out", () => {
  const files = ["a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts", "e.spec.ts", "fixtures.ts"];
  const out = batches(files);
  expect(out).toEqual({
    b1: ["a.spec.ts", "b.spec.ts"],
    b2: ["c.spec.ts", "d.spec.ts"],
    b3: ["e.spec.ts"],
  });
});

it("covers the whole real suite", () => {
  const run = spawnSync("bash", ["ci/preprod/weekly-batches.sh"], { encoding: "utf8" });
  const listed = run.stdout.match(/e2e\/[\w.-]+\.spec\.ts/g) ?? [];
  const all = spawnSync("bash", ["-c", "ls e2e/*.spec.ts"], { encoding: "utf8" })
    .stdout.trim()
    .split("\n");
  expect(listed.sort()).toEqual(all.sort());
});

it("runs at night, in the pre-production group, its failures filed without milestone", () => {
  const workflow = readFileSync(".github/workflows/preprod-weekly.yml", "utf8");
  expect(workflow).toMatch(/cron: "17 2 \* \* 0"/);
  expect(workflow).toContain("group: preprod");
  expect(workflow.match(/weekly: true/g)).toHaveLength(3);
  expect(workflow.match(/sleep 600/g)).toHaveLength(2);
  expect(readFileSync(".github/workflows/preprod-e2e.yml", "utf8")).toContain(
    "REPORT_WEEKLY: ${{ inputs.weekly && '1' || '' }}",
  );
});
