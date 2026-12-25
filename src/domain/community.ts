import { parisToUtc, utcToParis } from "./competition";
import type { FeedMoment } from "./league-moments";

/**
 * The « Dans ma communauté » block of the home (#673): the moments of my leagues, the FrenchTrack
 * announcements and the polls published by the admin. Players write no text (non-goal 6).
 */

/** What an announcement is about; its label lives in the messages file. */
export const ANNOUNCEMENT_KINDS = [
  "episode",
  "competition_open",
  "schedule",
  "scale",
  "joker",
] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

export const ANNOUNCEMENT_TITLE_MAX = 60;
export const ANNOUNCEMENT_SUBTITLE_MAX = 120;
export const ANNOUNCEMENT_LINK_MAX = 300;
export const POLL_QUESTION_MAX = 120;
export const POLL_OPTION_MAX = 40;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 4;

export type AnnouncementInput = {
  kind: AnnouncementKind;
  title: string;
  subtitle: string | null;
  /** An https address (where to listen to an episode) or a page of the app ("/…"). */
  link: string | null;
};

export type Announcement = AnnouncementInput & {
  id: string;
  /** ISO 8601. */
  publishedAt: string;
};

export type PollInput = {
  question: string;
  options: string[];
  /** ISO 8601. */
  closesAt: string;
};

export type Poll = PollInput & {
  id: string;
  /** The answer the player chose (0 for the first); null before their vote. */
  myChoice: number | null;
  /** One count per answer; null while the player may not read them (before voting, poll open). */
  votes: number[] | null;
};

/** A moment of one of my leagues, with the league it happened in. */
export type CommunityMoment = FeedMoment & { leagueId: string; leagueName: string };

export const isAnnouncementKind = (kind: string): kind is AnnouncementKind =>
  (ANNOUNCEMENT_KINDS as readonly string[]).includes(kind);
/**
 * An https address, or a page of the app ("/…"). "//host" and "/\\host" are refused: a browser reads
 * them as another site.
 */
export const isAnnouncementLink = (link: string) =>
  link.length <= ANNOUNCEMENT_LINK_MAX &&
  !/\s/.test(link) &&
  ((link.startsWith("https://") && link.length > "https://".length) ||
    (link.startsWith("/") && !link.startsWith("//") && !link.startsWith("/\\")));

/** The domain shown to the players under an announcement; null for a page of the app. */
export function linkDomain(link: string | null): string | null {
  if (!link || !isAnnouncementLink(link) || link.startsWith("/")) return null;
  try {
    return new URL(link).hostname || null;
  } catch {
    return null;
  }
}

/** When an announcement goes online, and when it goes away (null: by hand). */
export type AnnouncementSchedule = {
  /** ISO 8601; null: now. */
  publishAt: string | null;
  /** ISO 8601; null: stays until the admin removes it. */
  removeAt: string | null;
};

export const PUBLISH_PRESETS = ["now", "tonight", "tomorrow", "custom"] as const;
export type PublishPreset = (typeof PUBLISH_PRESETS)[number];
export const REMOVE_PRESETS = ["days3", "days7", "manual"] as const;
export type RemovePreset = (typeof REMOVE_PRESETS)[number];

