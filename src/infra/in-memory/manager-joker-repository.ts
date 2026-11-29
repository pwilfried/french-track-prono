import type {
  ManagerJokerOutcome,
  ManagerJokerPlayRow,
  ManagerJokerRepository,
} from "@/application/manager-jokers";
import type { MarkUnit } from "@/domain/discipline";
import type { ManagerJoker } from "@/domain/manager-jokers";

/** A matchday of a Manager league: its competition, bonus or head-to-head, and its fixtures. */
export type ManagerJokerMatchday = {
  competitionId: string;
  bonus: boolean;
  fixtures: { home: string; away: string }[];
};

/** What the fake knows of the Manager leagues, the teams, the match sheets and the locks. */
export type ManagerJokerWorld = {
  leagues: {
    id: string;
    members: string[];
    jokers: string[];
    /** The team of each member. */
    teams: Record<string, string[]>;
    matchdays: ManagerJokerMatchday[];
    /** The athletes on the match sheet, as `user:competition`. */
    sheets: Record<string, string[]>;
    /**
     * « Transfert express » (#1249): the credits of each member, the price of the athletes (paid
     * for those of a team, asked for the others: free when in no team), and whether a transfer is
     * possible now (mercato over, no head-to-head running); true when not given.
     */
    budget?: number;
    prices?: Record<string, number>;
    transferOpen?: boolean;
  }[];
  /** The personal best of the athletes who have one, in the discipline they are lined up in. */
  records?: Record<string, { discipline: string; mark: string; value: number; unit: MarkUnit }>;
  /** The names of the athletes; their id without one. */
  names?: Record<string, string>;
  /** When the lineups of each competition lock. */
  locks: Record<string, string>;
  now?: () => Date;
};

/**
 * Test double of the ManagerJokerRepository port (#1091), with the rules of the database: once in
 * the season, one per head-to-head, never on a bonus matchday, the home advantage at home, a target
 * that fits the joker, until the lock; the coaching after it, once. The others see a joker from the
 * lock. « Record perso » aims at an athlete of the sheet with a record, copied with the card.
 * « Scout » stays once down and reads the opponent's sheet; « Transfert express » swaps an athlete
 * once, within the budget. Not modelled: the families (of the coaching, the scout, the quotas of a
 * transfer) and the start of the events of the coaching; the sheet's starters and substitutes are
 * one list, every athlete counting in the 100 m.
 */
