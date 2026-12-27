import type { CompetitionAdminRepository } from "@/application/create-competition";
import type { DisciplineRepository } from "@/application/disciplines";
import type { LeagueJokerRepository } from "@/application/league-jokers";
import type { EventReader } from "@/application/list-events";
import type { RankingPageQuery, RankingPageRepository } from "@/application/ranking-page";
import type { ScoringRuleRepository } from "@/application/scoring-rules";
import type { JokerGame } from "@/domain/league-jokers";

/**
 * The public data kept across requests (#693): it changes rarely and is the same for everyone.
 * The rankings are public too (#573, #824, #1854): read without a session, they hold the public
 * face of each player (pseudo, outfit, club, points) and nothing of the one reading them.
 * Personal data (predictions, leagues, profile, Manager) is never cached here.
 */
export type PublicTag = "competitions" | "events" | "disciplines" | "scale" | "rankings" | "jokers";

export const PUBLIC_TAGS: readonly PublicTag[] = [
  "competitions",
  "events",
  "disciplines",
  "scale",
  "rankings",
  "jokers",
];

/** How long a cached read may be served without an invalidation (a missed one heals by then). */
export const PUBLIC_CACHE_SECONDS = 120;

/**
 * What each change makes stale. A competition counts its events, finals, entered athletes and
 * events with a result (#1225), so event and result changes stale the competitions too. Computed points stale the rankings; so does a change
 * of what a ranking line shows of a player (pseudo, outfit, club, blocked, account deleted), or of
 * the name of their club. The podiums of the event lists show an athlete's name and country (#1070).
 */
export const STALE_AFTER = {
  competition: ["competitions", "events"],
  event: ["events", "competitions"],
  startList: ["events", "competitions"],
  odds: ["events", "competitions"],
  result: ["events", "competitions", "rankings"],
  // The scale of a competition holds the tolerance and the margin of each discipline (#1320).
  discipline: ["disciplines", "events", "scale"],
  scale: ["scale"],
  joker: ["jokers"],
  player: ["rankings"],
  athlete: ["events"],
  club: ["rankings"],
} as const satisfies Record<string, readonly PublicTag[]>;

export type PublicChange = keyof typeof STALE_AFTER;

/**
 * Keeps the result of an async read across requests, under `key` (plus its arguments) and
 * `tags`. Real one: Next.js `unstable_cache` (public-cache.next.ts); tests use a map.
 */
export type Memo = <A extends unknown[], R>(
  read: (...args: A) => Promise<R>,
  key: string,
  tags: readonly PublicTag[],
) => (...args: A) => Promise<R>;

/** The events of a competition from the cache; one event (its lock, start list) stays fresh. */
export function cachedEventReader(reader: EventReader, memo: Memo): EventReader {
  return {
    ...reader,
    listByCompetition: memo((slug: string) => reader.listByCompetition(slug), "events", ["events"]),
  };
}

/** The competition list from the cache; a competition file (admin) stays fresh. */
export function cachedCompetitions(
  repository: CompetitionAdminRepository,
  memo: Memo,
): CompetitionAdminRepository {
  return {
    ...repository,
    list: memo(() => repository.list(), "competitions", ["competitions"]),
  };
}

/** The disciplines from the cache (read only: the admin writes through its own client). */
export function cachedDisciplines(
  repository: DisciplineRepository,
  memo: Memo,
): DisciplineRepository {
  return {
    ...repository,
    // Another key than before #2379: an entry kept without the plausible marks is not read.
    list: memo(() => repository.list(), "disciplines-marks", ["disciplines"]),
  };
}

/**
 * The scale from the cache (read only: the admin writes through its own client). The one of a
 * competition depends on its first lock too, so on its events (#1309).
 */
export function cachedScale(repository: ScoringRuleRepository, memo: Memo): ScoringRuleRepository {
  return {
    ...repository,
    list: memo(() => repository.list(), "scale", ["scale"]),
    ofCompetition: memo((slug: string) => repository.ofCompetition(slug), "competition-scale", [
      "scale",
      "events",
    ]),
  };
}

/** The catalogue of the jokers from the cache: which ones the rules explain (#2378). */
export function cachedJokers(
  repository: Pick<LeagueJokerRepository, "catalogue">,
  memo: Memo,
): Pick<LeagueJokerRepository, "catalogue"> {
  return {
    catalogue: memo((game: JokerGame) => repository.catalogue(game), "jokers", ["jokers"]),
  };
}

/**
 * The general and club rankings from the cache (#824), added up by the database a page at a time
 * (#1854). Keyed on the query only: the reader must be the anonymous one, who has no line of their
 * own.
 */
export function cachedRankingPages(
  repository: RankingPageRepository,
  memo: Memo,
): RankingPageRepository {
  return {
    // Another key than before #2583: a page kept without the outfits is not read.
    page: memo((query: RankingPageQuery) => repository.page(query), "ranking-page-outfits", [
      "rankings",
    ]),
    clubs: memo(
      (query: { competitionSlugs: string[]; minPlayers: number }) => repository.clubs(query),
      "club-ranking",
      ["rankings"],
    ),
  };
}
