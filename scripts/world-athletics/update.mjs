// #1392: fills the PB and SB of every discipline, indoor and outdoor, from the public athlete
// pages of World Athletics (written agreement of the owner, kept outside the repository;
// docs/decisions/athletes-world-athletics.md). Run by hand by the « World Athletics » workflow,
// in production or in pre-production, or locally:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/world-athletics/update.mjs
// One request every 2 s at most. A network failure or a timeout is tried again twice; then, or on
// a refusal (429, 403), any other failure, or pages that no longer carry an athlete, the run stops
// in error (exit code 1), tells how many pages it had read, and erases nothing. Each run is written
// in job_runs (#1294), a failed one with its error code.
import { recordJobRun } from "../job-run.mjs";
import { importTs, serviceClient } from "../service-client.mjs";

const client = serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const startedAt = new Date();
  const worldAthletics = await importTs("scripts/world-athletics/update.ts");
  let pagesRead = 0;
  try {
    const { lines, read } = await worldAthletics.updateAthletesFromWorldAthletics(
      client,
      (count) => (pagesRead = count),
    );
    for (const line of lines) console.log(line);
    await recordJobRun(client, { job: "world-athletics", startedAt, result: "ok", done: read });
  } catch (error) {
    await recordJobRun(client, {
      job: "world-athletics",
      startedAt,
      result: "failed",
      done: pagesRead,
      summary: error?.code ?? "error",
    });
    console.log(`Fiches lues avant l'arrêt : ${pagesRead}`);
    // The cause is technical (HTTP status, network message): no secret in it.
    const cause = typeof error?.cause === "string" ? ` (${error.cause})` : "";
    console.error(`World Athletics update failed, nothing erased: ${error?.code ?? error}${cause}`);
    process.exit(1);
  }
}
