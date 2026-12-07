import { describe, expect, it } from "vitest";

import {
  errorsHealth,
  jobsHealth,
  JOBS,
  notificationsHealth,
  runMoment,
  type JobRun,
} from "./app-health";

const NOW = new Date("2026-12-07T08:00:00Z");
const hoursAgo = (n: number) => new Date(NOW.getTime() - n * 3600 * 1000).toISOString();

const run = (job: string, hours: number, more: Partial<JobRun> = {}): JobRun => ({
  job,
  startedAt: hoursAgo(hours),
  finishedAt: hoursAgo(hours),
  result: "ok",
  done: 0,
  failed: 0,
  doneWeek: 0,
  failedWeek: 0,
  ...more,
});

const stateOf = (runs: JobRun[], job: string) =>
  jobsHealth(runs, NOW).find((line) => line.job === job)?.state;

describe("health of the scheduled jobs", () => {
  it("gives one line per known job, in the order of the catalog", () => {
    expect(jobsHealth([], NOW).map((line) => line.job)).toEqual(JOBS.map((job) => job.name));
  });

  it("is OK when the last run succeeded on time", () => {
    expect(stateOf([run("trophies", 3, { done: 12 })], "trophies")).toBe("ok");
  });

  it("is failing when the last run failed", () => {
    expect(stateOf([run("trophies", 3, { result: "failed" })], "trophies")).toBe("failing");
  });

  it("is to watch when the last run is older than expected", () => {
    expect(stateOf([run("trophies", 27)], "trophies")).toBe("watch");
    expect(stateOf([run("wikidata", 6 * 24)], "wikidata")).toBe("ok");
    expect(stateOf([run("wikidata", 9 * 24)], "wikidata")).toBe("watch");
    expect(stateOf([run("manager-rounds", 3)], "manager-rounds")).toBe("watch");
  });

  it("is to watch when the job never ran", () => {
    const line = jobsHealth([], NOW).find((l) => l.job === "clubs");
    expect(line).toMatchObject({ state: "watch", last: null });
  });

  it("keeps a failed run failing even when it is late too", () => {
    expect(stateOf([run("trophies", 50, { result: "failed" })], "trophies")).toBe("failing");
  });

  it("ignores a job it does not know", () => {
    const jobs: string[] = jobsHealth([run("old-job", 1)], NOW).map((l) => l.job);
    expect(jobs).not.toContain("old-job");
  });
});

describe("health of the notifications", () => {
  it("counts the sent and failed notifications of the last 7 days", () => {
    const runs = [run("push-notifications", 1, { doneWeek: 40, failedWeek: 0 })];
    expect(notificationsHealth(runs)).toEqual({ sent: 40, failed: 0, state: "ok" });
  });

  it("is to watch when a few failed, failing when most failed", () => {
    expect(
      notificationsHealth([run("push-notifications", 1, { doneWeek: 40, failedWeek: 2 })]),
    ).toMatchObject({ state: "watch" });
    expect(
      notificationsHealth([run("push-notifications", 1, { doneWeek: 3, failedWeek: 5 })]),
    ).toMatchObject({ state: "failing" });
  });

  it("is OK with nothing sent yet", () => {
    expect(notificationsHealth([])).toEqual({ sent: 0, failed: 0, state: "ok" });
  });
});

describe("health of the production errors", () => {
  it("is OK without any error, to watch with some, unknown without a count", () => {
    expect(errorsHealth(0)).toBe("ok");
    expect(errorsHealth(4)).toBe("watch");
    expect(errorsHealth(null)).toBeNull();
  });
});

describe("moment of a run, Paris time", () => {
  // 2026-12-07T08:00:00Z is 9:00 in Paris.
  it("says how many minutes ago within the hour", () => {
    expect(runMoment(hoursAgo(0.2), NOW)).toEqual({ kind: "minutes", minutes: 12 });
  });

  it("says this morning, today, yesterday, or the date, with the hour", () => {
    expect(runMoment("2026-12-07T03:23:00Z", NOW)).toEqual({
      kind: "morning",
      hour: 4,
      minute: 23,
    });
    const evening = new Date("2026-12-07T20:00:00Z");
    expect(runMoment("2026-12-07T13:00:00Z", evening)).toEqual({
      kind: "today",
      hour: 14,
      minute: 0,
    });
    expect(runMoment("2026-12-06T21:30:00Z", NOW)).toEqual({
      kind: "yesterday",
      hour: 22,
      minute: 30,
    });
    expect(runMoment("2026-12-02T03:00:00Z", NOW)).toEqual({
      kind: "date",
      day: "2026-12-02",
      hour: 4,
      minute: 0,
    });
  });
});
