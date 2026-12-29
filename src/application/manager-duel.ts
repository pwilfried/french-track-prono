import type { DisciplineFamily } from "@/domain/discipline";
import {
  duelOutcome,
  duelResult,
  type DuelOutcome,
  type DuelResult,
} from "@/domain/manager-championship";
import { lineupPlaces, placeLineup, type LineupPlace } from "@/domain/manager-lineup";
import type { ManagerJoker, ManagerJokerEffect } from "@/domain/manager-jokers";
import type { ManagerBonus, ManagerSex } from "@/domain/manager-rules";
import type { AthleteScore, Substitution, SubstitutionReason } from "@/domain/manager-score";
import type { PerformanceStatus } from "@/domain/performance";

import { UseCaseError } from "./errors";
import { legOf, loadSeason, type ManagerSeasonRepository } from "./manager-championship";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import type { ManagerJokerRepository } from "./manager-jokers";
import type { ManagerLeagueRepository, SeasonPlayer } from "./manager-leagues";

/** The lineups of a competition of the league: none before the lock, every one from it on. */
export type DuelLineups = {
  locked: boolean;
  /** The athletes in the order they were validated; a player without a lineup is absent. */
  lineups: { userId: string; athleteIds: string[] }[];
};

/** The stored Manager score of a participant for a competition, as the league reads it. */
export type DuelScore = {
  userId: string;
  total: number;
  athletes: AthleteScore[];
  /** What the jokers of the head-to-head did to it (#1091). */
  jokerEffects?: ManagerJokerEffect[];
};

/**
 * Port: what a head-to-head shows (#605). Real adapter = Supabase (the database keeps every
 * lineup secret until the lock of its competition); fake = in memory.
 */
export interface ManagerDuelRepository {
  lineups(leagueId: string, competitionId: string): Promise<DuelLineups | "not_member">;
  /** Every stored score of the competition in the league; none before the computation. */
  scores(leagueId: string, competitionId: string): Promise<DuelScore[]>;
}

/**
 * A substitute counting for the place (#1036): whom they replaced and why, what the starter did
 * (unknown for the scores stored before #1036) and what the change brought, in points.
 */
export type DuelReplacement = {
  reason: SubstitutionReason;
  starterName: string;
  starterMark: string | null;
  starterStatus: PerformanceStatus | null;
  /** The tactical threshold, in the unit of the discipline. */
  threshold: NonNullable<Substitution["starter"]>["threshold"];
  /** The substitute's points minus the starter's; null when the starter's are unknown. */
  gain: number | null;
};

/**
 * An athlete on their place of the stadium, with their points once the competition is scored: the
 * starter, or the substitute who counted for them (#1036).
 */
export type DuelCard = {
  athleteId: string;
  name: string;
  discipline: string;
  family: DisciplineFamily;
  sex: ManagerSex;
  /** IOC code, for the singlet; absent in older fixtures. */
  countryCode?: string | null;
  /** Null until the competition is scored. */
  points: number | null;
  /** The sporting bonuses within the points. */
  bonus: number;
  /** The mark and status kept, null until scored or without a performance. */
  mark: string | null;
  status: PerformanceStatus | null;
  bonuses: { bonus: ManagerBonus; points: number }[];
  replaced: DuelReplacement | null;
};

export type DuelSide = {
  participant: SeasonPlayer;
  home: boolean;
  /** Null until the competition is scored. */
  score: number | null;
  /** False once locked without a lineup: the player scores 0. */
  linedUp: boolean;
  /** One per place of the stadium: null for an empty one, or everyone before the lock. */
  cards: (DuelCard | null)[];
  /**
   * The joker the player played on the matchday (#1091), seen from the lock: the athlete it aimed
   * at, and what it changed once scored (null before; 0 without effect).
   */
  joker: { kind: ManagerJoker; athleteName: string | null; points: number | null } | null;
};

/** « Une confrontation » (#605): both lineups on one stadium, the opponent at the top. */
export type ManagerDuelView = {
  leagueName: string;
  round: number;
  competitionName: string | null;
  /** Null in a single round: no « Aller » nor « Retour » (#2100). */
  leg: "first" | "return" | null;
  /** The table points are divided by it (the league rules, #1031). */
  divisor: number;
  locked: boolean;
  /** The signed-in player plays it: they sit at the bottom. */
  mine: boolean;
  places: LineupPlace[];
  /** The opponent; for a member outside the head-to-head, the away player. */
  top: DuelSide;
  bottom: DuelSide;
  result: DuelResult | null;
  /** The head-to-head as the player at the bottom sees it, when it is theirs. */
  outcome: { outcome: DuelOutcome; points: number } | null;
};

/** The line that counted for a starter's place: theirs, or the substitute's who came in. */
export function countedFor(athletes: AthleteScore[], starterId: string): AthleteScore | undefined {
  return (
    athletes.find((a) => a.substitution?.starterId === starterId) ??
    athletes.find((a) => a.athleteId === starterId && !a.substitution)
  );
}

/**
 * A head-to-head of the league, read by every participant: the two lineups once the competition
 * is locked (secret before), each athlete's points once it is scored.
 */
