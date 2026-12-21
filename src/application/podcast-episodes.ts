import type { AnnouncementInput } from "@/domain/community";
import { checkFeedUrl, type PodcastEpisode } from "@/domain/podcast";

import { UseCaseError } from "./errors";
import { publishAnnouncement, type CommunityRepository } from "./community";

/**
 * Port: the RSS feed of the podcast (#1329). Real adapter = an https request, fake = in memory.
 * Returns the episodes already cleaned (`parsePodcastFeed`); throws PODCAST_FEED_UNAVAILABLE when
 * the feed cannot be read.
 */
export interface PodcastFeed {
  latest(feedUrl: string): Promise<PodcastEpisode[]>;
}

/** An episode the admin has not dealt with yet: a ready-made announcement. */
export type ProposedEpisode = PodcastEpisode & { id: string };

/**
 * Port: the feed address and the episodes proposed (#1329). Real adapter = Supabase (the cron
 * writes with the service_role key, the admin reads and settles), fake = in memory. An episode
 * already proposed never comes back, whatever the admin did with it.
 */
export interface PodcastProposalRepository {
  feedUrl(): Promise<string | null>;
  /** Admin only. null clears the address. */
  setFeedUrl(url: string | null): Promise<void>;
  /** Stores the episodes not seen yet; how many are new. Server side only. */
  propose(episodes: PodcastEpisode[]): Promise<number>;
  /** The episodes to settle, newest first. Admin only. */
  pending(): Promise<ProposedEpisode[]>;
  /** Settles a proposal: published or dismissed. Admin only; false when it is not pending. */
  settle(id: string, outcome: "published" | "dismissed"): Promise<boolean>;
}

/** The announcement an episode prefills: kind « episode », its title, subtitle and listening link. */
export function episodeAnnouncement(episode: PodcastEpisode): AnnouncementInput {
  return {
    kind: "episode",
    title: episode.title,
    subtitle: episode.subtitle,
    link: episode.link,
  };
}

/**
 * The scheduled task: reads the one feed an admin set and stores the new episodes as proposals.
 * Nothing is published here. Without an address, nothing happens (0).
 */
export function proposePodcastEpisodes(ports: {
  feed: PodcastFeed;
  proposals: PodcastProposalRepository;
}) {
  return {
    async execute(): Promise<{ configured: boolean; found: number; added: number }> {
      const url = await ports.proposals.feedUrl();
      const feedUrl = url === null ? null : checkFeedUrl(url);
      if (feedUrl === null) return { configured: false, found: 0, added: 0 };
      const episodes = await ports.feed.latest(feedUrl);
      return {
        configured: true,
        found: episodes.length,
        added: await ports.proposals.propose(episodes),
      };
    },
  };
}

/** The admin sets (or clears with an empty text) the address of the feed. */
export function setPodcastFeedUrl(ports: { proposals: PodcastProposalRepository }) {
  return {
    async execute(input: { url: string }): Promise<void> {
      if (input.url.trim() === "") return ports.proposals.setFeedUrl(null);
      const url = checkFeedUrl(input.url);
      if (url === null) throw new UseCaseError("PODCAST_FEED_URL_INVALID");
      await ports.proposals.setFeedUrl(url);
    },
  };
}

/** The admin reads the address and the episodes waiting for them. */
export function listPodcastProposals(ports: { proposals: PodcastProposalRepository }) {
  return {
    async execute(): Promise<{ feedUrl: string | null; pending: ProposedEpisode[] }> {
      const [feedUrl, pending] = await Promise.all([
        ports.proposals.feedUrl(),
        ports.proposals.pending(),
      ]);
      return { feedUrl, pending };
    },
  };
}

/** « Publier »: the announcement as proposed, then the proposal is settled. */
export function publishProposedEpisode(ports: {
  community: CommunityRepository;
  proposals: PodcastProposalRepository;
}) {
  return {
    async execute(input: { id: string; notify?: boolean }): Promise<string> {
      const episode = (await ports.proposals.pending()).find((e) => e.id === input.id);
      if (!episode) throw new UseCaseError("PODCAST_PROPOSAL_NOT_FOUND");
      const announcement = episodeAnnouncement(episode);
      const id = await publishAnnouncement(ports).execute({
        kind: announcement.kind,
        title: announcement.title,
        subtitle: announcement.subtitle ?? "",
        link: announcement.link ?? "",
        notify: input.notify,
      });
      await ports.proposals.settle(input.id, "published");
      return id;
    },
  };
}

/** « Ignorer » (or the announcement written by hand from « Modifier »): the proposal is settled. */
export function settleProposedEpisode(ports: { proposals: PodcastProposalRepository }) {
  return {
    async execute(input: { id: string; outcome: "published" | "dismissed" }): Promise<void> {
      if (!(await ports.proposals.settle(input.id, input.outcome))) {
        throw new UseCaseError("PODCAST_PROPOSAL_NOT_FOUND");
      }
    },
  };
}
