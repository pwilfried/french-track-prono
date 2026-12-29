import type { EventSummary } from "@/domain/event";
import {
  duelOutcome,
  managerStandings,
  type DuelOutcome,
  type StandingRow,
} from "@/domain/manager-championship";
import { managerFamilies, managerFamilyOf, type ManagerFamily } from "@/domain/manager-rules";
import {
  bestBuy,
  biggestWin,
  isRout,
  miniStandings,
  rankMove,
  seasonStage,
  standingGap,
  type SeasonStage,
  type TieBreak,
} from "@/domain/manager-stage";

import type { PerformanceStatus } from "@/domain/performance";

import { UseCaseError } from "./errors";
import type { EventReader } from "./list-events";
import type { ManagerBidRepository } from "./manager-bids";
import type { ManagerCatalogueRepository } from "./manager-catalogue";
import { titleChangeView, type TitleChangeView } from "./manager-honours";
import { loadSeason, type ManagerSeasonRepository } from "./manager-championship";
import { countedFor, type ManagerDuelRepository } from "./manager-duel";
import type { ManagerLeagueRepository, SeasonPlayer } from "./manager-leagues";
import type { LineupCompetition, ManagerLineupRepository } from "./manager-lineup";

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
  opponent: SeasonPlayer | null;
  home: boolean | null;
  lineup: HeadLineup;
};

/** The player's last computed head-to-head. */
export type HeadResult = {
  round: number;
  /** The home player, who identifies the head-to-head of the matchday. */
  homeId: string;
  opponent: SeasonPlayer;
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
  rows: { participant: SeasonPlayer; rank: number; points: number; mine: boolean }[];
  gap:
    | { kind: "lead" | "behind"; other: SeasonPlayer; points: number }
    | { kind: "tie"; other: SeasonPlayer; by: TieBreak }
    | null;
};

