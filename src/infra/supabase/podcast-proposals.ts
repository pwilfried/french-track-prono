import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { PodcastProposalRepository } from "@/application/podcast-episodes";

type EpisodeRow = {
  id: string;
  guid: string;
  title: string;
  subtitle: string | null;
  link: string;
  published_at: string;
};

/**
 * The feed address and the episodes proposed (#1329): `podcast_settings` and `podcast_episodes`.
 * Row security lets an admin's session read and settle; only the service_role client (the
 * scheduled task) inserts. A player's session finds nothing and changes nothing.
 */
export function createSupabasePodcastProposalRepository(
  client: SupabaseClient,
): PodcastProposalRepository {
  const unavailable = () => new UseCaseError("PODCAST_FEED_UNAVAILABLE");
  return {
    async feedUrl() {
      const { data, error } = await client
        .from("podcast_settings")
        .select("feed_url")
        .maybeSingle<{ feed_url: string | null }>();
      if (error) throw unavailable();
      return data?.feed_url ?? null;
    },
    async setFeedUrl(url) {
      const { data, error } = await client
        .from("podcast_settings")
        .update({ feed_url: url })
        .eq("id", true)
        .select("id");
      if (error?.code === "23514") throw new UseCaseError("PODCAST_FEED_URL_INVALID");
      if (error) throw unavailable();
      if (!data || data.length === 0) throw new UseCaseError("NOT_ADMIN");
    },
    async propose(episodes) {
      if (episodes.length === 0) return 0;
      const { data, error } = await client
        .from("podcast_episodes")
        .upsert(
          episodes.map((e) => ({
            guid: e.guid,
            title: e.title,
            subtitle: e.subtitle,
            link: e.link,
            published_at: e.publishedAt,
          })),
          { onConflict: "guid", ignoreDuplicates: true },
        )
        .select("id");
      if (error) throw unavailable();
      return data?.length ?? 0;
    },
    async pending() {
      const { data, error } = await client
        .from("podcast_episodes")
        .select("id, guid, title, subtitle, link, published_at")
        .eq("status", "pending")
        .order("published_at", { ascending: false })
        .limit(20)
        .returns<EpisodeRow[]>();
      if (error) throw unavailable();
      return (data ?? []).map((row) => ({
        id: row.id,
        guid: row.guid,
        title: row.title,
        subtitle: row.subtitle,
        link: row.link,
        publishedAt: new Date(row.published_at).toISOString(),
      }));
    },
    async settle(id, outcome) {
      const { data, error } = await client
        .from("podcast_episodes")
        .update({ status: outcome })
        .eq("id", id)
        .eq("status", "pending")
        .select("id");
      if (error) throw unavailable();
      return (data?.length ?? 0) > 0;
    },
  };
}