/** The instant of a publish preset, in Paris time: tonight 19:00 (tomorrow once past), tomorrow 07:00. */
export function publishInstant(preset: "now" | "tonight" | "tomorrow", now: Date): string | null {
  if (preset === "now") return null;
  const today = utcToParis(now.toISOString()).slice(0, 10);
  const day = (offset: number) =>
    new Date(Date.parse(`${today}T12:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
  if (preset === "tomorrow") return parisToUtc(`${day(1)}T07:00`);
  const tonight = parisToUtc(`${today}T19:00`);
  return Date.parse(tonight) > now.getTime() ? tonight : parisToUtc(`${day(1)}T19:00`);
}

/** The removal instant of a preset, counted from the publication; null: by hand. */
export function removeInstant(preset: RemovePreset, publishAt: string | null, now: Date) {
  if (preset === "manual") return null;
  const from = publishAt ? Date.parse(publishAt) : now.getTime();
  return new Date(from + (preset === "days3" ? 3 : 7) * 86400000).toISOString();
}

/** The schedule as typed: dates must be real, in the future for a publication, removal after it. */
export function checkSchedule(
  input: { publishAt: string; removeAt: string },
  now: Date,
): AnnouncementSchedule | "ANNOUNCEMENT_INVALID" {
  const publishAt = input.publishAt.trim() || null;
  const removeAt = input.removeAt.trim() || null;
  const publish = publishAt ? Date.parse(publishAt) : now.getTime();
  if (Number.isNaN(publish)) return "ANNOUNCEMENT_INVALID";
  if (removeAt !== null) {
    const remove = Date.parse(removeAt);
    if (Number.isNaN(remove) || remove <= Math.max(publish, now.getTime())) {
      return "ANNOUNCEMENT_INVALID";
    }
  }
  return { publishAt, removeAt };
}

/** An announcement of the back-office list: its schedule and its aggregated counters. */
export type AdminAnnouncement = Announcement & {
  /** ISO 8601; null: until removed by hand. */
  removeAt: string | null;
  notify: boolean;
  views: number;
  clicks: number;
};

export type AnnouncementStatus = "scheduled" | "online" | "ended";

export function announcementStatus(a: AdminAnnouncement, now: Date): AnnouncementStatus {
  if (Date.parse(a.publishedAt) > now.getTime()) return "scheduled";
  if (a.removeAt !== null && Date.parse(a.removeAt) <= now.getTime()) return "ended";
  return "online";
}

/** Share of the viewers who opened it, in whole percents; 0 without a view. */
export const openRate = (a: { views: number; clicks: number }) =>
  a.views === 0 ? 0 : Math.min(100, Math.round((a.clicks * 100) / a.views));

/**
 * The episode the podcast card of the home shows (#896): the latest published one (removed ones are
 * gone), null when there is none; the community block of the home then leaves episodes out.
 */
export function latestEpisode(announcements: Announcement[]): Announcement | null {
  return announcements.reduce<Announcement | null>(
    (latest, a) =>
      a.kind === "episode" &&
      (!latest || Date.parse(a.publishedAt) > Date.parse(latest.publishedAt))
        ? a
        : latest,
    null,
  );
}

/** An announcement as typed in the back-office, trimmed; refused when a field is out of bounds. */
export function checkAnnouncement(input: {
  kind: string;
  title: string;
  subtitle: string;
  link: string;
}): AnnouncementInput | "ANNOUNCEMENT_INVALID" {
  const title = input.title.trim();
  const subtitle = input.subtitle.trim() || null;
  const link = input.link.trim() || null;
  if (!isAnnouncementKind(input.kind)) return "ANNOUNCEMENT_INVALID";
  if (title.length === 0 || title.length > ANNOUNCEMENT_TITLE_MAX) return "ANNOUNCEMENT_INVALID";
  if (subtitle && subtitle.length > ANNOUNCEMENT_SUBTITLE_MAX) return "ANNOUNCEMENT_INVALID";
  if (link ? !isAnnouncementLink(link) : input.kind === "episode") return "ANNOUNCEMENT_INVALID";
  return { kind: input.kind, title, subtitle, link };
}

/**
 * A poll as typed in the back-office: a question, 2 to 4 distinct answers (the empty ones left
 * out), a closing date to come.
 */
export function checkPoll(input: PollInput, now: Date): PollInput | "POLL_INVALID" {
  const question = input.question.trim();
  const options = input.options.map((o) => o.trim()).filter((o) => o.length > 0);
  const closes = Date.parse(input.closesAt);
  if (question.length === 0 || question.length > POLL_QUESTION_MAX) return "POLL_INVALID";
  if (options.length < POLL_OPTIONS_MIN || options.length > POLL_OPTIONS_MAX) return "POLL_INVALID";
  if (options.some((o) => o.length > POLL_OPTION_MAX)) return "POLL_INVALID";
  if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) return "POLL_INVALID";
  if (Number.isNaN(closes) || closes <= now.getTime()) return "POLL_INVALID";
  return { question, options, closesAt: input.closesAt };
}

/** Open: the player may vote; voted: they did, they see the results; closed: results for all. */
export function pollPhase(poll: Poll, now: Date): "open" | "voted" | "closed" {
  if (Date.parse(poll.closesAt) <= now.getTime()) return "closed";
  return poll.myChoice === null ? "open" : "voted";
}

/**
 * The votes of each answer and its share in whole percents. The shares add up to 100 once someone
 * voted (largest remainder; a tie goes to the first answer).
 */
export function pollResults(votes: number[]): {
  total: number;
  answers: { votes: number; percent: number }[];
} {
  const total = votes.reduce((sum, v) => sum + v, 0);
  if (total === 0) return { total, answers: votes.map((v) => ({ votes: v, percent: 0 })) };
  const exact = votes.map((v) => (v * 100) / total);
  const percents = exact.map(Math.floor);
  let left = 100 - percents.reduce((sum, p) => sum + p, 0);
  const byRemainder = exact
    .map((e, i) => ({ i, rest: e - Math.floor(e) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of byRemainder) {
    if (left === 0) break;
    percents[i] += 1;
    left -= 1;
  }
  return { total, answers: votes.map((v, i) => ({ votes: v, percent: percents[i] })) };
}

/** The one card « Ma communauté » shows on the home (#1451). */
export type HomeCommunityCard =
  | { kind: "poll"; poll: Poll }
  | { kind: "episode"; announcement: Announcement }
  | { kind: "announcement"; announcement: Announcement }
  | { kind: "season_end"; moment: CommunityMoment };

/**
 * The most useful card of the moment for the home (#1451): a poll the player can still vote in
 * (one tap), else the latest podcast episode, else the latest announcement, else the latest end of
 * season of one of their leagues. Null when there is none of these.
 */
export function homeCommunityCard(
  community: { polls: Poll[]; announcements: Announcement[]; moments: CommunityMoment[] },
  now: Date,
): HomeCommunityCard | null {
  const poll = community.polls.find((p) => pollPhase(p, now) === "open");
  if (poll) return { kind: "poll", poll };
  const episode = latestEpisode(community.announcements);
  if (episode) return { kind: "episode", announcement: episode };
  const announcement = latestOf(community.announcements, (a) => a.publishedAt);
  if (announcement) return { kind: "announcement", announcement };
  const moment = latestOf(
    // A podium made again (#1316) names nobody: it is no end of season.
    community.moments.filter(
      (m) => m.kind === "trophy" && m.trophy?.kind === "league" && !m.trophy.updated,
    ),
    (m) => m.happenedAt,
  );
  return moment ? { kind: "season_end", moment } : null;
}

function latestOf<T>(items: T[], at: (item: T) => string): T | null {
  return items.reduce<T | null>(
    (latest, item) => (!latest || Date.parse(at(item)) > Date.parse(at(latest)) ? item : latest),
    null,
  );
}

/** How long a moment of a league counts as news: the last 24 hours, no visit recorded (#1989). */
const LEAGUE_NEWS_WINDOW_MS = 86_400_000;

/** A league with news: how many moments of the last 24 hours, and when the latest happened. */
export type LeagueNews = { leagueId: string; leagueName: string; count: number; at: string };

/**
 * The leagues that moved in the last 24 hours, most moments first (then by name). A league with
 * nothing new is left out.
 */
export function leagueNews(moments: CommunityMoment[], now: Date): LeagueNews[] {
  const since = now.getTime() - LEAGUE_NEWS_WINDOW_MS;
  const byLeague = new Map<string, LeagueNews>();
  for (const m of moments) {
    const at = Date.parse(m.happenedAt);
    if (at < since || at > now.getTime()) continue;
    const known = byLeague.get(m.leagueId);
    byLeague.set(m.leagueId, {
      leagueId: m.leagueId,
      leagueName: m.leagueName,
      count: (known?.count ?? 0) + 1,
      at: known && known.at > m.happenedAt ? known.at : m.happenedAt,
    });
  }
  return [...byLeague.values()].sort(
    (a, b) => b.count - a.count || a.leagueName.localeCompare(b.leagueName, "fr"),
  );
}

/**
 * The moments of several leagues in one list, latest first, each with its league; at most `limit`.
 * The order of the leagues changes nothing.
 */
export function communityMoments(
  feeds: { league: { id: string; name: string }; moments: FeedMoment[] }[],
  limit: number,
): CommunityMoment[] {
  return feeds
    .flatMap(({ league, moments }) =>
      moments.map((m) => ({ ...m, leagueId: league.id, leagueName: league.name })),
    )
    .sort(
      (a, b) =>
        b.happenedAt.localeCompare(a.happenedAt) ||
        a.leagueId.localeCompare(b.leagueId) ||
        a.key.localeCompare(b.key),
    )
    .slice(0, Math.max(0, limit));
}

/**
 * One evening of one league (#1452): everything that happened there the same competition day, as
 * one card. A season end (a league trophy with its podium) leads the card and folds the other
 * trophies and badges of the evening under it (`awards`); otherwise every moment is a simple line.
 */
export type LeagueEvening = {
  id: string;
  leagueId: string;
  leagueName: string;
  /** The competition day (Paris time), `YYYY-MM-DD`. */
  day: string;
  /** ISO 8601: the latest moment of the evening. */
  happenedAt: string;
  seasonEnd: CommunityMoment | null;
  awards: CommunityMoment[];
  lines: CommunityMoment[];
};

const isAward = (m: CommunityMoment) => m.kind === "trophy" || m.kind === "badge";
const isSeasonEnd = (m: CommunityMoment) =>
  m.kind === "trophy" && m.trophy?.kind === "league" && (m.trophy.podium?.length ?? 0) > 0;

/**
 * Groups the moments by league and competition day, latest evening first; the order of the input
 * changes nothing.
 */
export function leagueEvenings(
  moments: CommunityMoment[],
  dayOf: (instant: string) => string,
): LeagueEvening[] {
  const sorted = [...moments].sort(
    (a, b) =>
      b.happenedAt.localeCompare(a.happenedAt) ||
      a.leagueId.localeCompare(b.leagueId) ||
      a.key.localeCompare(b.key),
  );
  const groups = new Map<string, CommunityMoment[]>();
  for (const moment of sorted) {
    const id = `${moment.leagueId}:${dayOf(moment.happenedAt)}`;
    groups.set(id, [...(groups.get(id) ?? []), moment]);
  }
  return [...groups.entries()].map(([id, group]) => {
    const seasonEnd = group.find(isSeasonEnd) ?? null;
    const rest = group.filter((m) => m !== seasonEnd);
    return {
      id,
      leagueId: group[0].leagueId,
      leagueName: group[0].leagueName,
      day: dayOf(group[0].happenedAt),
      happenedAt: group[0].happenedAt,
      seasonEnd,
      awards: seasonEnd ? rest.filter(isAward) : [],
      lines: seasonEnd ? rest.filter((m) => !isAward(m)) : rest,
    };
  });
}

/** One card of « Dans tes ligues » (#1846): an evening of a league, or the badges of one day. */
export type LeagueFeedItem =
  | { kind: "evening"; id: string; happenedAt: string; evening: LeagueEvening }
  | {
      kind: "badges";
      id: string;
      happenedAt: string;
      day: string;
      /** Latest first, from every league of the player. */
      badges: CommunityMoment[];
      leagueCount: number;
    };

/**
 * The cards of « Dans tes ligues », latest first: the badges of the same day, in any league, make
 * one card (« 6 badges gagnés, dans 4 de tes ligues »); a season end keeps its card and folds its
 * own awards; every other moment stays a line of its evening.
 */
export function leagueFeedItems(
  moments: CommunityMoment[],
  dayOf: (instant: string) => string,
): LeagueFeedItem[] {
  const items: LeagueFeedItem[] = [];
  const byDay = new Map<string, CommunityMoment[]>();
  for (const evening of leagueEvenings(moments, dayOf)) {
    if (evening.seasonEnd) {
      items.push({ kind: "evening", id: evening.id, happenedAt: evening.happenedAt, evening });
      continue;
    }
    const badges = evening.lines.filter((m) => m.kind === "badge");
    const lines = evening.lines.filter((m) => m.kind !== "badge");
    byDay.set(evening.day, [...(byDay.get(evening.day) ?? []), ...badges]);
    if (lines.length > 0) {
      items.push({
        kind: "evening",
        id: evening.id,
        happenedAt: lines[0].happenedAt,
        evening: { ...evening, happenedAt: lines[0].happenedAt, lines },
      });
    }
  }
  for (const [day, group] of byDay) {
    if (group.length === 0) continue;
    const badges = [...group].sort(
      (a, b) => b.happenedAt.localeCompare(a.happenedAt) || a.key.localeCompare(b.key),
    );
    items.push({
      kind: "badges",
      id: `badges:${day}`,
      happenedAt: badges[0].happenedAt,
      day,
      badges,
      leagueCount: new Set(badges.map((m) => m.leagueId)).size,
    });
  }
  return items.sort((a, b) => b.happenedAt.localeCompare(a.happenedAt) || a.id.localeCompare(b.id));
}

/** A line of the home card « Ma communauté » (#1846): what it is, in one sentence, and where. */
export type HomeNews = {
  id: string;
  kind: "poll" | "episode" | "announcement" | "leagues" | "challenge";
  /** ISO 8601. */
  at: string;
  /** « Dans tes ligues »: how many moments of the last 24 hours; the sentence is built by the screen. */
  count?: number;
  text?: string;
};

/**
 * The latest news of the home card, latest first, at most `limit`: polls still open, announcements,
 * and one line « Dans tes ligues » counting the moments of the last 24 hours. An episode is never
 * tied to a race.
 */
export function homeNews(
  community: { polls: Poll[]; announcements: Announcement[]; moments: CommunityMoment[] },
  now: Date,
  limit = 3,
): HomeNews[] {
  const news: HomeNews[] = [];
  for (const p of community.polls) {
    if (pollPhase(p, now) === "open")
      news.push({ id: `poll:${p.id}`, kind: "poll", at: p.closesAt, text: p.question });
  }
  for (const a of community.announcements) {
    news.push({
      id: `a:${a.id}`,
      kind: a.kind === "episode" ? "episode" : "announcement",
      at: a.publishedAt,
      text: a.title,
    });
  }
  const leagues = leagueNews(community.moments, now);
  if (leagues.length > 0) {
    news.push({
      id: "leagues",
      kind: "leagues",
      at: leagues.reduce((latest, l) => (l.at > latest ? l.at : latest), ""),
      count: leagues.reduce((n, l) => n + l.count, 0),
    });
  }
  return news.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id)).slice(0, limit);
}
