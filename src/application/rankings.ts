import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import type { DisciplineFamily } from "@/domain/discipline";
import { countsForMember, countsSinceEntry, type MembershipPeriods } from "@/domain/league";
import { countsForFamilies, type LeagueFamilyRule } from "@/domain/league-families";
import {
  eveningRecap,
  lastEvening,
  linesOfDay,
  movesOverEvening,
  movesSinceCompetitions,
  movesSinceYesterday,
  rankPlayers,
  totalsOf,
  type EveningRecap,
  type RankedPlayer,
} from "@/domain/ranking";
import { eventStanding, type EventStanding } from "@/domain/final-result";
import type { JokerValues } from "@/domain/joker-values";
import {
  leaguePoints,
  type JokerMember,
  type JokerPoints,
  type LeaguePlay,
  type PredictionJoker,
} from "@/domain/league-jokers";
import type { ScoreReason } from "@/domain/scoring";

import { UseCaseError } from "./errors";
import type { LeagueJokerRepository } from "./league-jokers";
import type { LeagueMember, LeagueRepository } from "./leagues";

export type RankingLine = {
  userId: string;
  pseudo: string;
  outfit: Outfit;
  /** The player's club, shown on their card (#342); null or absent when none or not visible. */
  club?: string | null;
  /** Id of that club: the club ranking groups by it (#386). */
  clubId?: string | null;
  points: number;
  reasons: ScoreReason[];
  /**
   * What each league joker makes of the points (#1090); absent on a line computed before, without
   * a joker that came after it (« Cocorico », #1248).
   */
  jokers?: Partial<JokerPoints>;
  eventId: string;
  /** Start of the event, ISO 8601: orders the events to find the last computed one. */
  eventStartsAt: string;
  /** Lock of the event, ISO 8601: a league counts it for a member who joined before (#376). */
  eventLockAt?: string;
  /** The competition of the event, set when the lines are read: the moves of #661 use it. */
  competitionSlug?: string;
  /** Family of the event's discipline: a league limited to families counts only theirs (#613). */
  eventFamily?: DisciplineFamily;
  /** The margin of « Chrono » on the event, in its competition (#1320). */
  chronoMargin?: number;
  /** The winner's mark of the event, kept with the points for « Chrono » (#1248). */
  winnerMark?: number;
  /** The joker values of the event's competition (#1311): « Chrono », « Sabotage », « Miroir ». */
  jokerValues?: JokerValues;
};

/** Port: the score lines a ranking is made of. Real adapter = Supabase, fake = in memory. */
export interface RankingRepository {
  /**
   * Every score line of a competition with the pseudos: all players, or only those of `userIds`
   * when given (a league reads its members' lines, not those of every player, #1955).
   */
  competitionLines(competitionSlug: string, userIds?: readonly string[]): Promise<RankingLine[]>;
}

/** A ranked player with the outfit shown next to the pseudo and the places won since yesterday. */
export type RankingRow = RankedPlayer & {
  outfit: Outfit;
  club: string | null;
  change: number | null;
  /**
   * A league member gone (#1202): « left » of their own accord, « removed » by the creator. They
   * keep their place and the points won before; absent for a member present.
   */
  departure?: Departure;
};

/** Why a member is no longer in a league (#1202). */
export type Departure = "left" | "removed";

/** The departure of a member, if they are gone. */
export const departureOf = (m: { leftAt?: string; removed?: boolean }): Departure | undefined =>
  m.leftAt ? (m.removed ? "removed" : "left") : undefined;

/**
 * How a ranking tells each player's move: since the ranking of the competitions `previousSlugs`
 * (#661; null: no previous ranking, no arrow), else since yesterday when `today` (a competition
 * day, YYYY-MM-DD) is given (#551), else not at all.
 */
type MovesInput = { today?: string; previousSlugs?: string[] | null };

const movesOf = (
  lines: RankingLine[],
  pseudoOf: (id: string) => string,
  moves: MovesInput,
): Map<string, number | null> =>
  moves.previousSlugs !== undefined
    ? moves.previousSlugs
      ? movesSinceCompetitions(lines, pseudoOf, moves.previousSlugs)
      : new Map()
    : moves.today
      ? movesSinceYesterday(lines, pseudoOf, moves.today)
      : new Map();

