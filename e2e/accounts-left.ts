/**
 * Counts the test accounts still there once ci/preprod/cleanup-e2e.sql has run. In pre-production,
 * that file keeps the player of a speed measurement in progress (perf/pages.spec.ts, #2528): it is
 * not left by this run, so it does not count (#2715). Locally and in the CI of a PR, any account
 * counts.
 */
export function accountsLeft(onPreprod: boolean): string {
  const tests = `(email like 'e2e-%@example.test' or email like 'moved-e2e-%@example.test')`;
  return `select count(*) from auth.users
where ${tests}${onPreprod ? `\n  ${KEPT_FOR_A_MEASUREMENT}` : ""}`;
}

/** The same condition as in ci/preprod/cleanup-e2e.sql (tools/e2e-accounts-left.test.ts). */
export const KEPT_FOR_A_MEASUREMENT =
  "and not (email like 'e2e-perf-%' and created_at > now() - interval '5 hours')";
