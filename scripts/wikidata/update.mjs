// #1193: the weekly update of the athletes from Wikidata (docs/decisions/athletes-wikidata.md,
// step 3). Run by the « Wikidata » workflow, in production or in pre-production, or by hand:
//   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/wikidata/update.mjs
// Any failure (network, unknown answer) erases nothing and ends the run in error (exit code 1).
import { importTs, serviceClient } from "../service-client.mjs";

const client = await serviceClient();
if (!client) {
  console.log("No Supabase project configured: nothing to do.");
} else {
  const wikidata = await importTs("scripts/wikidata/update.ts");
  try {
    for (const line of await wikidata.updateAthletesFromWikidata(client)) console.log(line);
  } catch (error) {
    // The cause is technical (HTTP status, API error code, network message): no secret in it.
    const cause = typeof error?.cause === "string" ? ` (${error.cause})` : "";
    console.error(`Wikidata update failed, nothing erased: ${error?.code ?? error}${cause}`);
    process.exit(1);
  }
}
