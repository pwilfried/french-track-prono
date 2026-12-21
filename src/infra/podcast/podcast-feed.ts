import { UseCaseError } from "@/application/errors";
import type { PodcastFeed } from "@/application/podcast-episodes";
import { FEED_MAX_BYTES, parsePodcastFeed } from "@/domain/podcast";

/**
 * The real PodcastFeed port (#1329): one https request to the address an admin set, 10 seconds at
 * most, no redirect to another scheme, an answer over 1 MB refused. The content is parsed and
 * cleaned by the domain; nothing of the feed is trusted.
 */
export function createHttpPodcastFeed(fetcher: typeof fetch = fetch): PodcastFeed {
  return {
    async latest(feedUrl) {
      let text: string;
      try {
        const response = await fetcher(feedUrl, {
          headers: { accept: "application/rss+xml, application/xml, text/xml" },
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok || !response.url.startsWith("https://")) throw new Error("bad answer");
        const declared = Number(response.headers.get("content-length") ?? 0);
        if (declared > FEED_MAX_BYTES) throw new Error("too big");
        text = await response.text();
      } catch {
        throw new UseCaseError("PODCAST_FEED_UNAVAILABLE");
      }
      return parsePodcastFeed(text, feedUrl);
    },
  };
}
