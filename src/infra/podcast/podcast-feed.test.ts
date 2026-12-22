import { describe, expect, it } from "vitest";

import { FEED_MAX_BYTES } from "@/domain/podcast";

import { createHttpPodcastFeed } from "./podcast-feed";

const FEED = "https://feeds.example.test/f.xml";
const xml = `<rss><channel><item><title>Ep</title><link>https://feeds.example.test/e</link>
<guid>g</guid><pubDate>Sat, 19 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
const answer = (body: string, url = FEED, status = 200) => {
  const response = new Response(body, { status });
  Object.defineProperty(response, "url", { value: url });
  return response;
};

describe("the HTTP podcast feed", () => {
  it("reads and cleans the episodes of the feed", async () => {
    const feed = createHttpPodcastFeed(async () => answer(xml));
    expect(await feed.latest(FEED)).toMatchObject([{ guid: "g", title: "Ep" }]);
  });

  it("accepts episode pages on www.podcastics.com for a feed on feeds.podcastics.com", async () => {
    const real = "https://feeds.podcastics.com/f.xml";
    const body = xml.replace("https://feeds.example.test/e", "https://www.podcastics.com/e/1");
    const ok = createHttpPodcastFeed(async () => answer(body, real));
    expect(await ok.latest(real)).toMatchObject([{ link: "https://www.podcastics.com/e/1" }]);
    const other = createHttpPodcastFeed(async () => answer(body));
    expect(await other.latest(FEED)).toEqual([]);
  });

  it("reports an error answer, a network failure and a downgrade to http", async () => {
    for (const fetcher of [
      async () => answer("", FEED, 500),
      async () => {
        throw new TypeError("network");
      },
      async () => answer(xml, "http://feeds.example.test/f.xml"),
    ]) {
      await expect(createHttpPodcastFeed(fetcher).latest(FEED)).rejects.toMatchObject({
        code: "PODCAST_FEED_UNAVAILABLE",
      });
    }
  });

  it("stops reading a feed over 1 MB even without a content-length header", async () => {
    let pulled = 0;
    const chunk = new Uint8Array(100_000).fill(97);
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1;
        controller.enqueue(chunk);
        if (pulled > 1000) controller.close();
      },
    });
    const response = new Response(body);
    Object.defineProperty(response, "url", { value: FEED });
    expect(response.headers.get("content-length")).toBeNull();
    await expect(createHttpPodcastFeed(async () => response).latest(FEED)).rejects.toMatchObject({
      code: "PODCAST_FEED_UNAVAILABLE",
    });
    expect(pulled).toBeLessThan(Math.ceil(FEED_MAX_BYTES / chunk.length) + 5);
  });
});
