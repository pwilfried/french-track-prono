import {
  errorsHealth,
  jobsHealth,
  notificationsHealth,
  type HealthState,
  type JobHealth,
  type JobRun,
} from "@/domain/app-health";

/**
 * Port: the last run of each job, with the sums of its last 7 days (#1294). Real adapter =
 * Supabase (`admin_job_runs()`, the admin's own session), fake = in memory. A caller who is not an
 * admin gets UseCaseError NOT_ADMIN; a failed read, JOB_RUNS_UNAVAILABLE.
 */
export interface JobRunReader {
  latest(): Promise<JobRun[]>;
}

/**
 * Port: the errors of the production in the last 24 hours (#1294). Real adapter = the Sentry API
 * with a read-only token, fake = in memory. null when no token is configured; a failed read,
 * ERROR_COUNT_UNAVAILABLE.
 */
export interface ErrorCounter {
  lastDay(): Promise<number | null>;
}

export type AppHealth = {
  /** null: not counted (no token, or Sentry did not answer); the block links to Sentry. */
  errors: { count: number | null; state: HealthState | null };
  jobs: JobHealth[];
  notifications: { sent: number; failed: number; state: HealthState };
};

/** The « Santé de l'app » block of the dashboard. */
export function getAppHealth(ports: { runs: JobRunReader; errors: ErrorCounter }) {
  return {
    async execute({ now }: { now: Date }): Promise<AppHealth> {
      const [runs, count] = await Promise.all([
        ports.runs.latest(),
        ports.errors.lastDay().catch(() => null),
      ]);
      return {
        errors: { count, state: errorsHealth(count) },
        jobs: jobsHealth(runs, now),
        notifications: notificationsHealth(runs),
      };
    },
  };
}
