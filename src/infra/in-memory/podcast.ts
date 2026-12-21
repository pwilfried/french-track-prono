import type { PodcastFeed, PodcastProposalRepository } from "@/application/podcast-episodes";
import { UseCaseError } from "@/application/errors";
import type { PodcastEpisode } from "@/domain/podcast";

/** Test double of the PodcastFeed port: the episodes of each feed address, or an unreadable feed. */
export function createInMemoryPodcastFeed(
  feeds: Record<string, PodcastEpisode[]> = {},
): PodcastFeed & { requested: string[] } {
  const requested: string[] = [];
  return {
    requested,
    async latest(feedUrl) {
      requested.push(feedUrl);
      const episodes = feeds[feedUrl];
      if (!episodes) throw new UseCaseError("PODCAST_FEED_UNAVAILABLE");
      return structuredClone(episodes);
    },
  };
}

/**
 * Test double of the PodcastProposalRepository port, with the rules of the database: `server` (the
 * cron, service_role) stores, an admin reads and settles, a player does nothing.
 */
export function createInMemoryPodcastProposalStore(fixture: { admins?: string[] } = {}) {
  let feedUrl: string | null = null;
  let ids = 0;
  const rows: { id: string; episode: PodcastEpisode; status: string }[] = [];
  const asAdmin = (userId: string | null) => {
    if (!userId || !fixture.admins?.includes(userId)) throw new UseCaseError("NOT_ADMIN");
  };
  const repository = (who: {
    userId: string | null;
    server?: boolean;
  }): PodcastProposalRepository => ({
    async feedUrl() {
      if (!who.server) asAdmin(who.userId);
      return feedUrl;
    },
    async setFeedUrl(url) {
      asAdmin(who.userId);
      feedUrl = url;
    },
    async propose(episodes) {
      if (!who.server) throw new UseCaseError("PODCAST_FEED_UNAVAILABLE");
      let added = 0;
      for (const episode of episodes) {
        if (rows.some((row) => row.episode.guid === episode.guid)) continue;
        rows.push({ id: `episode-${++ids}`, episode: structuredClone(episode), status: "pending" });
        added += 1;
      }
      return added;
    },
    async pending() {
      asAdmin(who.userId);
      return rows
        .filter((row) => row.status === "pending")
        .map((row) => ({ ...row.episode, id: row.id }))
        .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    },
    async settle(id, outcome) {
      asAdmin(who.userId);
      const row = rows.find((r) => r.id === id && r.status === "pending");
      if (!row) return false;
      row.status = outcome;
      return true;
    },
  });
  return {
    server: () => repository({ userId: null, server: true }),
    session: (userId: string | null) => repository({ userId }),
  };
}
