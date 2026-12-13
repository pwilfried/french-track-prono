import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * What each test cost, for the job summary (#1553): the heaviest specs show where the pre-production
 * database spends its disk IO. Each worker appends one line per test; the global teardown reads them.
 * A pass launched with --reporter (the release one) keeps this working: no reporter is involved.
 */
export type Timing = { file: string; ms: number; statements: number };

const timingsFile = join(tmpdir(), "french-track-e2e-timings.jsonl");

export function clearTimings(): void {
  rmSync(timingsFile, { force: true });
}

export function recordTiming(timing: Timing): void {
  appendFileSync(timingsFile, `${JSON.stringify(timing)}\n`);
}

/** One row per spec file, heaviest (by duration) first. */
export function summarize(timings: readonly Timing[]): Timing[] {
  const perFile = new Map<string, Timing & { tests: number }>();
  for (const t of timings) {
    const row = perFile.get(t.file) ?? { file: t.file, ms: 0, statements: 0, tests: 0 };
    row.ms += t.ms;
    row.statements += t.statements;
    row.tests += 1;
    perFile.set(t.file, row);
  }
  return [...perFile.values()].sort((a, b) => b.ms - a.ms);
}

export function renderSummary(timings: readonly Timing[]): string {
  const rows = summarize(timings);
  const total = rows.reduce((sum, r) => ({ ms: sum.ms + r.ms, st: sum.st + r.statements }), {
    ms: 0,
    st: 0,
  });
  const lines = rows.map((r) => `| ${r.file} | ${Math.round(r.ms / 1000)} | ${r.statements} |`);
  return [
    "### E2E cost per spec",
    "",
    "| Spec | Seconds | SQL statements |",
    "|---|---:|---:|",
    ...lines,
    `| **Total** | **${Math.round(total.ms / 1000)}** | **${total.st}** |`,
    "",
  ].join("\n");
}

/** Called by the global teardown: appends the table to the job summary when there is one. */
export function writeTimingsSummary(): void {
  const target = process.env.GITHUB_STEP_SUMMARY;
  if (!target || !existsSync(timingsFile)) return;
  const timings = readFileSync(timingsFile, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Timing);
  if (timings.length > 0) appendFileSync(target, renderSummary(timings));
}
