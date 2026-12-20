// #1193: the weekly update of the athletes from Wikidata (docs/decisions/athletes-wikidata.md,
// step 3). Run by the « Wikidata » workflow, in production or in pre-production, or by hand:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/wikidata/update.mjs
// Any failure (network, unknown answer) erases nothing and ends the run in error (exit code 1).
// Each run is written in job_runs (#1294), a failed one with its error code.
import { recordJobRun } from "../job-run.mjs";
import { importTs, serviceClient } from "../service-client.mjs";

const client = await serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const startedAt = new Date();
  const wikidata = await importTs("scripts/wikidata/update.ts");
  const { runWithLaterRetry } = await importTs("scripts/wikidata/retry.ts");
  try {
    const { lines, read } = await runWithLaterRetry(
      () => wikidata.updateAthletesFromWikidata(client),
      {
        onRetry: (error) =>
          console.error(
            `Wikidata unavailable (${error?.cause ?? error?.code}): one more pass in 90 minutes.`,
          ),
      },
    );
    for (const line of lines) console.log(line);
    await recordJobRun(client, { job: "wikidata", startedAt, result: "ok", done: read });
  } catch (error) {
    await recordJobRun(client, {
      job: "wikidata",
      startedAt,
      result: "failed",
      summary: error?.code ?? "error",
    });
    // The cause is technical (HTTP status, API error code, network message): no secret in it.
    const cause = typeof error?.cause === "string" ? ` (${error.cause})` : "";
    console.error(`Wikidata update failed, nothing erased: ${error?.code ?? error}${cause}`);
    process.exit(1);
  }
}
