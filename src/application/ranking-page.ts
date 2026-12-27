import type { Animal } from "@/domain/band";
import type { Outfit } from "@/domain/outfit";
import { MIN_CLUB_PLAYERS, type ClubRank, type RankedClub } from "@/domain/club-ranking";
import { familyRankingShown } from "@/domain/family-ranking";

import type { FamilyRankingRepository } from "./family-ranking";
import type { ClubPlayer, RankingRow } from "./rankings";

/** How many players a page of the general ranking lists (#1854). */
export const RANKING_PAGE_SIZE = 50;

/** A player of the general ranking as the database ranks them (#1854): never their id (#1357). */
export type RankedLine = {
  /** Place in the list, from 1: tied players are listed by pseudo. */
  line: number;
  rank: number;
  pseudo: string;
  outfit: Outfit;
  club: string | null;
  clubId: string | null;
  points: number;
  perfectPodiums: number;
  winnersFound: number;
  /** Places won since the previous ranking; null for a new player or without one. */
  change: number | null;
  /** The reader's own line. */
  isMe: boolean;
};

/**
 * One page of a ranking: the lines `offset + 1` to `offset + limit`, plus the reader's own line,
 * their two neighbours on each side, the last player ranked ahead of them and the first one behind.
 */
export type RankedPage = { players: number; lines: RankedLine[] };

/** A club of the club ranking, its players best first (#386, #1132). */
export type ClubStanding = ClubRank & {
  members: { pseudo: string; points: number; isMe: boolean }[];
};

export type RankingPageQuery = {
  competitionSlugs: string[];
  /** The competitions of the previous ranking (#661); absent or null: no move. */
  previousSlugs?: string[] | null;
  /** Only the players of this family of the band who agreed (#1342). */
  family?: Animal;
  offset: number;
  limit: number;
};

/**
 * Port: the rankings added up by the database (#1854), one line per player or per club, a page at
 * a time. Real adapter = Supabase, fake = in memory (the domain's ranking).
 */
export interface RankingPageRepository {
  page(query: RankingPageQuery): Promise<RankedPage>;
  clubs(query: { competitionSlugs: string[]; minPlayers: number }): Promise<ClubStanding[]>;
}

/** A row of a ranking page, with its place in the list. */
export type PagedRow = RankingRow & { line: number };

/** A page of the general ranking: the rows read and where they stand. */
export type GeneralRankingPage = {
  /** Every player ranked, not only those read. */
  players: number;
  /** The page shown, from 1, and how many there are. */
  page: number;
  pages: number;
  /** Every row read: the page, the reader's line and what « Ta place » needs around it. */
  rows: PagedRow[];
  /** The rows the list shows: the page, then the reader's line and two neighbours on each side. */
  listed: PagedRow[];
};

/** Neighbours of the reader the list shows on each side. */
const NEIGHBOURS = 2;

/**
 * The key of a row: the reader's id on their own line (the page finds them by it), the pseudo
 * otherwise (unique whatever the case, linked to no account).
 */
const keyOf = (line: { pseudo: string; isMe: boolean }, userId: string | undefined) =>
  line.isMe && userId ? userId : line.pseudo;

const rowOf = (line: RankedLine, userId: string | undefined): PagedRow => ({
  userId: keyOf(line, userId),
  pseudo: line.pseudo,
  outfit: line.outfit,
  club: line.club,
  points: line.points,
  perfectPodiums: line.perfectPodiums,
  winnersFound: line.winnersFound,
  rank: line.rank,
  change: line.change,
  line: line.line,
});

/**
 * The last page the database can read: ranking_page counts in Postgres `int`, so an offset plus
 * a page past 2^31 - 1 fails (break-check v0.56, #1861). A page asked beyond it reads this one,
 * then the last page as for any page past the end.
 */
const MAX_PAGE = Math.floor((2 ** 31 - 1) / RANKING_PAGE_SIZE);

const pagesOf = (players: number) => Math.max(1, Math.ceil(players / RANKING_PAGE_SIZE));

/** Reads the page asked of a ranking (from 1), the last one when it is past the end. */
export async function readRankingPage<T extends { players: number }>(
  asked: number,
  read: (range: { offset: number; limit: number }) => Promise<T>,
): Promise<{ page: number; pages: number; found: T }> {
  const at = (page: number) =>
    read({ offset: (page - 1) * RANKING_PAGE_SIZE, limit: RANKING_PAGE_SIZE });
  let page = Number.isInteger(asked) && asked > 1 ? Math.min(asked, MAX_PAGE) : 1;
  let found = await at(page);
  if (page > pagesOf(found.players)) {
    page = pagesOf(found.players);
    found = await at(page);
  }
  return { page, pages: pagesOf(found.players), found };
}