const pseudos = (lines: RankingLine[]) => {
  const byUser = new Map(lines.map((l) => [l.userId, l]));
  return { byUser, pseudoOf: (id: string) => byUser.get(id)?.pseudo ?? "" };
};

/** The players of the lines ranked, each with the move given (none when absent). */
const rankWith = (lines: RankingLine[], changes: Map<string, number | null>): RankingRow[] => {
  const { byUser, pseudoOf } = pseudos(lines);
  return rankPlayers(totalsOf(lines, pseudoOf)).map((player) => ({
    ...player,
    outfit: byUser.get(player.userId)?.outfit ?? DEFAULT_OUTFIT,
    club: lines.find((l) => l.userId === player.userId && l.club)?.club ?? null,
    change: changes.get(player.userId) ?? null,
  }));
};

const rank = (lines: RankingLine[], moves: MovesInput = {}): RankingRow[] =>
  rankWith(lines, movesOf(lines, pseudos(lines).pseudoOf, moves));

/** How many competitions are read together: dozens of reads at once fail now and then (#691). */
const READ_BATCH = 4;

/** The score lines of the competitions given, each tagged with its competition, read in batches. */
export async function linesOf(
  ranking: RankingRepository,
  competitionSlugs: string[],
  /** Only these players' lines; absent: every player's. */
  userIds?: readonly string[],
): Promise<RankingLine[]> {
  const lines: RankingLine[] = [];
  for (let i = 0; i < competitionSlugs.length; i += READ_BATCH) {
    const batch = competitionSlugs.slice(i, i + READ_BATCH);
    const read = await Promise.all(
      batch.map(async (slug) =>
        (await ranking.competitionLines(slug, userIds)).map((l) => ({
          ...l,
          competitionSlug: slug,
        })),
      ),
    );
    lines.push(...read.flat());
  }
  return lines;
}

/** What a league counts (#376, #613, #614): the league ranking and « Ce soir » share it. */
export type LeagueScope = {
  leagueId: string;
  /** The league's families (#613); none or absent: every event counts. */
  families?: LeagueFamilyRule[];
  /** When each competition entered the league (#614); absent: every event counts. */
  competitionAddedAt?: Record<string, string>;
};

export type LeaguePorts = {
  ranking: RankingRepository;
  leagues: Pick<LeagueRepository, "members">;
  /** The jokers played in the league; absent: none counts. */
  jokers?: Pick<LeagueJokerRepository, "plays">;
};

/**
 * The score lines of a league with its jokers, and a line at 0 for each member: a member without
 * points yet is ranked too, and the members read. LEAGUE_NOT_FOUND when the player cannot see it.
 */
export async function leagueScoreLines(
  ports: LeaguePorts,
  input: LeagueScope & { competitionSlugs: string[] },
  /** Lines already read, tagged with their competition: those of the league are kept. */
  readBefore?: RankingLine[],
): Promise<{ lines: RankingLine[]; members: LeagueMember[]; plays: LeaguePlay[] }> {
  const [everyone, plays] = await Promise.all([
    ports.leagues.members(input.leagueId),
    ports.jokers?.plays(input.leagueId) ?? [],
  ]);
  if (!everyone) throw new UseCaseError("LEAGUE_NOT_FOUND");
  // A member excluded from a season (#1316) is out of a ranking of that season's competitions.
  const members = everyone.filter(
    (m) =>
      !m.excludedFrom ||
      input.competitionSlugs.length === 0 ||
      !input.competitionSlugs.every((slug) => m.excludedFrom!.includes(slug)),
  );
  // The members first, then only their lines: a league of 15 read every player's lines of every
  // competition, thousands per competition, and /classement waited for them (#1955).
  const read = readBefore
    ? readBefore.filter((l) => input.competitionSlugs.includes(l.competitionSlug ?? ""))
    : await linesOf(
        ports.ranking,
        input.competitionSlugs,
        members.map((m) => m.userId),
      );
  const excluded = new Map(members.map((m) => [m.userId, new Set(m.excludedFrom)]));
  const lines = withLeagueJokers(
    leagueLines(
      read.filter((l) => !excluded.get(l.userId)?.has(l.competitionSlug ?? "")),
      {
        members,
        families: input.families,
        competitionAddedAt: input.competitionAddedAt,
      },
    ),
    plays,
    members,
  );
  const zero = members.map((m) => ({
    userId: m.userId,
    pseudo: m.pseudo,
    outfit: m.outfit,
    club: m.club ?? null,
    points: 0,
    reasons: [],
    eventId: "",
    eventStartsAt: "",
  }));
  return { lines: [...zero, ...lines], members, plays };
}