export type HeadCalendarDay = {
  round: number;
  /** Null: no competition, not played. */
  competitionName: string | null;
  startsOn: string | null;
  bonus: boolean;
  opponent: SeasonPlayer | null;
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

/**
 * A starter of the player's lineup on the live matchday (#1170), or the substitute who came in for
 * them: their event, then their mark, place and points once they have a performance.
 */
export type LiveAthlete = {
  name: string;
  discipline: string | null;
  result: {
    mark: string | null;
    status: PerformanceStatus | null;
    /** Null when the result sheet does not have them. */
    place: number | null;
    points: number;
  } | null;
  /** ISO, the start of their event; null when it is not found. */
  startsAt: string | null;
  /** A substitute who came in: the starter they replace. */
  replaces: string | null;
};

/** « En direct » (#1170): the matchday locked, its points not final yet. */
export type HeadLive = {
  round: number;
  bonus: boolean;
  competitionName: string;
  slug: string;
  /** Null on a bonus matchday. */
  opponent: SeasonPlayer | null;
  /** The home player, who identifies the head-to-head; null on a bonus matchday. */
  homeId: string | null;
  myScore: number;
  /** Null on a bonus matchday. */
  theirScore: number | null;
  /** The finals of the competition, and those with their result. */
  events: { done: number; total: number };
  /** When these figures were read. */
  updatedAt: string;
  athletes: LiveAthlete[];
};

/** « Fin de saison » on the league page (#1170): the champion, the standings, the player's season. */
export type HeadEnd = {
  champion: SeasonPlayer | null;
  titleChange: TitleChangeView | null;
  rank: number;
  players: number;
  wins: number;
  draws: number;
  losses: number;
  /** Championship points. */
  points: number;
  rows: (StandingRow & { participant: SeasonPlayer; mine: boolean; champion: boolean })[];
  /** Every matchday, bonus ones included. */
  managerPoints: number;
  biggestWin: {
    round: number;
    opponent: SeasonPlayer;
    myScore: number;
    theirScore: number;
  } | null;
  bestAthlete: { name: string; points: number } | null;
  bestBuy: { name: string; paid: number; points: number } | null;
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
  /** On « before_first » and « bonus ». */
  team: HeadTeam | null;
  /** On « before_first » only. */
  mercato: HeadMercato | null;
  /** On « live » only. */
  live: HeadLive | null;
  /** On « over » only. */
  end: HeadEnd | null;
};

type Ports = {
  managerLeagues: Pick<ManagerLeagueRepository, "find">;
  season: ManagerSeasonRepository;
  lineups: Pick<ManagerLineupRepository, "mine" | "sheet">;
  bids: Pick<ManagerBidRepository, "mine">;
  catalogue: ManagerCatalogueRepository;
  duels: Pick<ManagerDuelRepository, "scores">;
  events: Pick<EventReader, "listByCompetition" | "findBySlug">;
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
  live: null,
  end: null,
};

/** The head of the season of one of the player's leagues; LEAGUE_NOT_FOUND outside it. */
export function getSeasonHead(ports: Ports) {
  return {
    async execute(input: { leagueId: string; now: string }): Promise<SeasonHead> {
      const {
        league,
        season,
        matchdays,
        participant,
        players,
        scored,
        honours,
        over,
        duels,
        rows,
      } = await loadSeason(ports, input.leagueId);
      if (matchdays.length === 0) return { ...EMPTY, stage: "mercato" };
      const mine = await ports.lineups.mine(league.id);
      if (mine === "not_member") throw new UseCaseError("LEAGUE_NOT_FOUND");
      const competitions = new Map(mine.map((c) => [c.competitionId, c]));
      const competitionOf = (m: { competitionId: string | null }) =>
        m.competitionId === null ? undefined : competitions.get(m.competitionId);

      const stage: SeasonStage = over
        ? "over"
        : seasonStage({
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
        if (over) return false;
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
      if ((stage === "before_first" || stage === "bonus") && nextCompetition) {
        const { bids, catalogue } = await teamOf(ports, league.id);
        const byId = new Map(catalogue.map((a) => [a.athleteId, a]));
        const entered = new Set(nextCompetition.entered);
        const families = managerFamilies(league.rules.lineup);
        const familyOf = (athleteId: string) => {
          const a = byId.get(athleteId);
          return a ? managerFamilyOf(a.family, families) : null;
        };
        team = {
          size: bids.team.length,
          competitionName: nextCompetition.name,
          families: families.map((family) => {
            const ids = bids.team.filter((a) => familyOf(a.athleteId) === family);
            return {
              family,
              athletes: ids.length,
              entered: ids.filter((a) => entered.has(a.athleteId)).length,
            };
          }),
        };
        const biggest = [...bids.team].sort((a, b) => b.amount - a.amount)[0];
        if (stage === "before_first") {
          mercato = {
            biggest: biggest
              ? { name: byId.get(biggest.athleteId)?.name ?? "?", paid: biggest.amount }
              : null,
            spent: bids.team.reduce((sum, a) => sum + a.amount, 0),
            budget: bids.budget,
          };
        }
      }

      let live: HeadLive | null = null;
      // On « live », the first matchday not computed is locked.
      const liveDay =
        stage === "live"
          ? matchdays.find((m) => {
              const c = competitionOf(m);
              return c && !scored.has(c.competitionId);
            })
          : undefined;
      const liveCompetition = liveDay && competitionOf(liveDay);
      if (liveDay && liveCompetition) {
        const fixture = liveDay.bonus ? undefined : fixtureOf(liveDay.round);
        const opponentId = fixture ? (fixture.home === me ? fixture.away : fixture.home) : null;
        live = await liveMatchday(ports, {
          leagueId: league.id,
          competition: liveCompetition,
          now: input.now,
          opponentId,
          base: {
            round: liveDay.round,
            bonus: liveDay.bonus,
            competitionName: liveCompetition.name,
            slug: liveCompetition.slug,
            opponent: opponentId === null ? null : participant(opponentId),
            homeId: fixture?.home ?? null,
          },
        });
      }

      let end: HeadEnd | null = null;
      if (stage === "over" && myRow) {
        const competitionIds = matchdays.flatMap((m) =>
          m.competitionId !== null && scored.has(m.competitionId) ? [m.competitionId] : [],
        );
        const [{ bids, catalogue }, perCompetition] = await Promise.all([
          teamOf(ports, league.id),
          Promise.all(competitionIds.map((c) => ports.duels.scores(league.id, c))),
        ]);
        const names = new Map(catalogue.map((a) => [a.athleteId, a.name]));
        const byAthlete = new Map<string, number>();
        for (const line of perCompetition.flatMap((s) => s.filter((l) => l.userId === me))) {
          for (const a of line.athletes) {
            byAthlete.set(a.athleteId, (byAthlete.get(a.athleteId) ?? 0) + a.total);
          }
        }
        const best = [...byAthlete].sort((a, b) => b[1] - a[1])[0];
        const buy = bestBuy(
          bids.team.map((a) => ({
            athleteId: a.athleteId,
            paid: a.amount,
            points: byAthlete.get(a.athleteId) ?? 0,
          })),
        );
        const mine = myDuels.map((d) => {
          const home = d.home === me;
          return {
            round: d.round,
            opponent: participant(home ? d.away : d.home),
            myScore: home ? d.homeScore : d.awayScore,
            theirScore: home ? d.awayScore : d.homeScore,
          };
        });
        const figures = honours?.players.find((p) => p.userId === me);
        const champion = rows[0]?.userId ?? null;
        end = {
          champion: champion === null ? null : participant(champion),
          titleChange: honours && titleChangeView(honours, me, participant),
          rank: myRow.rank,
          players: rows.length,
          wins: myRow.wins,
          draws: myRow.draws,
          losses: myRow.losses,
          points: myRow.points,
          rows: rows.map((r) => ({
            ...r,
            participant: participant(r.userId),
            mine: r.userId === me,
            champion: r.userId === champion,
          })),
          managerPoints:
            figures?.managerPoints ??
            season.scores.filter((s) => s.userId === me).reduce((sum, s) => sum + s.total, 0),
          biggestWin: biggestWin(mine),
          bestAthlete: figures
            ? figures.bestAthlete
            : best
              ? { name: names.get(best[0]) ?? "?", points: best[1] }
              : null,
          bestBuy: buy && {
            name: names.get(buy.athleteId) ?? "?",
            paid: buy.paid,
            points: buy.points,
          },
        };
      }

      return { stage, next, previous, after, standings, calendar, team, mercato, live, end };
    },
  };
}

async function teamOf(ports: Pick<Ports, "bids" | "catalogue">, leagueId: string) {
  const [bids, catalogue] = await Promise.all([
    ports.bids.mine(leagueId),
    ports.catalogue.list(leagueId),
  ]);
  if (bids === "not_member" || catalogue === "not_member") {
    throw new UseCaseError("LEAGUE_NOT_FOUND");
  }
  return { bids, catalogue };
}

/**
 * The live matchday (#1170): the scores stored so far (every results sheet computes them again,
 * #665), the finals with their result, and each starter of the player's match sheet, or the
 * substitute who came in, with their event, mark, place and points.
 */
async function liveMatchday(
  ports: Pick<Ports, "lineups" | "duels" | "catalogue" | "events" | "userId">,
  input: {
    leagueId: string;
    competition: LineupCompetition;
    now: string;
    opponentId: string | null;
    base: Pick<HeadLive, "round" | "bonus" | "competitionName" | "slug" | "opponent" | "homeId">;
  },
): Promise<HeadLive> {
  const { leagueId, competition } = input;
  const [scores, saved, catalogue, all] = await Promise.all([
    ports.duels.scores(leagueId, competition.competitionId),
    ports.lineups.sheet(leagueId, competition.competitionId),
    ports.catalogue.list(leagueId),
    ports.events.listByCompetition(competition.slug),
  ]);
  if (catalogue === "not_member") throw new UseCaseError("LEAGUE_NOT_FOUND");
  const finals = all.filter((e) => e.round === "final");
  const athletes = new Map(catalogue.map((a) => [a.athleteId, a]));
  const nameOf = (id: string) => athletes.get(id)?.name ?? "?";
  const sheet = typeof saved === "string" ? null : saved;
  const starters: { athleteId: string; discipline?: string }[] =
    sheet?.sheet?.starters ?? (competition.lineup ?? []).map((athleteId) => ({ athleteId }));
  const my = scores.find((s) => s.userId === ports.userId);
  const theirs = scores.find((s) => s.userId === input.opponentId);

  const rows = starters.map((starter) => {
    const line = countedFor(my?.athletes ?? [], starter.athleteId);
    const id = line?.athleteId ?? starter.athleteId;
    const discipline: string | null =
      line?.discipline ??
      starter.discipline ??
      sheet?.disciplines[id]?.[0]?.name ??
      athletes.get(id)?.discipline ??
      null;
    const event: EventSummary | undefined =
      discipline === null
        ? undefined
        : finals.find((e) => e.discipline === discipline && e.gender === athletes.get(id)?.sex);
    const performed = !!line && (line.mark !== null || line.status !== null);
    return { id, line, event, discipline, performed, starter: starter.athleteId };
  });
  // The places, from the result sheets of the finals the starters have a performance in.
  const slugs = [...new Set(rows.flatMap((r) => (r.performed && r.event ? [r.event.slug] : [])))];
  const sheets = await Promise.all(
    slugs.map((slug) => ports.events.findBySlug(competition.slug, slug)),
  );
  const placeOf = (eventSlug: string, athleteId: string) =>
    sheets.find((e) => e?.slug === eventSlug)?.results.find((r) => r.athleteId === athleteId)
      ?.rank ?? null;

  return {
    ...input.base,
    myScore: my?.total ?? 0,
    theirScore: input.opponentId === null ? null : (theirs?.total ?? 0),
    events: { done: finals.filter((e) => e.status === "finished").length, total: finals.length },
    updatedAt: input.now,
    athletes: rows.map((r) => ({
      name: nameOf(r.id),
      discipline: r.discipline,
      result:
        r.performed || r.event?.status === "finished"
          ? {
              mark: r.line?.mark ?? null,
              status: r.line?.status ?? null,
              place: r.event ? placeOf(r.event.slug, r.id) : null,
              points: r.line?.total ?? 0,
            }
          : null,
      startsAt: r.event?.startsAt ?? null,
      replaces: r.line?.substitution ? nameOf(r.starter) : null,
    })),
  };
}
