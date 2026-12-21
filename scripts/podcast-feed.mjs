// #1329: reads the one podcast feed an admin set (back-office, « Annonces et sondages ») and stores
// the new episodes as ready-made announcements to publish. Nothing is published here. Run by the
// « Podcast feed » workflow, or by hand:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/podcast-feed.mjs
// A failure (feed unreadable, database) ends the run in error. Each run is written in job_runs
// (#1294), a failed one with its error code.
import { recordJobRun } from "./job-run.mjs";
import { importTs, serviceClient } from "./service-client.mjs";

const client = serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const startedAt = new Date();
  const { proposeNewEpisodes } = await importTs("scripts/podcast-feed.ts");
  try {
    const { configured, found, added } = await proposeNewEpisodes(client);
    console.log(
      configured
        ? `Feed read: ${found} episode(s), ${added} new.`
        : "No feed address set: nothing to do.",
    );
    await recordJobRun(client, { job: "podcast-feed", startedAt, result: "ok", done: added });
  } catch (error) {
    await recordJobRun(client, {
      job: "podcast-feed",
      startedAt,
      result: "failed",
      summary: error?.code ?? "error",
    });
    console.error(`Podcast feed failed: ${error?.code ?? "error"}`);
    process.exit(1);
  }
}