export function createInMemoryManagerJokerStore(world: ManagerJokerWorld) {
  const now = world.now ?? (() => new Date());
  const plays: (ManagerJokerPlayRow & { leagueId: string })[] = [];
  const transfers: { leagueId: string; userId: string; outId: string; inId: string }[] = [];
  const locked = (competitionId: string) =>
    Date.parse(world.locks[competitionId] ?? "1970-01-01") <= now().getTime();

  return {
    session(options: { userId: string }): ManagerJokerRepository {
      const me = options.userId;
      const leagueOf = (id: string) => {
        const league = world.leagues.find((l) => l.id === id);
        return league?.members.includes(me) ? league : null;
      };
      const mineOn = (leagueId: string, competitionId: string) =>
        plays.findIndex(
          (p) => p.leagueId === leagueId && p.userId === me && p.competitionId === competitionId,
        );

      return {
        async leagueJokers(leagueId) {
          return [...(leagueOf(leagueId)?.jokers ?? [])];
        },

        async plays(leagueId) {
          if (!leagueOf(leagueId)) return [];
          return plays
            .filter((p) => p.leagueId === leagueId && (p.userId === me || locked(p.competitionId)))
            .map((p) => ({
              userId: p.userId,
              competitionId: p.competitionId,
              kind: p.kind,
              athleteId: p.athleteId,
              discipline: p.discipline,
              replacedId: p.replacedId,
              coached: p.coached,
              recordMark: p.recordMark ?? null,
            }));
        },

        async duel(leagueId, competitionId) {
          const league = leagueOf(leagueId);
          if (!league) return "not_member";
          const matchday = league.matchdays.find((m) => m.competitionId === competitionId);
          const fixture = matchday?.bonus
            ? undefined
            : matchday?.fixtures.find((f) => f.home === me || f.away === me);
          if (!fixture) return null;
          const opponentId = fixture.home === me ? fixture.away : fixture.home;
          return {
            home: fixture.home === me,
            opponentId,
            opponentTeam: (league.teams[opponentId] ?? []).map((athleteId) => ({
              athleteId,
              name: world.names?.[athleteId] ?? athleteId,
            })),
          };
        },

        async starterRecords(leagueId, competitionId) {
          if (!leagueOf(leagueId)) return [];
          return (leagueOf(leagueId)!.sheets[`${me}:${competitionId}`] ?? []).map((athleteId) => {
            const record = world.records?.[athleteId];
            return {
              athleteId,
              discipline: record?.discipline ?? "100 m",
              record: record ? { mark: record.mark, value: record.value, unit: record.unit } : null,
            };
          });
        },

        async play(leagueId, competitionId, kind: ManagerJoker, athleteId) {
          const league = leagueOf(leagueId);
          if (!league) return "not_member";
          if (locked(competitionId)) return "locked";
          const elsewhere = plays.some(
            (p) =>
              p.leagueId === leagueId &&
              p.userId === me &&
              p.kind === kind &&
              p.competitionId !== competitionId,
          );
          if (kind === "express_transfer") return "bad_target";
          if (!league.jokers.includes(kind) || elsewhere) return "not_available";
          if (plays[mineOn(leagueId, competitionId)]?.kind === "scout") return "scout_final";
          const matchday = league.matchdays.find((m) => m.competitionId === competitionId);
          const fixture = matchday?.bonus
            ? undefined
            : matchday?.fixtures.find((f) => f.home === me || f.away === me);
          if (!fixture) return "no_duel";
          const home = fixture.home === me;
          if (kind === "home_advantage" && !home) return "away";
          const opponent = home ? fixture.away : fixture.home;
          const sheet = league.sheets[`${me}:${competitionId}`] ?? [];
          const record = athleteId === null ? undefined : world.records?.[athleteId];
          const mine = athleteId !== null && (league.teams[me] ?? []).includes(athleteId);
          const fits =
            kind === "coaching" || kind === "home_advantage" || kind === "scout"
              ? athleteId === null
              : athleteId !== null &&
                (kind === "false_start"
                  ? (league.teams[opponent] ?? []).includes(athleteId)
                  : kind === "personal_best"
                    ? mine && sheet.includes(athleteId) && !!record
                    : mine && (kind === "captain" || !sheet.includes(athleteId)));
          if (!fits) return "bad_target";
          const at = mineOn(leagueId, competitionId);
          if (at >= 0) plays.splice(at, 1);
          plays.push({
            leagueId,
            userId: me,
            competitionId,
            kind,
            athleteId,
            discipline: kind === "personal_best" ? (record?.discipline ?? null) : null,
            replacedId: null,
            coached: false,
            recordMark: kind === "personal_best" ? (record?.mark ?? null) : null,
          });
          return "done";
        },

        async remove(leagueId, competitionId) {
          if (!leagueOf(leagueId)) return "not_member";
          if (locked(competitionId)) return "locked";
          const at = mineOn(leagueId, competitionId);
          if (plays[at]?.kind === "scout") return "scout_final";
          if (at >= 0) plays.splice(at, 1);
          return "done";
        },

        async coach(leagueId, competitionId, outId, inId): Promise<ManagerJokerOutcome> {
          const league = leagueOf(leagueId);
          if (!league) return "not_member";
          const play = plays[mineOn(leagueId, competitionId)];
          if (!locked(competitionId) || play?.kind !== "coaching" || play.coached) {
            return "no_coaching";
          }
          const sheet = league.sheets[`${me}:${competitionId}`] ?? [];
          if (!sheet.includes(outId) || sheet.includes(inId)) return "bad_target";
          if (!(league.teams[me] ?? []).includes(inId)) return "bad_target";
          Object.assign(play, { athleteId: inId, replacedId: outId, coached: true });
          return "done";
        },

        async scout(leagueId, competitionId) {
          const league = leagueOf(leagueId);
          if (!league || plays[mineOn(leagueId, competitionId)]?.kind !== "scout") {
            return "not_available";
          }
          const fixture = league.matchdays
            .find((m) => m.competitionId === competitionId)
            ?.fixtures.find((f) => f.home === me || f.away === me);
          if (!fixture) return "not_available";
          const opponent = fixture.home === me ? fixture.away : fixture.home;
          return {
            starters: (league.sheets[`${opponent}:${competitionId}`] ?? []).map((athleteId) => ({
              athleteId,
              name: world.names?.[athleteId] ?? athleteId,
              family: null,
            })),
            captain: plays.some(
              (p) =>
                p.leagueId === leagueId &&
                p.userId === opponent &&
                p.competitionId === competitionId &&
                p.kind === "captain",
            ),
          };
        },

        async transferState(leagueId) {
          const league = leagueOf(leagueId);
          if (!league) return "not_member";
          const done = transfers.find((t) => t.leagueId === leagueId && t.userId === me);
          return {
            inLeague: league.jokers.includes("express_transfer"),
            used: done ? { outId: done.outId, inId: done.inId } : null,
            open: league.transferOpen ?? true,
          };
        },

        async transfer(leagueId, outId, inId): Promise<ManagerJokerOutcome> {
          const league = leagueOf(leagueId);
          if (!league) return "not_member";
          const done = transfers.some((t) => t.leagueId === leagueId && t.userId === me);
          if (!league.jokers.includes("express_transfer") || done) return "not_available";
          if (!(league.transferOpen ?? true)) return "transfer_closed";
          const team = league.teams[me] ?? [];
          const prices = league.prices ?? {};
          if (!team.includes(outId) || prices[inId] === undefined) return "bad_target";
          if (Object.values(league.teams).some((t) => t.includes(inId))) return "athlete_taken";
          const spent = team.reduce((sum, id) => sum + (prices[id] ?? 0), 0);
          if (spent - (prices[outId] ?? 0) + prices[inId]! > (league.budget ?? Infinity)) {
            return "over_budget";
          }
          league.teams[me] = [...team.filter((id) => id !== outId), inId];
          // The athlete let go leaves the open sheets, and the cards aimed at them there.
          for (const [key, sheet] of Object.entries(league.sheets)) {
            const [user, competitionId] = key.split(":");
            if (user === me && !locked(competitionId!)) {
              league.sheets[key] = sheet.filter((id) => id !== outId);
            }
          }
          for (let i = plays.length - 1; i >= 0; i--) {
            const p = plays[i]!;
            if (
              p.leagueId === leagueId &&
              p.userId === me &&
              p.athleteId === outId &&
              p.kind !== "false_start" &&
              !locked(p.competitionId)
            ) {
              plays.splice(i, 1);
            }
          }
          transfers.push({ leagueId, userId: me, outId, inId });
          return "done";
        },
      };
    },
  };
}
