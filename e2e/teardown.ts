import { readFileSync } from "node:fs";
import { join } from "node:path";

import { onPreprod, sql } from "../src/infra/contract/database";
import { writeTimingsSummary } from "./timings";
import { deleteCompetitionsOfTheRun, expectNothingLeft } from "./leftovers";

/**
 * At the end of every run, failed or not, deletes what it made (#695): test accounts, « E2E »
 * leagues, test competitions (ci/preprod/cleanup-e2e.sql, then every competition made since the
 * set-up, #1435). Needed in pre-production, where the
 * database is never reset; run locally and in the CI of each PR too, so the cleanup is checked:
 * there, nothing the run made may be left (e2e/leftovers.ts, #947).
 *
 * In pre-production, the Ultimate Championship that e2e/preprod-events.ts opened is then put back
 * as in the seed (#1218): real dates, finished events, official results, nothing left by the tests
 * (ci/preprod/restore-ultimate.sql, then supabase/seed.sql). Not needed locally nor in the CI of
 * a PR, where `supabase db reset` brings the real schedule back.
 */
export default function deleteTestData() {
  writeTimingsSummary();
  sql(readFileSync(join(__dirname, "../ci/preprod/cleanup-e2e.sql"), "utf8"));
  // Any competition the run made, whatever its name, leaves the players' lists (#1435).
  deleteCompetitionsOfTheRun();
  if (onPreprod()) {
    sql(readFileSync(join(__dirname, "../ci/preprod/restore-ultimate.sql"), "utf8"));
    sql(readFileSync(join(__dirname, "../supabase/seed.sql"), "utf8"));
  }
  const left = sql(`select count(*) from auth.users
    where email like 'e2e-%@example.test' or email like 'moved-e2e-%@example.test'`);
  if (left !== "0") throw new Error(`${left} e2e account(s) left after the cleanup`);
  expectNothingLeft();
}
