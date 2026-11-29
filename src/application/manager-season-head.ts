import {
  duelOutcome,
  managerStandings,
  seasonDuels,
  type DuelOutcome,
} from "@/domain/manager-championship";
import { MANAGER_FAMILIES, managerFamilyOf, type ManagerFamily } from "@/domain/manager-rules";
import {
  isRout,
  miniStandings,
  rankMove,
  seasonStage,
  standingGap,
  type SeasonStage,
  type TieBreak,
} from "@/domain/manager-stage";

import { UseCaseError } from "./errors";
import type { ManagerBidRepository } from "./manager-bids";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import { loadSeason, type ManagerSeasonRepository } from "./manager-championship";
import type { ManagerDuelRepository } from "./manager-duel";
import type { ManagerLeagueRepository, ManagerParticipant } from "./manager-leagues";
import type { ManagerLineupRepository } from "./manager-lineup";

/** The lineup of the next matchday: validated, to do, or the last one carried over at the lock. */
export type HeadLineup =
  | { state: "validated" }
  | { state: "todo" }
  /** Not validated: at the lock, the one of this matchday is carried over (#1034). */
  | { state: "carried"; fromRound: number };

/** The next matchday to line up for, not locked yet. */
export type HeadMatchday = {
  round: number;
  bonus: boolean;
  competitionName: string;
  slug: string;
  /** ISO date (YYYY-MM-DD). */
  startsOn: string;
  lockAt: string;
  /** Null on a bonus matchday. */
  opponent: ManagerParticipant | null;
  home: boolean | null;
  lineup: HeadLineup;
};

/** The player's last computed head-to-head. */
export type HeadResult = {
  round: number;
  /** The home player, who identifies the head-to-head of the matchday. */
  homeId: string;
  opponent: ManagerParticipant;
  myScore: number;
  theirScore: number;
  outcome: DuelOutcome;
};

/** An athlete of the player's lineup and what they brought on the matchday. */
export type HeadAthlete = { name: string; points: number };

/** « Après la journée » (#1169): the verdict, the points won, the new place, the top and the flop. */
export type HeadAfter = HeadResult & {
  rout: boolean;
  /** Championship points won. */
  points: number;
  rank: number;
  /** Places won since the matchday before; negative when lost. */
  move: number;
  top: HeadAthlete | null;
  /** Null with a single athlete counting. */
  flop: HeadAthlete | null;
};

export type HeadStandings = {
  rows: { participant: ManagerParticipant; rank: number; points: number; mine: boolean }[];
  gap:
    | { kind: "lead" | "behind"; other: ManagerParticipant; points: number }
    | { kind: "tie"; other: ManagerParticipant; by: TieBreak }
    | null;
};

export type HeadCalendarDay = {
  round: number;
  /** Null: no competition, not played. */
  competitionName: string | null;
  startsOn: string | null;
  bonus: boolean;
  opponent: ManagerParticipant | null;
  home: boolean | null;
  /** The next matchday to line up for is « next ». */
  state: "played" | "next" | "upcoming" | "not_played";
};

/** « Mon équipe en bref », before matchday 1: the athletes and those entered, family by family. */
export type HeadTeam = {
  size: number;
  competitionName: string;
  families: { family: ManagerFamily; athletes: number; entered: number }[];
};

/** « Bilan du mercato », before matchday 1. */
export type HeadMercato = {
  biggest: { name: string; paid: number } | null;
  spent: number;
  budget: number;
};

/** The head of the « Saison » tab of a Manager league (#1169), by stage of the season. */
export type SeasonHead = {
  stage: SeasonStage;
  next: HeadMatchday | null;
  previous: HeadResult | null;
  /** On « after_matchday » only. */
  after: HeadAfter | null;
  /** Once a head-to-head is computed. */
  standings: HeadStandings | null;
  calendar: HeadCalendarDay[];
  /** On « before_first » only. */
  team: HeadTeam | null;
  mercato: HeadMercato | null;
};

