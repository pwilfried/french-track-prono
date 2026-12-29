import {
  duelResult,
  firstLegAgainst,
  managerStandings,
  matchdayState,
  nextDuel,
  seasonDuels,
  seasonPlayers,
  type DuelResult,
  type FirstLegResult,
  type MatchdayState,
  type SeasonFixture,
  type SeasonMatchday,
  type SeasonScore,
  type StandingRow,
} from "@/domain/manager-championship";
import { seasonOver, type ManagerHonours } from "@/domain/manager-honours";

import { UseCaseError } from "./errors";
import {
  participantLookup,
  type ManagerLeagueRepository,
  type SeasonPlayer,
} from "./manager-leagues";

/** The season of a league as its participants read it: schedule (#432) and Manager scores (#431). */
export type ManagerSeasonData = {
  /** Every matchday, with the name of its competition (null: none, not played). */
  matchdays: (SeasonMatchday & { competitionName: string | null })[];
  fixtures: SeasonFixture[];
  /**
   * The Manager score of every participant on every competition of the league whose events all
   * have their result (#665); provisional scores are left out.
   */
  scores: SeasonScore[];
  /** The honours, once the season is over: every screen reads its standings there (#3012). */
  honours?: ManagerHonours;
};

/**
 * Port: the season of a Manager league. Real adapter = Supabase (the participants read the
 * schedule and the scores of their leagues); fake = in memory. A league the player is not in, or
 * whose season has not started, has no matchday.
 */
export interface ManagerSeasonRepository {
  season(leagueId: string): Promise<ManagerSeasonData>;
}

type Ports = {
  managerLeagues: Pick<ManagerLeagueRepository, "find">;
  season: ManagerSeasonRepository;
  userId: string;
};

export type MatchdayDuel = {
  home: SeasonPlayer;
  away: SeasonPlayer;
  /** Null until the competition is scored. */
  homeScore: number | null;
  awayScore: number | null;
  result: DuelResult | null;
  /** The signed-in player plays it. */
  mine: boolean;
};

/** « La journée » (#433): one matchday, its head-to-heads and their results. */
export type ManagerMatchdayView = {
  leagueName: string;
  /** How the player's head-to-head ended, once scored; null on a bonus or unplayed matchday. */
  matchdays: { round: number; state: MatchdayState; mine: "win" | "draw" | "loss" | null }[];
  round: number;
  competitionName: string | null;
  state: MatchdayState;
  /** First or return leg; null on a bonus matchday or in a single round (#2100). */
  leg: "first" | "return" | null;
  /** The player's head-to-head first; none on a bonus matchday. */
  duels: MatchdayDuel[];
};

/** « Classement » (#433): the standings and the player's next head-to-head. */
export type ManagerStandingsView = {
  leagueName: string;
  started: boolean;
  /** Every matchday of the schedule is scored, bonus ones included (#434). */
  ended: boolean;
  rows: (StandingRow & { participant: SeasonPlayer; mine: boolean })[];
  next: {
    round: number;
    competitionName: string | null;
    opponent: SeasonPlayer;
    home: boolean;
    /** Every head-to-head of that matchday, the player's first. */
    duels: { home: SeasonPlayer; away: SeasonPlayer; mine: boolean }[];
  } | null;
};

/**
 * The league of the player and its season, matchdays in order, the current one and who is who;
 * LEAGUE_NOT_FOUND outside it. The head-to-heads played and the standings come from the honours once
 * the season is over: a player gone or a competition deleted since does not move them.
 */
export async function loadSeason(ports: Omit<Ports, "userId">, leagueId: string) {
  const league = await ports.managerLeagues.find(leagueId);
  if (!league) throw new UseCaseError("LEAGUE_NOT_FOUND");
  const season = await ports.season.season(leagueId);
  const participant = participantLookup(league.participants);
  const scored = new Set(season.scores.map((s) => s.competitionId));
  const matchdays = [...season.matchdays].sort((a, b) => a.round - b.round);
  // The current matchday: the first not played yet, else the last one.
  const current =
    matchdays.find((m) => matchdayState(m, scored) === "upcoming") ?? matchdays.at(-1);
  /** Who the standings rank: the participants and the places of those who left. */
  const players = seasonPlayers(
    league.participants.map((p) => p.userId),
    season.fixtures,
  );
  const honours = season.honours ?? null;
  const duels = honours?.duels ?? seasonDuels(matchdays, season.fixtures, season.scores);
  return {
    league,
    season,
    matchdays,
    current,
    participant,
    players,
    scored,
    honours,
    over: honours !== null || seasonOver(matchdays, scored),
    duels,
    rows: honours?.standings ?? managerStandings(players, duels),
  };
}

