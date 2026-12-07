// #1134: draws the trophies of the current season every day and, in January, of the one just over
// (rules of docs/decisions/badges-et-trophees.md), then announces the new ones: a moment in the
// feed of their league, a notification to the winner. Run daily by the « Trophies » workflow, in
// production and in pre-production; running it again adds nothing and announces nothing again.
// The TypeScript of the app (scripts/award-trophies.ts) and the service_role client come from
// scripts/service-client.mjs.
// Each run is written in job_runs (#1294), a failed one too, before the run turns red.
import { recordJobRun } from "./job-run.mjs";
import { importTs, serviceClient } from "./service-client.mjs";

const client = await serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const startedAt = new Date();
  const trophies = await importTs("scripts/award-trophies.ts");
  try {
    const { lines, fresh } = await trophies.awardTrophies(client);
    for (const report of lines) console.log(report);
    await recordJobRun(client, { job: "trophies", startedAt, result: "ok", done: fresh });
  } catch (error) {
    await recordJobRun(client, {
      job: "trophies",
      startedAt,
      result: "failed",
      summary: error?.code ?? "error",
    });
    throw error;
  }
}