/** « Ce soir »: the evening shown and its ranking. */
export type Tonight = {
  /** The competition day shown, YYYY-MM-DD: today, or the last evening with points (#1132). */
  day: string;
  rows: RankingRow[];
};

/** What « Ce soir » asks: the competitions, today and whether finals are scheduled today. */
export type EveningQuery = { competitionSlugs: string[]; today: string; finalsToday?: boolean };

/**
 * Port: « Ce soir » for all players, one line per player added up by the database (#1953): the
 * score lines of a season pass 1 000, where a read of every line is cut (PostgREST max_rows).
 * Real adapter = Supabase (evening_ranking), fake = in memory (`tonightOf` on the lines).
 */
export interface EveningRankingRepository {
  evening(query: EveningQuery): Promise<Tonight>;
}

/**
 * « Ce soir » made of score lines (#551, #1132): the day is today when finals are scheduled today
 * or have points, else the last evening with points; the players ranked on the points of that
 * day, each with the places won or lost over the evening in the ranking of all the lines.
 */
export function tonightOf(
  lines: RankingLine[],
  input: { today: string; finalsToday?: boolean },
): Tonight {
  const day = input.finalsToday ? input.today : (lastEvening(lines, input.today) ?? input.today);
  const moves = movesOverEvening(lines, pseudos(lines).pseudoOf, day);
  return { day, rows: rankWith(linesOfDay(lines, day), moves) };
}

/**
 * « Ce soir » (#551, #1132): the players ranked on the points of the events of one competition day
 * (Paris time, the night up to 6 am included), all players or the members of a league, then only
 * the predictions added to the league and with its jokers. The day is today when finals are
 * scheduled today (`finalsToday`) or have points, else the last evening with points. Each row's
 * move is the places won or lost over that evening in the ranking it belongs to: the league's, or
 * the general one for all players, added up by the database (#1953).
 */
export function getTonightRanking(ports: {
  ranking: RankingRepository;
  evenings: EveningRankingRepository;
  leagues?: Pick<LeagueRepository, "members">;
  jokers?: Pick<LeagueJokerRepository, "plays">;
}) {
  return {
    async execute(
      input: EveningQuery & {
        /** A league of the player; absent: all players. */
        league?: LeagueScope;
      },
    ): Promise<Tonight> {
      const { league, ...query } = input;
      if (!league) return ports.evenings.evening(query);
      const { lines } = await leagueScoreLines(
        { ...ports, leagues: ports.leagues ?? noLeagues },
        { ...league, competitionSlugs: input.competitionSlugs },
      );
      return tonightOf(lines, input);
    },
  };
}

/** Without a league repository, no league can be read. */
const noLeagues: Pick<LeagueRepository, "members"> = { members: async () => null };

/** A player of a club, with their points (#1132). */
export type ClubPlayer = { userId: string; pseudo: string; points: number };

/**
 * The members of a league, ranked on the league's competitions (their points add up) and, for a
 * league limited to families, on the events of those families only (#613); a member without
 * points is listed with 0. Only a member sees it. Every member gets the same ranking from the same
 * score lines. A joker played in the league counts its points there (#1090); the scores of an event
 * exist once it is locked, when every member sees the jokers played on it.
 */
export function getLeagueRanking(ports: LeaguePorts) {
  return {
    async execute(
      input: LeagueScope & { competitionSlugs: string[] } & MovesInput,
    ): Promise<RankingRow[]> {
      const { rows } = await getLeagueStanding(ports).execute({ ...input, userId: "" });
      return rows;
    },
  };
}

