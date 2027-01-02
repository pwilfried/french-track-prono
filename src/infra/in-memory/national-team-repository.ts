import { UseCaseError } from "@/application/errors";
import type {
  NationalSelectionRepository,
  PublishedSelection,
} from "@/application/national-selection";
import type { MyNationalTeam, NationalTeamRepository } from "@/application/national-team";
import { parisDay } from "@/domain/competition";
import type { AnnouncementPoints, FrenchAthlete } from "@/domain/national-selection";
import { nationalTeamScore, type FrenchFinalist } from "@/domain/national-team-finals";
import { applyPick, teamStanding, type PickableAthlete } from "@/domain/national-team-picks";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import { isSameAthlete } from "@/domain/same-athlete";

import { rankTotals } from "./championship-ranking";
import { isValidNewAthlete } from "./new-athlete";

/**
 * Test double of the NationalTeamRepository port, with the rules of the database: nothing before
 * the opening, no change from the lock on, the size of the team and the minimum per gender, each
 * player their own picks. `admin` is the NationalSelectionRepository of the same game (#2343):
 * nothing before the lock, the dates of the announcement, French athletes of the app only. The
 * ranking of a league and the teams of its members are for them only (#2344).
 */
export function createInMemoryNationalTeamStore(fixture: {
  /** The published games by competition, and the French athletes of the app. */
  competitions: Record<
    string,
    { opensAt: string; rules: Omit<MyNationalTeam, "picks" | "announcement" | "finals"> }
  >;
  athletes: PickableAthlete[];
  /** The pseudo of each player, by id. */
  players?: Record<string, string>;
  /** What every player wears. */
  outfit?: Outfit;
  leagues?: { id: string; name: string; members: string[] }[];
}) {
  const { competitions, athletes } = fixture;
  /** Picks by « player competition ». */
  const picks = new Map<string, PickableAthlete[]>();
  /** The other spellings kept, by athlete. */
  const variants = new Map<string, string[]>();
  const selections = new Map<string, PublishedSelection & AnnouncementPoints>();
  /** The French athletes in the finals of a competition, as its results are now. */
  const finals = new Map<string, FrenchFinalist[]>();
  const outfit = fixture.outfit ?? DEFAULT_OUTFIT;
  const pseudoOf = (id: string) => fixture.players?.[id] ?? id;
  const leagueOf = (id: string, userId: string) => {
    const league = fixture.leagues?.find((l) => l.id === id);
    if (!league?.members.includes(userId)) throw new UseCaseError("NOT_LEAGUE_MEMBER");
    return league;
  };
  const passed = (iso: string) => Date.parse(iso) <= Date.now();
  const open = (slug: string) => {
    const game = Object.hasOwn(competitions, slug) ? competitions[slug] : null;
    return game && passed(game.opensAt) ? game : null;
  };
  /** The points of each player of a locked game, once there is something to rank them on. */
  const totals = (slug: string, members?: string[]): Map<string, number> => {
    const game = open(slug);
    const selected = selections.get(slug)?.selected;
    const placed = finals.get(slug) ?? [];
    if (!game || !passed(game.rules.lockAt) || (!selected && !placed.some((f) => !f.team))) {
      return new Map();
    }
    return new Map(
      [...picks].flatMap(([key, team]) => {
        const [userId, of] = key.split(" ") as [string, string];
        if (of !== slug || team.length === 0 || (members && !members.includes(userId))) return [];
        const { finalPoints } = game.rules;
        const score = { picks: team, finalPoints, selected: selected ?? [], finals: placed };
        return [[userId, nationalTeamScore(score)]];
      }),
    );
  };
  return {
    lock(slug: string) {
      competitions[slug]!.rules.lockAt = new Date(Date.now() - 60_000).toISOString();
    },
    /** The results of the finals are entered, or corrected. */
    place(slug: string, finalists: FrenchFinalist[]) {
      finals.set(slug, finalists);
    },
    session(userId: string): NationalTeamRepository {
      const mine = (slug: string) => picks.get(`${userId} ${slug}`) ?? [];
      return {
        async find(slug) {
          const game = open(slug);
          if (!game) return null;
          const team = mine(slug);
          const real = selections.get(slug);
          const absent = athletes.find((a) => a.athleteId === real?.greatAbsent?.athleteId);
          return structuredClone({
            ...game.rules,
            picks: team,
            announcement: real
              ? {
                  announcedOn: real.announcedOn,
                  nextOn: real.nextOn,
                  selected: real.selected.filter((s) =>
                    team.some((p) => p.athleteId === s.athleteId),
                  ),
                  greatAbsent: absent ? { ...absent, percent: real.greatAbsent!.percent } : null,
                }
              : null,
            finals: passed(game.rules.lockAt) ? (finals.get(slug) ?? []) : [],
          });
        },
        athletes: async (slug) => (open(slug) ? structuredClone(athletes) : []),
        async setPick(slug, athleteId, picked) {
          const game = open(slug);
          if (!game) throw new UseCaseError("NATIONAL_TEAM_NOT_OPEN");
          if (passed(game.rules.lockAt)) throw new UseCaseError("NATIONAL_TEAM_LOCKED");
          const team = mine(slug);
          if (team.some((p) => p.athleteId === athleteId) === picked) return;
          const athlete = athletes.find((a) => a.athleteId === athleteId);
          if (!athlete) throw new UseCaseError("NATIONAL_TEAM_ATHLETE_INVALID");
          const { left, closed } = teamStanding(game.rules, team);
          if (picked && left === 0) throw new UseCaseError("NATIONAL_TEAM_COMPLETE");
          if (picked && closed[athlete.gender]) throw new UseCaseError("NATIONAL_TEAM_GENDER_FULL");
          picks.set(`${userId} ${slug}`, applyPick(team, { athlete, picked }));
        },
        async ranking(slug, { leagueId, offset, limit }) {
          const members = leagueId === null ? undefined : leagueOf(leagueId, userId).members;
          const page = rankTotals(totals(slug, members), {
            pseudoOf,
            outfit,
            me: userId,
            offset,
            limit,
          });
          return {
            ...page,
            lines: page.lines.map((l) => ({ ...l, playerId: members ? l.playerId : null })),
          };
        },
        async leagues(slug) {
          if (totals(slug).size === 0) return [];
          return (fixture.leagues ?? [])
            .filter((l) => l.members.includes(userId))
            .map(({ id, name, members }) => {
              const query = { pseudoOf, me: userId, offset: 0, limit: 0 };
              const { players, lines } = rankTotals(totals(slug, members), query);
              return { leagueId: id, name, rank: lines[0]?.rank ?? null, players };
            })
            .sort((a, b) => a.name.localeCompare(b.name, "fr"));
        },
        async teamOf(slug, leagueId, playerId) {
          const { members } = leagueOf(leagueId, userId);
          const game = open(slug);
          const team = picks.get(`${playerId} ${slug}`) ?? [];
          if (!game || !passed(game.rules.lockAt) || !members.includes(playerId)) return null;
          if (team.length === 0) return null;
          return structuredClone({
            pseudo: pseudoOf(playerId),
            outfit,
            picks: team,
          });
        },
      };
    },
    admin(allowed = true): NationalSelectionRepository {
      const check = () => {
        if (!allowed) throw new UseCaseError("NOT_ADMIN");
      };
      const teamsOf = (slug: string) =>
        [...picks].flatMap(([key, team]) =>
          key.endsWith(` ${slug}`) && team.length > 0 ? [team] : [],
        );
      return {
        async find(slug) {
          check();
          const game = Object.hasOwn(competitions, slug) ? competitions[slug] : null;
          if (!game) return null;
          const teams = teamsOf(slug);
          const counts = athletes.flatMap(({ athleteId, name }) => {
            const n = teams.filter((t) => t.some((p) => p.athleteId === athleteId)).length;
            return n > 0 ? [{ athleteId, name, picks: n }] : [];
          });
          const real = selections.get(slug);
          return structuredClone({
            lockAt: game.rules.lockAt,
            rules: {
              selectionPoints: game.rules.selectionPoints,
              rareBonus: game.rules.rareBonus,
              rareBelowPercent: game.rules.rareBelowPercent,
              rareMinPlayers: game.rules.rareMinPlayers,
            },
            players: teams.length,
            counts: passed(game.rules.lockAt) ? counts : null,
            french: athletes.map((a): FrenchAthlete => ({
              ...a,
              variants: [...(variants.get(a.athleteId) ?? [])],
            })),
            published: real
              ? {
                  announcedOn: real.announcedOn,
                  nextOn: real.nextOn,
                  publishedAt: real.publishedAt,
                  athletes: real.athletes,
                }
              : null,
          });
        },
        async publish(slug, selection) {
          check();
          const game = Object.hasOwn(competitions, slug) ? competitions[slug] : null;
          if (!game) throw new UseCaseError("NATIONAL_TEAM_NOT_FOUND");
          if (!passed(game.rules.lockAt)) throw new UseCaseError("NATIONAL_SELECTION_TOO_EARLY");
          const { announcedOn, nextOn, selected } = selection;
          if (
            announcedOn > parisDay(new Date().toISOString()) ||
            announcedOn < parisDay(game.rules.lockAt) ||
            (nextOn !== null && nextOn <= announcedOn)
          ) {
            throw new UseCaseError("NATIONAL_SELECTION_DATES_INVALID");
          }
          const known = athletes
            .filter((a) => selected.some((s) => s.athleteId === a.athleteId))
            .map(({ athleteId, name }) => ({ athleteId, name }))
            .sort((a, b) => a.name.localeCompare(b.name, "fr"));
          if (known.length === 0 || known.length !== selected.length) {
            throw new UseCaseError("NATIONAL_SELECTION_TO_CHECK");
          }
          selections.set(slug, {
            ...structuredClone(selection),
            athletes: known,
            publishedAt: new Date().toISOString(),
          });
        },
        async keepNames(names) {
          check();
          for (const { athleteId, name } of names) {
            variants.set(athleteId, [...new Set([...(variants.get(athleteId) ?? []), name])]);
          }
        },
        async createAthletes(created) {
          check();
          if (created.some((a) => !isValidNewAthlete({ ...a, countryCode: "FRA" }))) {
            throw new UseCaseError("NATIONAL_SELECTION_ATHLETE_INVALID");
          }
          const isKnown = (a: (typeof created)[number], i: number) =>
            [...athletes, ...created.slice(0, i)].some((o) => isSameAthlete(o, a));
          if (created.some(isKnown)) {
            throw new UseCaseError("NATIONAL_SELECTION_ATHLETE_EXISTS");
          }
          athletes.push(
            ...created.map(({ name, gender }) => ({
              athleteId: crypto.randomUUID(),
              name,
              gender,
              disciplines: [],
            })),
          );
        },
      };
    },
  };
}
