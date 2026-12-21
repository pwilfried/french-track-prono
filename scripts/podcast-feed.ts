// #1329: the scheduled read of the podcast feed, loaded by scripts/podcast-feed.mjs. The use case
// of the app with the real adapters: the HTTPS feed and the proposals of the project (service_role).
import type { SupabaseClient } from "@supabase/supabase-js";

import { proposePodcastEpisodes } from "@/application/podcast-episodes";
import { createHttpPodcastFeed } from "@/infra/podcast/podcast-feed";
import { createSupabasePodcastProposalRepository } from "@/infra/supabase/podcast-proposals";

export async function proposeNewEpisodes(client: SupabaseClient) {
  return proposePodcastEpisodes({
    feed: createHttpPodcastFeed(),
    proposals: createSupabasePodcastProposalRepository(client),
  }).execute();
}