/**
 * The league ranking and the points each final made `userId` in the league, jokers counted
 * (#1447): the « Terminées » list of the « Pronos » tab, read with the ranking in one go.
 */
export function getLeagueStanding(ports: LeaguePorts) {
  return {
    async execute(
      input: LeagueScope & { competitionSlugs: string[]; userId: string } & MovesInput,
    ): Promise<{ rows: RankingRow[]; mine: Record<string, number> }> {
      const { lines, members } = await leagueScoreLines(ports, input);
      const departures = new Map(members.map((m) => [m.userId, departureOf(m)]));
      const rows = rank(lines, input).map((r) => {
        const departure = departures.get(r.userId);
        return departure ? { ...r, departure } : r;
      });
      const mine: Record<string, number> = {};
      for (const l of lines) {
        if (l.userId !== input.userId || l.eventId === "") continue;
        mine[l.eventId] = (mine[l.eventId] ?? 0) + l.points;
      }
      return { rows, mine };
    },
  };
}

/** Leagues as listed for the player: `League` fits. */
export type MyLeague = {
  id: string;
  competitionSlugs: string[];
  families?: LeagueFamilyRule[];
  competitionAddedAt?: Record<string, string>;
};

/**
 * Something about each of the player's leagues, from its score lines: the lines of every
 * competition are read once for all the leagues (#1385). A league that cannot be read is left out,
 * as is one where `of` gives null.
 */
export async function eachOfMyLeagues<T>(
  ports: LeaguePorts,
  leagues: MyLeague[],
  of: (
    lines: RankingLine[],
    league: MyLeague & { members: LeagueMember[]; plays: LeaguePlay[] },
  ) => T | null,
): Promise<Record<string, T>> {
  const slugs = [...new Set(leagues.flatMap((l) => l.competitionSlugs))];
  const read = await linesOf(ports.ranking, slugs);
  const found: Record<string, T> = {};
  await Promise.all(
    leagues.map(async (league) => {
      try {
        const { lines, members, plays } = await leagueScoreLines(
          ports,
          { ...league, leagueId: league.id },
          read,
        );
        const value = of(lines, { ...league, members, plays });
        if (value !== null) found[league.id] = value;
      } catch (error) {
        if (!(error instanceof UseCaseError)) throw error;
      }
    }),
  );
  return found;
}

/** My place in each of my leagues (#1385), for the league selector. */
export function getMyLeaguePlaces(ports: LeaguePorts) {
  return {
    async execute(input: { userId: string; leagues: MyLeague[] }): Promise<Record<string, number>> {
      return eachOfMyLeagues(
        ports,
        input.leagues,
        (lines) => rank(lines).find((r) => r.userId === input.userId)?.rank ?? null,
      );
    },
  };
}

/**
 * What moved for me in each of my leagues over its last evening with points (#1450), for « Toi et
 * tes potes » and « Pour toi »: my place now and before, who passed me, my two neighbours ahead.
 * Ranked as the league ranking shown (blocked players out, same ties); one read for all leagues.
 */
export function getMyLeagueEvenings(ports: LeaguePorts) {
  return {
    async execute(input: {
      userId: string;
      /** The competition day, YYYY-MM-DD (Paris time, the night up to 6 am included). */
      today: string;
      leagues: MyLeague[];
    }): Promise<Record<string, EveningRecap>> {
      return eachOfMyLeagues(ports, input.leagues, (lines) =>
        eveningRecap(lines, pseudos(lines).pseudoOf, input.userId, input.today),
      );
    },
  };
}

/** My place on one final in each of my leagues counting it and among all the players (#1453). */
export type MyEventStandings = {
  /** By league id: only the leagues where my podium of the final counts. */
  leagues: Record<string, EventStanding>;
  all: EventStanding | null;
  /** Every player's points on the final, for its spread. */
  scores: { userId: string; points: number; perfect: boolean }[];
  /** The joker I played on the final, by league id. */
  jokers: Record<string, PredictionJoker>;
};

/**
 * The page of a final once its result is in (#1453): my place on it in each of my leagues counting
 * its competition, their jokers counted, and among all the players. Like the evenings (#1450), the
 * lines of the competitions are read once for all the leagues; a league that cannot be read is
 * left out.
 */
