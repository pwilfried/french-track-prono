import { describe, expect, it } from "vitest";

import { allowedEpisodeHosts, checkEpisodeLink, checkFeedUrl, parsePodcastFeed } from "./podcast";

const FEED = "https://feeds.example.test/frenchtrack.xml";
const item = (parts: Record<string, string>) =>
  `<item>${Object.entries(parts)
    .map(([tag, value]) => `<${tag}>${value}</${tag}>`)
    .join("")}</item>`;
const feed = (...items: string[]) => `<rss><channel>${items.join("")}</channel></rss>`;
const episode = {
  title: "Épisode 12",
  link: "https://feeds.example.test/ep12",
  guid: "ep-12",
  pubDate: "Sat, 19 Dec 2026 10:00:00 GMT",
};

describe("checkFeedUrl", () => {
  it("accepts an https address and refuses http, credentials and other text", () => {
    expect(checkFeedUrl(" https://feeds.example.test/a.xml ")).toBe(
      "https://feeds.example.test/a.xml",
    );
    expect(checkFeedUrl("http://feeds.example.test/a.xml")).toBeNull();
    expect(checkFeedUrl("https://user:pw@feeds.example.test/a.xml")).toBeNull();
    expect(checkFeedUrl("javascript:alert(1)")).toBeNull();
    expect(checkFeedUrl("")).toBeNull();
  });
});

describe("parsePodcastFeed", () => {
  it("reads title, subtitle, link and date of an episode", () => {
    const [first] = parsePodcastFeed(
      feed(item({ ...episode, "itunes:subtitle": "Un entretien" })),
      FEED,
    );
    expect(first).toEqual({
      guid: "ep-12",
      title: "Épisode 12",
      subtitle: "Un entretien",
      link: "https://feeds.example.test/ep12",
      publishedAt: "2026-12-19T10:00:00.000Z",
    });
  });

  it("strips HTML, opens CDATA and decodes entities", () => {
    const [first] = parsePodcastFeed(
      feed(
        item({
          ...episode,
          title: "<![CDATA[<b>Salut</b> &amp; bienvenue]]>",
          description: "&lt;script&gt;alert(1)&lt;/script&gt;<p>Texte&nbsp;ok</p>",
        }),
      ),
      FEED,
    );
    expect(first.title).toBe("Salut & bienvenue");
    expect(first.subtitle).toBe("alert(1) Texte ok");
  });

  it("bounds the title and the subtitle", () => {
    const [first] = parsePodcastFeed(
      feed(item({ ...episode, title: "t".repeat(200), description: "s".repeat(500) })),
      FEED,
    );
    expect(first.title).toHaveLength(60);
    expect(first.subtitle).toHaveLength(120);
  });

  it("leaves out a link that is not https or not on the domain of the feed", () => {
    const xml = feed(
      item({ ...episode, guid: "a", link: "http://www.example.test/a" }),
      item({ ...episode, guid: "b", link: "https://evil.test/b" }),
      item({ ...episode, guid: "c", link: "https://example.test.evil.test/c" }),
      item({ ...episode, guid: "d", link: "javascript:alert(1)" }),
      item({ ...episode, guid: "e", link: "https://feeds.example.test/e" }),
    );
    expect(parsePodcastFeed(xml, FEED).map((e) => e.guid)).toEqual(["e"]);
  });

  it("refuses a link on another tenant of a shared host, unless the admin lists it", () => {
    for (const [link, feedUrl] of [
      ["https://attacker.github.io/x", "https://show.github.io/feed.xml"],
      ["https://other.co.uk/x", "https://show.co.uk/feed.xml"],
      ["https://www.example.test/x", "https://feeds.example.test/f.xml"],
    ]) {
      expect(checkEpisodeLink(link, feedUrl)).toBeNull();
    }
    expect(checkEpisodeLink("https://show.github.io/x", "https://show.github.io/f.xml")).toBe(
      "https://show.github.io/x",
    );
    expect(
      checkEpisodeLink("https://www.example.test/x", "https://feeds.example.test/f.xml", [
        "WWW.example.test",
      ]),
    ).toBe("https://www.example.test/x");
  });

  it("accepts the episode host of the real podcast only for its own feed host", () => {
    const real = "https://feeds.podcastics.com/frenchtrack.xml";
    const link = (url: string, feedUrl = real) =>
      checkEpisodeLink(url, feedUrl, allowedEpisodeHosts(feedUrl));
    expect(link("https://www.podcastics.com/episode/1")).toBe(
      "https://www.podcastics.com/episode/1",
    );
    expect(link("https://podcastics.com.evil.test/e")).toBeNull();
    expect(link("https://evil.podcastics.com/e")).toBeNull();
    expect(link("http://www.podcastics.com/e")).toBeNull();
    expect(link("https://www.podcastics.com/e", FEED)).toBeNull();
    expect(link("https://www.podcastics.com/e", "https://evil.podcastics.com/f.xml")).toBeNull();
  });

  it("returns the newest first, five at most, and survives garbage", () => {
    const items = Array.from({ length: 8 }, (_v, i) =>
      item({ ...episode, guid: `g${i}`, pubDate: `Sat, ${10 + i} Dec 2026 10:00:00 GMT` }),
    );
    expect(parsePodcastFeed(feed(...items), FEED).map((e) => e.guid)).toEqual([
      "g7",
      "g6",
      "g5",
      "g4",
      "g3",
    ]);
    expect(parsePodcastFeed("<<<not xml", FEED)).toEqual([]);
    expect(parsePodcastFeed(feed(item({ title: "Sans date" })), FEED)).toEqual([]);
  });
});

describe("a trapped feed (break check v0.59)", () => {
  it("never lets an angle bracket through, even double encoded", () => {
    const [first] = parsePodcastFeed(
      feed(
        item({
          ...episode,
          title: "<![CDATA[<script>alert(1)</script>Ep]]>",
          description: "&amp;lt;img src=x onerror=alert(1)&amp;gt;",
        }),
      ),
      FEED,
    );
    expect(first.title).not.toMatch(/[<>]/);
    expect(first.subtitle).not.toMatch(/[<>]/);
  });

  it("drops control and direction characters and null entities", () => {
    const [first] = parsePodcastFeed(
      feed(item({ ...episode, title: "Ep‮21\u0000 &#0; fin" })),
      FEED,
    );
    expect(first.title).toBe("Ep 21 fin");
  });

  it("refuses a link that hides another host behind credentials or entities", () => {
    const xml = feed(
      item({ ...episode, guid: "a", link: "https://www.example.test@evil.test/a" }),
      item({ ...episode, guid: "b", link: "https://evil.test@www.example.test/b" }),
      item({ ...episode, guid: "c", link: "https&#58;//evil.test/c" }),
      item({ ...episode, guid: "d", link: "data:text/html,<b>x</b>" }),
    );
    expect(parsePodcastFeed(xml, FEED)).toEqual([]);
  });

  it("reads nothing of a feed over the size limit", () => {
    const big = feed(item(episode), `<!--${"x".repeat(1_000_001)}-->`);
    expect(parsePodcastFeed(big, FEED)).toEqual([]);
  });
});
