import {
  ANNOUNCEMENT_LINK_MAX,
  ANNOUNCEMENT_SUBTITLE_MAX,
  ANNOUNCEMENT_TITLE_MAX,
} from "./community";

/**
 * The podcast feed (#1329): the content of the RSS feed is not trusted. Only a title, a subtitle
 * and a listening link come out of it, as plain bounded text; an episode is never tied to a race
 * or an event (the podcast makes interviews, not predictions).
 */

/** The biggest feed read; a bigger answer is refused. */
export const FEED_MAX_BYTES = 1_000_000;
/** The newest items looked at in each run. */
export const FEED_MAX_ITEMS = 5;
export const FEED_URL_MAX = 300;
/** The guid of an episode, as the feed gives it, bounded. */
export const EPISODE_GUID_MAX = 200;

/** The real podcast: the feed is served by one host, the episode pages live on another (#2114). */
export const PODCAST_FEED_HOST = "feeds.podcastics.com";
export const PODCAST_EPISODE_HOST = "www.podcastics.com";

/** Extra hosts accepted for episode links: the exact episode host, only for the real feed host. */
export function allowedEpisodeHosts(feedUrl: string): string[] {
  try {
    return new URL(feedUrl).hostname.toLowerCase() === PODCAST_FEED_HOST
      ? [PODCAST_EPISODE_HOST]
      : [];
  } catch {
    return [];
  }
}

export type PodcastEpisode = {
  guid: string;
  title: string;
  subtitle: string | null;
  /** An https address on the host of the feed (or a host the admin lists). */
  link: string;
  /** ISO 8601. */
  publishedAt: string;
};

/** The address of the feed an admin sets: https, no credentials, bounded; null when refused. */
export function checkFeedUrl(input: string): string | null {
  const value = input.trim();
  if (value.length === 0 || value.length > FEED_URL_MAX) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  hellip: "…",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isInteger(code) && code > 31 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** Plain text of a feed field: CDATA opened, tags dropped, entities decoded, spaces collapsed. */
export function cleanFeedText(raw: string): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, inner: string) => inner);
  const withoutTags = decodeEntities(unwrapped.replace(/<[^>]*>/g, " "));
  // Entities may have produced tags (&lt;b&gt;): drop them too, then any control character.
  return decodeEntities(withoutTags.replace(/<[^>]*>/g, " "))
    .replace(/[<>]/g, "")
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1).trimEnd()}…`;
}

function field(item: string, tag: string): string | null {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i").exec(item);
  return match ? match[1] : null;
}

/**
 * An https link on the very host of the feed, or on a host the admin lists. No "same domain" rule:
 * on a shared host (github.io, co.uk, netlify.app) it would accept any other tenant.
 */
export function checkEpisodeLink(
  link: string,
  feedUrl: string,
  allowedHosts: readonly string[] = [],
): string | null {
  const value = link.trim();
  if (value.length === 0 || value.length > ANNOUNCEMENT_LINK_MAX) return null;
  try {
    const url = new URL(value);
    const feed = new URL(feedUrl);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    const host = url.hostname.toLowerCase();
    const allowed = [feed.hostname, ...allowedHosts].map((h) => h.trim().toLowerCase());
    if (!allowed.includes(host)) return null;
    const href = url.toString();
    return href.length <= ANNOUNCEMENT_LINK_MAX ? href : null;
  } catch {
    return null;
  }
}

/**
 * The newest episodes of an RSS feed, newest first, cleaned and bounded. An item without a title,
 * a guid (or link) or a valid link on the feed's host is left out. Never throws.
 */
export function parsePodcastFeed(
  xml: string,
  feedUrl: string,
  allowedHosts: readonly string[] = [],
): PodcastEpisode[] {
  if (xml.length > FEED_MAX_BYTES) return [];
  const episodes: PodcastEpisode[] = [];
  for (const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
    const item = match[1];
    const title = cleanFeedText(field(item, "title") ?? "");
    const rawLink = cleanFeedText(field(item, "link") ?? "");
    const link = checkEpisodeLink(rawLink, feedUrl, allowedHosts);
    const guid = cleanFeedText(field(item, "guid") ?? "") || rawLink;
    const date = Date.parse(cleanFeedText(field(item, "pubDate") ?? ""));
    if (!title || !link || !guid || guid.length > EPISODE_GUID_MAX || Number.isNaN(date)) continue;
    const subtitle = cleanFeedText(
      field(item, "itunes:subtitle") ?? field(item, "description") ?? "",
    );
    episodes.push({
      guid,
      title: truncate(title, ANNOUNCEMENT_TITLE_MAX),
      subtitle: subtitle ? truncate(subtitle, ANNOUNCEMENT_SUBTITLE_MAX) : null,
      link,
      publishedAt: new Date(date).toISOString(),
    });
  }
  return episodes
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
    .slice(0, FEED_MAX_ITEMS);
}