export function getManagerDuel(ports: {
  managerLeagues: Pick<ManagerLeagueRepository, "find">;
  season: ManagerSeasonRepository;
  duels: ManagerDuelRepository;
  catalogue: ManagerCatalogueRepository;
  /** The jokers of the league (#1091); without it, no joker is shown. */
  jokers?: Pick<ManagerJokerRepository, "plays">;
  userId: string;
}) {
  return {
    async execute(input: {
      leagueId: string;
      round: number;
      /** The home player identifies the head-to-head of the matchday. */
      home: string;
    }): Promise<ManagerDuelView> {
      const { league, season, matchdays, participant } = await loadSeason(ports, input.leagueId);
      const matchday = matchdays.find((m) => m.round === input.round);
      const fixture = season.fixtures.find((f) => f.round === input.round && f.home === input.home);
      if (!matchday?.competitionId || matchday.bonus || !fixture) {
        throw new UseCaseError("MATCHDAY_NOT_FOUND");
      }
      const [lineups, catalogue] = await Promise.all([
        ports.duels.lineups(input.leagueId, matchday.competitionId),
        ports.catalogue.list(input.leagueId),
      ]);
      if (lineups === "not_member" || catalogue === "not_member") {
        throw new UseCaseError("LEAGUE_NOT_FOUND");
      }
      const [scores, plays] = lineups.locked
        ? await Promise.all([
            ports.duels.scores(input.leagueId, matchday.competitionId),
            ports.jokers?.plays(input.leagueId) ?? [],
          ])
        : [[], []];
      const scored = scores.length > 0;
      const athletes = new Map(catalogue.map((a) => [a.athleteId, a]));
      const places = lineupPlaces(league.rules.lineup);

      const side = (userId: string): DuelSide => {
        const lineup = lineups.lineups.find((l) => l.userId === userId);
        const score = scores.find((s) => s.userId === userId);
        // The lineup of a player who left is gone (#2954): their score still says who started.
        const starterIds =
          lineup?.athleteIds ??
          score?.athletes.map((a) => a.substitution?.starterId ?? a.athleteId) ??
          [];
        const known = starterIds.flatMap((id) => {
          const a = athletes.get(id);
          return a ? [a] : [];
        });
        const { placed } = placeLineup(
          places,
          known.map((a) => ({ athleteId: a.athleteId, family: a.family, entered: true })),
          known.map((a) => a.athleteId),
        );
        const play = plays.find(
          (p) => p.userId === userId && p.competitionId === matchday.competitionId,
        );
        const effect = score?.jokerEffects?.find((e) => e.by === "me");
        return {
          joker: play
            ? {
                kind: play.kind,
                athleteName: (play.athleteId && athletes.get(play.athleteId)?.name) || null,
                points: scored ? (effect?.points ?? 0) : null,
              }
            : null,
          participant: participant(userId),
          home: userId === fixture.home,
          score: scored ? (score?.total ?? 0) : null,
          linedUp: !lineups.locked || lineup !== undefined || starterIds.length > 0,
          cards: placed.map((id) => {
            const starter = id ? athletes.get(id) : undefined;
            if (!starter) return null;
            const counted = score && countedFor(score.athletes, starter.athleteId);
            const a = (counted?.substitution && athletes.get(counted.athleteId)) || starter;
            const done = counted?.substitution?.starter;
            return {
              athleteId: a.athleteId,
              name: a.name,
              discipline: counted?.discipline ?? a.discipline,
              family: a.family,
              sex: a.sex,
              countryCode: a.countryCode,
              points: scored ? (counted?.total ?? 0) : null,
              bonus: counted?.bonusPoints ?? 0,
              mark: counted?.mark ?? null,
              status: counted?.status ?? null,
              bonuses: counted?.bonuses ?? [],
              replaced:
                a === starter || !counted?.substitution
                  ? null
                  : {
                      reason: counted.substitution.reason,
                      starterName: starter.name,
                      starterMark: done?.mark ?? null,
                      starterStatus: done?.status ?? null,
                      threshold: done?.threshold ?? null,
                      gain: done ? counted.total - done.total : null,
                    },
            };
          }),
        };
      };

      const mine = ports.userId === fixture.home || ports.userId === fixture.away;
      const bottomId = mine ? ports.userId : fixture.home;
      const topId = bottomId === fixture.home ? fixture.away : fixture.home;
      const top = side(topId);
      const bottom = side(bottomId);
      const home = bottom.home ? bottom : top;
      const away = bottom.home ? top : bottom;
      return {
        leagueName: league.name,
        round: matchday.round,
        competitionName: matchday.competitionName,
        leg: legOf(matchday, matchdays, league.mercato.legs),
        divisor: league.rules.tablesDivisor,
        locked: lineups.locked,
        mine,
        places,
        top,
        bottom,
        result:
          home.score === null || away.score === null ? null : duelResult(home.score, away.score),
        outcome:
          mine && bottom.score !== null && top.score !== null
            ? duelOutcome(bottom.score, top.score)
            : null,
      };
    },
  };
}
