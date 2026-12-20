// #1392: fills the PB and SB of every discipline, indoor and outdoor, from the public athlete
// pages of World Athletics (written agreement of the owner, kept outside the repository;
// docs/decisions/athletes-world-athletics.md). Run by hand by the « World Athletics » workflow,
// in production or in pre-production, or locally:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/world-athletics/update.mjs
// One request every 2 s at most. A refusal (429, 403), any other failure, or pages that no longer
// carry an athlete stop the run in error (exit code 1) and erase nothing. Each run is written in
// job_runs (#1294), a failed one with its error code.
import { recordJobRun } from "../job-run.mjs";
import { importTs, serviceClient } from "../service-client.mjs";

const client = serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const startedAt = new Date();
  const worldAthletics = await importTs("scripts/world-athletics/update.ts");
  try {
    const { lines, read } = await worldAthletics.updateAthletesFromWorldAthletics(client);
    for (const line of lines) console.log(line);
    await recordJobRun(client, { job: "world-athletics", startedAt, result: "ok", done: read });
  } catch (error) {
    await recordJobRun(client, {
      job: "world-athletics",
      startedAt,
      result: "failed",
      summary: error?.code ?? "error",
    });
    // The cause is technical (HTTP status, network message): no secret in it.
    const cause = typeof error?.cause === "string" ? ` (${error.cause})` : "";
    console.error(`World Athletics update failed, nothing erased: ${error?.code ?? error}${cause}`);
    process.exit(1);
  }
}
