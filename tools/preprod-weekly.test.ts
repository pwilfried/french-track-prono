import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** The weekly full pass on pre-production (#1592, #1993): four batches, never holding a tag. */
const batches = (files: string[], count = "4") => {
  const dir = join(mkdtempSync(join(tmpdir(), "weekly-")), "e2e");
  mkdirSync(dir);
  for (const f of files) writeFileSync(join(dir, f), "");
  const run = spawnSync("bash", ["ci/preprod/weekly-batches.sh", dir, count], {
    encoding: "utf8",
  });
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

it("splits every spec file into four batches, once each, helpers left out", () => {
  const files = ["a.spec.ts", "b.spec.ts", "c.spec.ts", "d.spec.ts", "e.spec.ts", "fixtures.ts"];
  const out = batches(files);
  expect(out).toEqual({
    b1: ["a.spec.ts", "b.spec.ts"],
    b2: ["c.spec.ts", "d.spec.ts"],
    b3: ["e.spec.ts"],
    b4: [],
  });
});

it("keeps three batches by default", () => {
  expect(Object.keys(batches(["a.spec.ts", "b.spec.ts", "c.spec.ts"], ""))).toEqual([
    "b1",
    "b2",
    "b3",
  ]);
});

it.each(["3", "4"])("covers the whole real suite in %s batches", (count) => {
  const run = spawnSync("bash", ["ci/preprod/weekly-batches.sh", "e2e", count], {
    encoding: "utf8",
  });
  const listed = run.stdout.match(/e2e\/[\w.-]+\.spec\.ts/g) ?? [];
  const all = spawnSync("bash", ["-c", "ls e2e/*.spec.ts"], { encoding: "utf8" })
    .stdout.trim()
    .split("\n");
  expect(listed.sort()).toEqual(all.sort());
});

it("runs at night, in the pre-production group, gated before each batch, failures without milestone", () => {
  const workflow = readFileSync(".github/workflows/preprod-weekly.yml", "utf8");
  expect(workflow).toMatch(/cron: "17 1 \* \* 0"/);
  expect(workflow).toContain("group: preprod");
  expect(workflow.match(/weekly: true/g)).toHaveLength(4);
  expect(workflow.match(/ci\/preprod\/weekly-gate\.sh 1200/g)).toHaveLength(3);
  expect(workflow).toContain("ci/preprod/weekly-gate.sh >>");
  expect(workflow).toContain("ci/preprod/weekly-batches.sh e2e 4 >>");
  expect(workflow).not.toContain("sleep ");
  expect(readFileSync(".github/workflows/preprod-e2e.yml", "utf8")).toContain(
    "REPORT_WEEKLY: ${{ inputs.weekly && '1' || '' }}",
  );
});

/** Runs ci/preprod/weekly-gate.sh with a fake gh that prints the number of runs not completed. */
function gate(opts: { now: string; event?: string; waiting?: string; ghFails?: boolean }) {
  const bin = join(mkdtempSync(join(tmpdir(), "weekly-gate-")), "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    opts.ghFails
      ? "#!/usr/bin/env bash\nexit 1\n"
      : `#!/usr/bin/env bash\necho ${opts.waiting ?? 0}\n`,
  );
  chmodSync(join(bin, "gh"), 0o755);
  const run = spawnSync("bash", [resolve("ci/preprod/weekly-gate.sh")], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "owner/repo",
      EVENT: opts.event ?? "schedule",
      WEEKLY_NOW: opts.now,
    },
  });
  expect(run.status, run.stderr).toBe(0);
  return { out: run.stdout.trim(), log: run.stderr };
}

describe("the gate before each weekly batch (#1993)", () => {
  it("runs a scheduled pass that starts at 02:17 UTC", () => {
    expect(gate({ now: "2026-12-20T02:17:00Z" }).out).toBe("run=true");
  });

  it("skips a scheduled pass that GitHub started at 08:19 UTC, with a line of log", () => {
    const { out, log } = gate({ now: "2026-12-20T08:19:00Z" });
    expect(out).toBe("run=false");
    expect(log).toMatch(/night window/);
  });

  it("keeps the window from 01:00 to 05:00 UTC", () => {
    expect(gate({ now: "2026-12-20T00:59:00Z" }).out).toBe("run=false");
    expect(gate({ now: "2026-12-20T01:00:00Z" }).out).toBe("run=true");
    expect(gate({ now: "2026-12-20T04:59:00Z" }).out).toBe("run=true");
    expect(gate({ now: "2026-12-20T05:00:00Z" }).out).toBe("run=false");
  });

  it("lets a manual run start at any hour", () => {
    expect(gate({ now: "2026-12-20T14:00:00Z", event: "workflow_dispatch" }).out).toBe("run=true");
  });

  it("stops when a pre-production deploy or release pass waits", () => {
    const { out, log } = gate({ now: "2026-12-20T02:17:00Z", waiting: "1" });
    expect(out).toBe("run=false");
    expect(log).toMatch(/waits/);
    expect(
      gate({ now: "2026-12-20T14:00:00Z", event: "workflow_dispatch", waiting: "2" }).out,
    ).toBe("run=false");
  });

  it("stops when the runs cannot be read: the release goes first", () => {
    expect(gate({ now: "2026-12-20T02:17:00Z", ghFails: true }).out).toBe("run=false");
  });
});
