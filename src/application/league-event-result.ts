import { consensus } from "@/domain/consensus";
import { rankByPoints } from "@/domain/event-result";
import { firstPlaceFavourite } from "@/domain/final-result";
import { pointsWithJoker, type PredictionJoker } from "@/domain/league-jokers";

import { UseCaseError } from "./errors";
import type { LeagueJokerPlay, LeagueJokerRepository } from "./league-jokers";
import type { LeagueMember, LeagueRepository } from "./leagues";
import {
  leagueLines,
  linesOf,
  withLeagueJokers,
  type LeagueScope,
  type RankingRepository,
} from "./rankings";
import { listEventPredictions, type RevealedPrediction, type RevealRepository } from "./reveal";

/**
 * A member's prediction in a league's result (#1155): its points there, the joker played on it
 * counted (#1090), and its rank; `points` and `rank` null while the points are not computed.
 */
export type LeagueResultLine = RevealedPrediction & {
  joker: PredictionJoker | null;
  points: number | null;
  rank: number | null;
};

/** The predictions of a league on an event, ranked by points, and the members without one. */
export type LeagueEventResult = { lines: LeagueResultLine[]; without: LeagueMember[] };

const byPseudo = (a: { pseudo: string }, b: { pseudo: string }) =>
  a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" });

/**
 * The predictions of one league ranked by their points in it: `points`, the points of the
 * league's ranking (#1262), else the joker played on the line; a tie shares the rank and is
 * ordered by pseudo. The ones not scored yet come last, by pseudo.
 */
export function rankLeaguePredictions(
  predictions: RevealedPrediction[],
  jokers: Map<string, PredictionJoker>,
  points: Map<string, number> = new Map(),
): LeagueResultLine[] {
  const withJoker = predictions.map((p) => ({ ...p, joker: jokers.get(p.userId) ?? null }));
  const scored = withJoker.flatMap((p) =>
    p.score ? [{ ...p, points: points.get(p.userId) ?? pointsWithJoker(p.score, p.joker) }] : [],
  );
  const unscored = withJoker
    .filter((p) => !p.score)
    .sort(byPseudo)
    .map((p) => ({ ...p, points: null, rank: null }));
  return [...rankByPoints(scored, byPseudo), ...unscored];
}

/** What a league counts, its competitions with it. */
export type LeagueCounting = Omit<LeagueScope, "leagueId"> & { competitionSlugs: string[] };

/**
 * The points of each member on one event as the league's ranking counts them (#1262): the joker
 * of each line, « Chrono », the sabotages and « Miroir », which needs the events locked before.
 */
export async function eventPointsInLeague(input: {
  ranking: RankingRepository;
  league: LeagueCounting;
  members: LeagueMember[];
  plays: LeagueJokerPlay[];
  eventId: string;
}): Promise<Map<string, number>> {
  const { league, members } = input;
  const lines = withLeagueJokers(
    leagueLines(await linesOf(input.ranking, league.competitionSlugs), {
      members,
      families: league.families,
      competitionAddedAt: league.competitionAddedAt,
    }),
    input.plays,
    members,
  );
  return new Map(lines.filter((l) => l.eventId === input.eventId).map((l) => [l.userId, l.points]));
}

/**
 * The result of an event inside a league (#1155): every member's prediction that counts in it,
 * ranked by points, then the members without one. Only after the lock, as the reveal.
 */
export function getLeagueEventResult(ports: {
  reveal: RevealRepository;
  leagues: LeagueRepository;
  jokers: Pick<LeagueJokerRepository, "plays">;
  ranking: RankingRepository;
}) {
  return {
    async execute(input: {
      leagueId: string;
      eventId: string;
      league: LeagueCounting;
    }): Promise<LeagueEventResult> {
      const [reveal, members, plays] = await Promise.all([
        listEventPredictions(ports).execute({ eventId: input.eventId, leagueId: input.leagueId }),
        ports.leagues.members(input.leagueId),
        ports.jokers.plays(input.leagueId),
      ]);
      if (!members) throw new UseCaseError("LEAGUE_NOT_FOUND");
      const jokers = new Map(
        plays.filter((p) => p.eventId === input.eventId).map((p) => [p.userId, p.joker] as const),
      );
      const points = reveal.predictions.some((p) => p.score)
        ? await eventPointsInLeague({ ...ports, ...input, members, plays })
        : new Map<string, number>();
      const lines = rankLeaguePredictions(reveal.predictions, jokers, points);
      const predicted = new Set(lines.map((l) => l.userId));
      return {
        lines,
        // A member gone without a prediction is no longer awaited (#1202).
        without: members.filter((m) => !predicted.has(m.userId) && !m.leftAt).sort(byPseudo),
      };
    },
  };
}

/** The sheet of a league on a final once its result is in (#1453). */
export type LeagueSheet = {
  lines: LeagueResultLine[];
  /** The athlete the league put first the most, alone at the top; null when shared. */
  favourite: { athleteId: string; count: number; total: number; right: boolean } | null;
  perfect: { count: number; total: number };
};

/** A league's result on a final told as its sheet: its favourite, its perfect podiums, its lines. */
export function leagueSheet(
  result: LeagueEventResult,
  official: { athleteId: string; rank: number }[],
): LeagueSheet {
  const c = consensus(
    result.lines.map((l) => ({ podium: l.podium, mine: false })),
    official,
  );
  return {
    lines: result.lines,
    favourite: firstPlaceFavourite(c, official),
    perfect: { count: c.perfect?.count ?? 0, total: c.total },
  };
}