type Ports = {
  managerLeagues: Pick<ManagerLeagueRepository, "find">;
  season: ManagerSeasonRepository;
  lineups: Pick<ManagerLineupRepository, "mine">;
  bids: Pick<ManagerBidRepository, "mine">;
  catalogue: ManagerCatalogueRepository;
  duels: Pick<ManagerDuelRepository, "scores">;
  userId: string;
};

const EMPTY: Omit<SeasonHead, "stage"> = {
  next: null,
  previous: null,
  after: null,
  standings: null,
  calendar: [],
  team: null,
  mercato: null,
};

/** The head of the season of one of the player's leagues; LEAGUE_NOT_FOUND outside it. */
export function getSeasonHead(ports: Ports) {
  return {
    async execute(input: { leagueId: string; now: string }): Promise<SeasonHead> {
      const { league, season, matchdays, participant, scored } = await loadSeason(
        ports,
        input.leagueId,
      );
      if (matchdays.length === 0) return { ...EMPTY, stage: "mercato" };
      const mine = await ports.lineups.mine(league.id);
      if (mine === "not_member") throw new UseCaseError("LEAGUE_NOT_FOUND");
      const competitions = new Map(mine.map((c) => [c.competitionId, c]));
      const competitionOf = (m: { competitionId: string | null }) =>
        m.competitionId === null ? undefined : competitions.get(m.competitionId);

      const stage = seasonStage({
        mercato: "closed",
        matchdays: matchdays.map((m) => ({
          round: m.round,
          bonus: m.bonus,
          lockAt: competitionOf(m)?.lockAt ?? null,
          scored: m.competitionId !== null && scored.has(m.competitionId),
        })),
        now: input.now,
      });

      const me = ports.userId;
      const fixtureOf = (round: number) =>
        season.fixtures.find((f) => f.round === round && (f.home === me || f.away === me));
      const opponentOf = (round: number) => {
        const f = fixtureOf(round);
        return f
          ? { opponent: participant(f.home === me ? f.away : f.home), home: f.home === me }
          : { opponent: null, home: null };
      };

      // The next matchday to line up for: the first one with a competition not locked yet.
      const nextDay = matchdays.find((m) => {
        const c = competitionOf(m);
        return c && !scored.has(c.competitionId) && Date.parse(input.now) < Date.parse(c.lockAt);
      });
      const nextCompetition = nextDay && competitionOf(nextDay);
      const roundOf = (competitionId: string) =>
        matchdays.find((m) => m.competitionId === competitionId)?.round;
      let next: HeadMatchday | null = null;
      if (nextDay && nextCompetition) {
        // The lineup carried over at the lock: the last one the player validated themselves.
        const source = [...mine]
          .filter(
            (c) =>
              c.lineup !== null &&
              !c.carriedFrom &&
              c.lockAt.localeCompare(nextCompetition.lockAt) < 0,
          )
          .sort((a, b) => a.lockAt.localeCompare(b.lockAt))
          .at(-1);
        const fromRound = source && roundOf(source.competitionId);
        next = {
          round: nextDay.round,
          bonus: nextDay.bonus,
          competitionName: nextCompetition.name,
          slug: nextCompetition.slug,
          startsOn: nextCompetition.startsOn,
          lockAt: nextCompetition.lockAt,
          ...(nextDay.bonus ? { opponent: null, home: null } : opponentOf(nextDay.round)),
          lineup:
            nextCompetition.lineup !== null
              ? { state: "validated" }
              : fromRound !== undefined
                ? { state: "carried", fromRound }
                : { state: "todo" },
        };
      }

      const duels = seasonDuels(matchdays, season.fixtures, season.scores);
      const myDuels = duels.filter((d) => d.home === me || d.away === me);
      const last = myDuels.at(-1);
      const previous: HeadResult | null = last
        ? (() => {
            const home = last.home === me;
            const myScore = home ? last.homeScore : last.awayScore;
            const theirScore = home ? last.awayScore : last.homeScore;
            return {
              round: last.round,
              homeId: last.home,
              opponent: participant(home ? last.away : last.home),
              myScore,
              theirScore,
              outcome: duelOutcome(myScore, theirScore).outcome,
            };
          })()
        : null;

      const players = league.participants.map((p) => p.userId);
      const rows = managerStandings(players, duels);
      const myRow = rows.find((r) => r.userId === me);
      const standings: HeadStandings | null =
        duels.length > 0 && myRow
          ? {
              rows: miniStandings(rows, me).map((r) => ({
                participant: participant(r.userId),
                rank: r.rank,
                points: r.points,
                mine: r.userId === me,
              })),
              gap: (() => {
                const gap = standingGap(rows, me);
                return gap && { ...gap, other: participant(gap.other) };
              })(),
            }
          : null;

      let after: HeadAfter | null = null;
      if (stage === "after_matchday" && previous && myRow) {
        const before = managerStandings(
          players,
          duels.filter((d) => d.round < previous.round),
        ).find((r) => r.userId === me);
        const competitionId = matchdays.find((m) => m.round === previous.round)?.competitionId;
        const [scores, catalogue] = competitionId
          ? await Promise.all([
              ports.duels.scores(league.id, competitionId),
              ports.catalogue.list(league.id),
            ])
          : [[], []];
        const names = new Map(
          (catalogue === "not_member" ? [] : catalogue).map((a) => [a.athleteId, a.name]),
        );
        const athletes = [...(scores.find((s) => s.userId === me)?.athletes ?? [])]
          .map((a) => ({ name: names.get(a.athleteId) ?? "?", points: a.total }))
          .sort((a, b) => b.points - a.points);
        after = {
          ...previous,
          rout: isRout(previous.myScore, previous.theirScore),
          points: duelOutcome(previous.myScore, previous.theirScore).points,
          rank: myRow.rank,
          move: before ? rankMove(before.rank, myRow.rank) : 0,
          top: athletes[0] ?? null,
          flop: athletes.length > 1 ? athletes.at(-1)! : null,
        };
      }

      const calendar: HeadCalendarDay[] = matchdays.map((m) => {
        const c = competitionOf(m);
        return {
          round: m.round,
          competitionName: m.competitionName,
          startsOn: c?.startsOn ?? null,
          bonus: m.bonus,
          ...(m.bonus ? { opponent: null, home: null } : opponentOf(m.round)),
          state:
            m.competitionId === null
              ? "not_played"
              : scored.has(m.competitionId)
                ? "played"
                : m.round === nextDay?.round
                  ? "next"
                  : "upcoming",
        };
      });

      let team: HeadTeam | null = null;
      let mercato: HeadMercato | null = null;
      if (stage === "before_first" && nextCompetition) {
        const [bids, catalogue] = await Promise.all([
          ports.bids.mine(league.id),
          ports.catalogue.list(league.id),
        ]);
        if (bids === "not_member" || catalogue === "not_member") {
          throw new UseCaseError("LEAGUE_NOT_FOUND");
        }
        const byId = new Map(catalogue.map((a) => [a.athleteId, a]));
        const entered = new Set(nextCompetition.entered);
        const familyOf = (athleteId: string) => {
          const a = byId.get(athleteId);
          return a ? managerFamilyOf(a.family) : null;
        };
        team = {
          size: bids.team.length,
          competitionName: nextCompetition.name,
          families: MANAGER_FAMILIES.map((family) => {
            const ids = bids.team.filter((a) => familyOf(a.athleteId) === family);
            return {
              family,
              athletes: ids.length,
              entered: ids.filter((a) => entered.has(a.athleteId)).length,
            };
          }),
        };
        const biggest = [...bids.team].sort((a, b) => b.amount - a.amount)[0];
        mercato = {
          biggest: biggest
            ? { name: byId.get(biggest.athleteId)?.name ?? "?", paid: biggest.amount }
            : null,
          spent: bids.team.reduce((sum, a) => sum + a.amount, 0),
          budget: bids.budget,
        };
      }

      return { stage, next, previous, after, standings, calendar, team, mercato };
    },
  };
}