/**
 * First or return leg of a head-to-head matchday; null on a bonus one, and in a single round,
 * where there is no return (#2100). A league opened before has no legs frozen: a home-and-away.
 */
export function legOf(
  matchday: SeasonMatchday,
  matchdays: readonly SeasonMatchday[],
  legs: 1 | 2 | null,
): "first" | "return" | null {
  if (matchday.bonus || legs === 1) return null;
  const duelDays = matchdays.filter((m) => !m.bonus).length;
  return matchday.round <= duelDays / 2 ? "first" : "return";
}

/**
 * A matchday of the league; without a round, the current one: the first not played yet, else the
 * last one.
 */
export function getManagerMatchday(ports: Ports) {
  return {
    async execute(input: { leagueId: string; round?: number }): Promise<ManagerMatchdayView> {
      const {
        league,
        season,
        matchdays,
        current,
        participant,
        scored,
        duels: allDuels,
      } = await loadSeason(ports, input.leagueId);
      if (!current) throw new UseCaseError("MANAGER_SEASON_NOT_STARTED");
      const matchday =
        input.round === undefined ? current : matchdays.find((m) => m.round === input.round);
      if (!matchday) throw new UseCaseError("MATCHDAY_NOT_FOUND");
      const state = matchdayState(matchday, scored);
      const played = new Map(
        allDuels.filter((d) => d.round === matchday.round).map((d) => [d.home, d]),
      );
      const myResult = (round: number): "win" | "draw" | "loss" | null => {
        const d = allDuels.find(
          (x) => x.round === round && (x.home === ports.userId || x.away === ports.userId),
        );
        if (!d) return null;
        const result = duelResult(d.homeScore, d.awayScore);
        return result === "draw"
          ? "draw"
          : (result === "home") === (d.home === ports.userId)
            ? "win"
            : "loss";
      };
      const duels = matchday.bonus
        ? []
        : season.fixtures
            .filter((f) => f.round === matchday.round)
            .map((f): MatchdayDuel => {
              const d = played.get(f.home);
              return {
                home: participant(f.home),
                away: participant(f.away),
                homeScore: d?.homeScore ?? null,
                awayScore: d?.awayScore ?? null,
                result: d ? duelResult(d.homeScore, d.awayScore) : null,
                mine: f.home === ports.userId || f.away === ports.userId,
              };
            })
            .sort((a, b) => Number(b.mine) - Number(a.mine));
      return {
        leagueName: league.name,
        matchdays: matchdays.map((m) => ({
          round: m.round,
          state: matchdayState(m, scored),
          mine: myResult(m.round),
        })),
        round: matchday.round,
        competitionName: matchday.competitionName,
        state,
        leg: legOf(matchday, matchdays, league.mercato.legs),
        duels,
      };
    },
  };
}

/** The standings of the league, then the player's next head-to-head (bonus matchdays skipped). */
export function getManagerStandings(ports: Ports) {
  return {
    async execute(input: { leagueId: string }): Promise<ManagerStandingsView> {
      const { league, season, matchdays, participant, scored, over, ...loaded } = await loadSeason(
        ports,
        input.leagueId,
      );
      const rows = loaded.rows.map((row) => ({
        ...row,
        participant: participant(row.userId),
        mine: row.userId === ports.userId,
      }));
      const next = over ? null : nextDuel(ports.userId, matchdays, season.fixtures, scored);
      return {
        leagueName: league.name,
        started: matchdays.length > 0,
        ended: over,
        rows,
        next: next && {
          round: next.round,
          competitionName: matchdays.find((m) => m.round === next.round)?.competitionName ?? null,
          opponent: participant(next.opponent),
          home: next.home,
          duels: season.fixtures
            .filter((f) => f.round === next.round)
            .map((f) => ({
              home: participant(f.home),
              away: participant(f.away),
              mine: f.home === ports.userId || f.away === ports.userId,
            }))
            .sort((a, b) => Number(b.mine) - Number(a.mine)),
        },
      };
    },
  };
}

/**
 * The first leg against the opponent of a return-leg lineup (#1459): their result and both scores;
 * null when there is none to show. LEAGUE_NOT_FOUND outside the league: a player only reads the
 * duels of their own leagues.
 */
export function getFirstLegResult(ports: Ports) {
  return {
    async execute(input: {
      leagueId: string;
      competitionId: string;
    }): Promise<(FirstLegResult & { opponentPseudo: string | null }) | null> {
      const { season, matchdays, participant } = await loadSeason(ports, input.leagueId);
      const result = firstLegAgainst(
        ports.userId,
        input.competitionId,
        matchdays,
        season.fixtures,
        season.scores,
      );
      return result && { ...result, opponentPseudo: participant(result.opponent).pseudo };
    },
  };
}