export function getMyEventStandings(ports: LeaguePorts) {
  return {
    async execute(input: {
      userId: string;
      eventId: string;
      competitionSlug: string;
      leagues: MyLeague[];
    }): Promise<MyEventStandings> {
      const counting = input.leagues.filter((l) =>
        l.competitionSlugs.includes(input.competitionSlug),
      );
      const slugs = [
        ...new Set([input.competitionSlug, ...counting.flatMap((l) => l.competitionSlugs)]),
      ];
      const read = await linesOf(ports.ranking, slugs);
      const onEvent = <T extends RankingLine>(lines: T[]) =>
        lines.filter((l) => l.eventId === input.eventId);
      const general = onEvent(read);
      const found: MyEventStandings = {
        leagues: {},
        all: eventStanding(general, input.userId),
        scores: general.map((l) => ({
          userId: l.userId,
          points: l.points,
          perfect: l.reasons.some((r) => r.kind === "perfect_podium"),
        })),
        jokers: {},
      };
      await Promise.all(
        counting.map(async (league) => {
          try {
            const { lines, plays } = await leagueScoreLines(
              ports,
              { ...league, leagueId: league.id },
              read,
            );
            const standing = eventStanding(onEvent(lines), input.userId);
            if (!standing) return;
            found.leagues[league.id] = standing;
            const mine = plays.find(
              (p) => p.userId === input.userId && p.eventId === input.eventId,
            );
            if (mine) found.jokers[league.id] = mine.joker;
          } catch (error) {
            if (!(error instanceof UseCaseError)) throw error;
          }
        }),
      );
      return found;
    },
  };
}

/**
 * The score lines a league counts: its members' only, and only the predictions made as a member
 * (decision of 9 Nov 2026, #376): an event locked before the player joined, after they left or
 * while they were away stays out (#1202). Only the
 * predictions the player added to the league count (#1068). Only the
 * events locked after a competition entered the league count in it (#614), and, for a league
 * limited to families, the events of those families only (#613). Lines need their competition.
 */
export function leagueLines<T extends RankingLine>(
  lines: T[],
  league: {
    members: ({ userId: string; countedEvents?: string[] } & MembershipPeriods)[];
    families?: LeagueFamilyRule[];
    competitionAddedAt?: Record<string, string>;
  },
): T[] {
  const periods = new Map(league.members.map((m) => [m.userId, m]));
  const counted = new Map(
    league.members.map((m) => [m.userId, m.countedEvents && new Set(m.countedEvents)]),
  );
  return lines
    .filter((l) =>
      countsSinceEntry(l.eventLockAt, league.competitionAddedAt?.[l.competitionSlug ?? ""]),
    )
    .filter((l) => {
      const member = periods.get(l.userId);
      return member !== undefined && countsForMember(member, l.eventLockAt);
    })
    .filter((l) => addedToLeague(counted.get(l.userId), l.eventId))
    .filter((l) =>
      countsForFamilies(league.families ?? [], {
        family: l.eventFamily,
        startsAt: l.eventStartsAt,
      }),
    );
}

/**
 * The lines of a league with the points of its jokers (#1090): the joker played on each line, then
 * the sabotages and the mirrors (#1247), which need the members of the league at each lock.
 */
export function withLeagueJokers<T extends RankingLine>(
  lines: T[],
  plays: LeaguePlay[],
  members?: readonly JokerMember[],
): T[] {
  return leaguePoints(lines, plays, members);
}

/**
 * True when the member added the prediction of the event to the league (#1068). `countedEvents`
 * absent: a member read without them (a test double written before #1068) counts every event.
 */
export function addedToLeague(countedEvents: Set<string> | undefined, eventId: string) {
  return !countedEvents || countedEvents.has(eventId);
}

/** Where a player stands in a ranking (#552): null while they have no points or are not in it. */
export function standingIn(
  rows: RankingRow[],
  userId: string,
): { rank: number; change: number | null; points: number } | null {
  const row = rows.find((r) => r.userId === userId);
  return row && row.points > 0 ? { rank: row.rank, change: row.change, points: row.points } : null;
}
