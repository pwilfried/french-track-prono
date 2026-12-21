import { describe, expect, it } from "vitest";

import { createHttpPodcastFeed } from "./podcast-feed";

const FEED = "https://feeds.example.test/f.xml";
const xml = `<rss><channel><item><title>Ep</title><link>https://www.example.test/e</link>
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
});