/**
 * A page of the general ranking (#1854): the points added up by the database, one page of
 * players, and the reader's own line wherever they stand. A page past the last shows the last.
 */
export function getGeneralRankingPage(ports: { pages: RankingPageRepository }) {
  return {
    async execute(
      input: Omit<RankingPageQuery, "offset" | "limit"> & { page?: number; userId?: string },
    ): Promise<GeneralRankingPage> {
      const { page: asked = 1, userId, ...query } = input;
      const { page, pages, found } = await readRankingPage(asked, (range) =>
        ports.pages.page({ ...query, ...range }),
      );
      const rows = found.lines.map((l) => rowOf(l, userId));
      const from = (page - 1) * RANKING_PAGE_SIZE;
      const me = found.lines.find((l) => l.isMe)?.line;
      const listed = rows.filter(
        (r) =>
          (r.line > from && r.line <= from + RANKING_PAGE_SIZE) ||
          (me !== undefined && Math.abs(r.line - me) <= NEIGHBOURS),
      );
      return { players: found.players, page, pages, rows, listed };
    },
  };
}

/** The ranking of a family: how many players agreed, and their ranking once they are enough. */
export type FamilyRanking = {
  animal: Animal;
  players: number;
  /** Null while fewer players than the minimum agreed. */
  ranking: GeneralRankingPage | null;
};

/**
 * The ranking of a family of the band (#1342): the players who agreed, on the points of the
 * competitions given (the season, as « Général »), with their moves, a page at a time (#1854). No
 * ranking, and no points read, while fewer players than the minimum agreed.
 */
export function getFamilyRankingPage(ports: {
  pages: RankingPageRepository;
  families: Pick<FamilyRankingRepository, "counts">;
}) {
  return {
    async execute(
      input: Omit<RankingPageQuery, "offset" | "limit" | "family"> & {
        animal: Animal;
        page?: number;
        userId?: string;
      },
    ): Promise<FamilyRanking> {
      const { animal, ...rest } = input;
      const players = (await ports.families.counts())[animal] ?? 0;
      if (!familyRankingShown(players)) return { animal, players, ranking: null };
      const ranking = await getGeneralRankingPage(ports).execute({ ...rest, family: animal });
      return { animal, players, ranking };
    },
  };
}

/**
 * Clubs ranked on the average points of their players over the competitions given (#386), each
 * with its players, best first (#1132), added up by the database (#1854). A player is known by
 * their pseudo, the reader by their id.
 */
export function getClubStandings(ports: { pages: RankingPageRepository }) {
  return {
    async execute(input: {
      competitionSlugs: string[];
      userId?: string;
      /** The minimum set by the admin (#1321); 3 when not given. */
      minPlayers?: number;
    }): Promise<RankedClub<ClubPlayer>[]> {
      const clubs = await ports.pages.clubs({
        competitionSlugs: input.competitionSlugs,
        minPlayers: input.minPlayers ?? MIN_CLUB_PLAYERS,
      });
      return clubs.map(({ members, ...club }) => ({
        ...club,
        members: members.map((m) => ({
          userId: keyOf(m, input.userId),
          pseudo: m.pseudo,
          points: m.points,
        })),
      }));
    },
  };
}

/** The reader's place in a ranking (#1963): their rank, points, and how many players are ranked. */
export type MyRankingPlace = { rank: number; points: number; players: number };

/**
 * The reader's place in the general ranking of the competitions given (a season, or every season
 * for the total, #1963): their own line alone, no page of other players; null when they have none.
 */
export function getMyRankingPlace(ports: { pages: RankingPageRepository }) {
  return {
    async execute(input: { competitionSlugs: string[] }): Promise<MyRankingPlace | null> {
      if (input.competitionSlugs.length === 0) return null;
      const found = await ports.pages.page({
        competitionSlugs: input.competitionSlugs,
        offset: 0,
        limit: 0,
      });
      const me = found.lines.find((l) => l.isMe);
      return me ? { rank: me.rank, points: me.points, players: found.players } : null;
    },
  };
}
