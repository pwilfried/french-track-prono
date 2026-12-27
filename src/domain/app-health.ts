import { utcToParis } from "./competition";

/**
 * The « Santé de l'app » block of the back-office dashboard (#1294): the scheduled jobs, the push
 * notifications and the production errors, each OK, to watch or failing.
 */
export type HealthState = "ok" | "watch" | "failing";

/** Where a job runs: a GitHub workflow (scripts/) or a pg_cron job (private.cron_run). */
export type JobSource = "github" | "cron";

export type JobName =
  | "trophies"
  | "wikidata"
  | "clubs"
  | "inactive-accounts"
  | "push-notifications"
  | "manager-rounds"
  | "manager-lineup-carry-over"
  | "league-seasons"
  | "joker-cuts"
  | "cron-history-purge";

const HOUR = 3600 * 1000;

/**
 * The jobs watched, in the order of the block. `maxAgeHours`: past it, the last run is late. The
 * pg_cron jobs write a row when they did something, otherwise once an hour at most.
 */
export const JOBS: readonly { name: JobName; source: JobSource; maxAgeHours: number }[] = [
  { name: "trophies", source: "github", maxAgeHours: 26 },
  { name: "wikidata", source: "github", maxAgeHours: 8 * 24 },
  { name: "clubs", source: "github", maxAgeHours: 32 * 24 },
  { name: "inactive-accounts", source: "github", maxAgeHours: 26 },
  { name: "push-notifications", source: "cron", maxAgeHours: 2 },
  { name: "manager-rounds", source: "cron", maxAgeHours: 2 },
  { name: "manager-lineup-carry-over", source: "cron", maxAgeHours: 2 },
  { name: "league-seasons", source: "cron", maxAgeHours: 26 },
  { name: "joker-cuts", source: "cron", maxAgeHours: 2 },
  { name: "cron-history-purge", source: "cron", maxAgeHours: 2 },
];

/** The last run of a job, and the sums of its last 7 days (table `job_runs`). */
export type JobRun = {
  job: string;
  startedAt: string;
  finishedAt: string;
  result: "ok" | "failed";
  /** What the run did: trophies awarded, notifications sent, athletes read… */
  done: number;
  failed: number;
  doneWeek: number;
  failedWeek: number;
};

export type JobHealth = {
  job: JobName;
  source: JobSource;
  state: HealthState;
  /** The last run, null when the job never ran. */
  last: JobRun | null;
};

/** One line per job of the catalog: failing when its last run failed, to watch when late. */
export function jobsHealth(runs: readonly JobRun[], now: Date): JobHealth[] {
  return JOBS.map(({ name, source, maxAgeHours }) => {
    const last = runs.find((r) => r.job === name) ?? null;
    const state: HealthState =
      last === null
        ? "watch"
        : last.result === "failed"
          ? "failing"
          : now.getTime() - Date.parse(last.startedAt) > maxAgeHours * HOUR
            ? "watch"
            : "ok";
    return { job: name, source, state, last };
  });
}

/** The push notifications of the last 7 days: failing when more failed than were sent. */
export function notificationsHealth(runs: readonly JobRun[]): {
  sent: number;
  failed: number;
  state: HealthState;
} {
  const push = runs.find((r) => r.job === "push-notifications");
  const sent = push?.doneWeek ?? 0;
  const failed = push?.failedWeek ?? 0;
  return { sent, failed, state: failed === 0 ? "ok" : failed > sent ? "failing" : "watch" };
}

/** The errors of the production in the last 24 hours; null when they could not be counted. */
export function errorsHealth(count: number | null): HealthState | null {
  if (count === null) return null;
  return count === 0 ? "ok" : "watch";
}

export type RunMoment =
  | { kind: "minutes"; minutes: number }
  | { kind: "morning" | "today" | "yesterday"; hour: number; minute: number }
  | { kind: "date"; day: string; hour: number; minute: number };

/** When a run started, as the dashboard says it: « Il y a 12 min », « Ce matin 4 h »… */
export function runMoment(at: string, now: Date): RunMoment {
  const minutes = Math.floor((now.getTime() - Date.parse(at)) / 60000);
  if (minutes < 60) return { kind: "minutes", minutes: Math.max(0, minutes) };
  const wall = utcToParis(at);
  const day = wall.slice(0, 10);
  const hour = Number(wall.slice(11, 13));
  const minute = Number(wall.slice(14, 16));
  const today = utcToParis(now.toISOString()).slice(0, 10);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 24 * HOUR)
    .toISOString()
    .slice(0, 10);
  if (day === today) return { kind: hour < 12 ? "morning" : "today", hour, minute };
  if (day === yesterday) return { kind: "yesterday", hour, minute };
  return { kind: "date", day, hour, minute };
}
