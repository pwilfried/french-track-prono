import type { LeagueModerationRepository } from "@/application/league-moderation";
import type { League, LeagueMember, LeagueRepository } from "@/application/leagues";
import { INVITE_ALPHABET, INVITE_LENGTH, leagueCapacity } from "@/domain/league";
import { UseCaseError } from "@/application/errors";
import { isBannedName } from "@/domain/banned-names";
import { inScreenOrder, type LeagueFamilyRule } from "@/domain/league-families";
import {
  JOKER_SETS,
  PUBLIC_LEAGUE_JOKERS,
  inCatalogueOrder,
  validateJokerChoice,
} from "@/domain/league-joker-choice";
import { PREDICTION_JOKERS, type PredictionJoker } from "@/domain/league-jokers";

type Stored = {
  id: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  members: string[];
  competitionSlugs: string[];
  /** When each competition entered the league, ISO 8601 (#614). */
  competitionAddedAt: Record<string, string>;
  isPublic: boolean;
  /** Empty: a league on all events (#613). */
  families: LeagueFamilyRule[];
  /** ISO 8601. */
  createdAt: string;
  /** ISO 8601, once the admin closed it (#1201). */
  closedAt?: string;
  /** Its jokers, in the order of the catalogue (#2043). */
  jokers: PredictionJoker[];
};

/** The families in the order of the screen; absent for a league on all events. */
const familiesOf = (rules: LeagueFamilyRule[]) =>
  rules.length > 0 ? { families: inScreenOrder(rules.map((r) => ({ ...r }))) } : {};

/**
 * Test double of the LeagueRepository port, with the rules of the database. One store shared by
 * every player; `session(player)` acts as that player. `competitions` tells which competitions
 * exist and whether they are finished (every competition is coming when it is not given);
 * "locked": under way, every event already locked, so nothing left to predict (#1202).
 */
export function createInMemoryLeagueStore(
  competitions?: Record<string, "coming" | "in_progress" | "locked" | "finished">,
) {
  const stateOf = (slug: string) => (competitions ? competitions[slug] : "coming");
  /** Closed to newcomers once nothing is left to predict in its competitions (#1202). */
  const nothingLeft = (league: Stored) =>
    league.competitionSlugs.every((slug) => ["locked", "finished"].includes(stateOf(slug) ?? ""));
  /** One locked event per competition under way or over, in this double. */
  const lockedEvents = (league: Stored) =>
    league.competitionSlugs.filter((slug) =>
      ["in_progress", "locked", "finished"].includes(stateOf(slug) ?? ""),
    ).length;
  const leagues = new Map<string, Stored>();
  /** The official league (#553), at most one. */
  let officialId: string | null = null;
  const reports = new Map<string, Set<string>>();
  /** The reports dismissed (`${leagueId}:${name}:${userId}`): not sent again under that name. */
  const dismissedReports = new Set<string>();
  /** Wrong invite codes per player (#155): after 10, joining with a code is refused. */
  const wrongCodes = new Map<string, number>();
  const profiles = new Map<string, LeagueMember>();
  /** When each player joined each league (`${leagueId}:${userId}`), for the league ranking. */
  const joinedAt = new Map<string, string>();
  /** The members gone (#1202), by `${leagueId}:${userId}`: they keep their row. */
  const gone = new Map<string, { leftAt: string; removed: boolean }>();
  /** The absences of the members who came back, by `${leagueId}:${userId}`. */
  const absences = new Map<string, { leftAt: string; backAt: string }[]>();
  /** The players who did nothing for 30 days (#1326). */
  const idle = new Set<string>();
  /** The admin's exclusions (#1316), by `${leagueId}:${userId}`: the competitions of the season. */
  const exclusions = new Map<string, string[]>();
  const enter = (league: Stored, userId: string) => {
    league.members.push(userId);
    const key = `${league.id}:${userId}`;
    const left = gone.get(key);
    if (left) {
      // Coming back takes the same row: the absence is kept, the arrival stays the first one.
      absences.set(key, [
        ...(absences.get(key) ?? []),
        { leftAt: left.leftAt, backAt: new Date().toISOString() },
      ]);
      gone.delete(key);
    } else {
      joinedAt.set(key, new Date().toISOString());
    }
  };
  const depart = (league: Stored, userId: string, removed: boolean) => {
    league.members = league.members.filter((id) => id !== userId);
    gone.set(`${league.id}:${userId}`, { leftAt: new Date().toISOString(), removed });
  };
  /** Joins with the rules of the database: an event to predict, then the cap; the official league
   * has neither. */
  const admit = (league: Stored, me: string) => {
    if (league.members.includes(me))
      return { outcome: "already_member" as const, leagueId: league.id };
    if (league.id !== officialId) {
      if (nothingLeft(league)) return { outcome: "nothing_left" as const };
      if (league.members.length >= leagueCapacity(league.isPublic))
        return { outcome: "full" as const };
    }
    enter(league, me);
    return { outcome: "joined" as const, leagueId: league.id };
  };
  /** The creator runs their league, except the official one (#2673). */
  const runs = (league: Stored, me: string) => league.ownerId === me && league.id !== officialId;
  const newCode = () => {
    let code = "";
    for (let i = 0; i < INVITE_LENGTH; i += 1) {
      code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)];
    }
    return code;
  };
  const view = (l: Stored): League => ({
    id: l.id,
    name: l.name,
    inviteCode: l.inviteCode,
    ownerId: l.ownerId,
    memberCount: l.members.length,
    competitionSlugs: [...l.competitionSlugs],
    competitionAddedAt: { ...l.competitionAddedAt },
    isPublic: l.isPublic,
    ...(l.id === officialId ? { isOfficial: true } : {}),
    ...(l.closedAt ? { closedAt: l.closedAt } : {}),
    ...familiesOf(l.families),
  });

  /** Every member of a league, gone or not (#1202). */
  const membersOf = (league: Stored): LeagueMember[] => {
    const everyone = [
      ...league.members,
      ...[...gone.keys()]
        .filter((key) => key.startsWith(`${league.id}:`))
        .map((key) => key.slice(league.id.length + 1)),
    ];
    return everyone.map((id) => {
      const key = `${league.id}:${id}`;
      const left = gone.get(key);
      const past = absences.get(key);
      return {
        ...profiles.get(id)!,
        joinedAt: joinedAt.get(key),
        ...(left ? { leftAt: left.leftAt, ...(left.removed ? { removed: true } : {}) } : {}),
        ...(past ? { absences: past.map((a) => ({ ...a })) } : {}),
        ...(exclusions.has(key) ? { excludedFrom: [...exclusions.get(key)!] } : {}),
      };
    });
  };
  return {
    /**
     * The admin excludes a member from the league ranking of the season of `competitionSlug`
     * (#1316); this double knows no dates: the competition stands for its season.
     */
    excludeFromSeason(leagueId: string, userId: string, competitionSlug: string) {
      const key = `${leagueId}:${userId}`;
      exclusions.set(key, [...(exclusions.get(key) ?? []), competitionSlug]);
    },
    /** The player has done nothing for 30 days (#1326). */
    setIdle(userId: string) {
      idle.add(userId);
    },
    /** The admin's moderation of the same leagues (#321). */
    moderation(options: { isAdmin: boolean }): LeagueModerationRepository {
      return {
        async list() {
          if (!options.isAdmin) return "not_admin";
          return [...leagues.values()].reverse().map((l) => ({
            id: l.id,
            name: l.name,
            isPublic: l.isPublic,
            owner: profiles.get(l.ownerId)?.pseudo ?? null,
            createdAt: joinedAt.get(`${l.id}:${l.ownerId}`) ?? new Date().toISOString(),
            memberCount: l.members.length,
            reportCount: reports.get(l.id)?.size ?? 0,
            competitions: [...l.competitionSlugs],
            ownerIdle: l.id !== officialId && idle.has(l.ownerId),
            isOfficial: l.id === officialId,
          }));
        },
        async counting(leagueId) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          return {
            competitionSlugs: [...league.competitionSlugs],
            competitionAddedAt: { ...league.competitionAddedAt },
            ...familiesOf(league.families),
            members: membersOf(league),
            // No joker played in this double.
            plays: [],
          };
        },
        async profile(leagueId) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          return {
            name: league.name,
            isPublic: league.isPublic,
            isOfficial: leagueId === officialId,
            createdAt: league.createdAt,
            closed: league.closedAt !== undefined,
            ownerId: league.ownerId,
            reports: reports.get(leagueId)?.size ?? 0,
            jokers: league.jokers.length,
            competitions: [...league.competitionSlugs],
            // No prediction nor suspension in this double.
            activity: league.members.map((userId) => ({
              userId,
              lastActiveAt: league.createdAt,
              idle: idle.has(userId),
              suspended: false,
              predictions: 0,
            })),
          };
        },
        async setAdmin(leagueId, userId) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          if (leagueId === officialId || !idle.has(league.ownerId)) return "has_admin";
          if (!league.members.includes(userId)) return "unknown";
          if (idle.has(userId)) return "refused";
          league.ownerId = userId;
          return { line: crypto.randomUUID() };
        },
        async setOfficial(leagueId, official) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          if (official === (leagueId === officialId)) return "unchanged";
          if (official && (!league.isPublic || league.closedAt)) return "refused";
          const former = official && officialId ? leagues.get(officialId)?.name : undefined;
          officialId = official ? leagueId : null;
          return { line: crypto.randomUUID(), former: former ?? null };
        },
        async dismissReports(leagueId) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          for (const userId of reports.get(leagueId) ?? [])
            dismissedReports.add(`${leagueId}:${league.name}:${userId}`);
          reports.delete(leagueId);
          return "done";
        },
        async removeMember(leagueId, userId) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league || !league.members.includes(userId)) return "unknown";
          if (league.ownerId === userId) return "owner";
          depart(league, userId, true);
          return "done";
        },
        async rename(leagueId, name) {
          if (!options.isAdmin) return "not_admin";
          const league = leagues.get(leagueId);
          if (!league) return "unknown";
          league.name = name;
          reports.delete(leagueId);
          return "done";
        },
        async remove(leagueId) {
          if (!options.isAdmin) return "not_admin";
          if (!leagues.delete(leagueId)) return "unknown";
          reports.delete(leagueId);
          return "done";
        },
      };
    },
    session(player: LeagueMember): LeagueRepository {
      profiles.set(player.userId, player);
      const me = player.userId;
      return {
        async create(name, competitionSlugs, isPublic, families = [], chosen) {
          // A public league plays its 4 fixed jokers; a private one 5, « Classique » by default.
          const jokers = isPublic
            ? { ok: true as const, jokers: inCatalogueOrder(PUBLIC_LEAGUE_JOKERS) }
            : validateJokerChoice(chosen ?? JOKER_SETS.classic, PREDICTION_JOKERS);
          if (!jokers.ok) throw new UseCaseError("LEAGUE_JOKERS_INVALID");
          if (isPublic && isBannedName(name)) throw new UseCaseError("LEAGUE_NAME_BANNED");
          const slugs = [...new Set(competitionSlugs)].sort();
          if (slugs.length === 0) throw new UseCaseError("LEAGUE_COMPETITION_REQUIRED");
          if (slugs.some((slug) => !stateOf(slug))) throw new UseCaseError("LEAGUES_UNAVAILABLE");
          if (slugs.some((slug) => stateOf(slug) === "finished")) {
            throw new UseCaseError("COMPETITION_FINISHED");
          }
          const now = new Date().toISOString();
          const league: Stored = {
            isPublic,
            families: [...new Set(families)].map((family) => ({ family, addedAt: null })),
            competitionSlugs: slugs,
            competitionAddedAt: Object.fromEntries(slugs.map((slug) => [slug, now])),
            id: crypto.randomUUID(),
            name,
            inviteCode: newCode(),
            ownerId: me,
            members: [],
            createdAt: new Date().toISOString(),
            jokers: jokers.jokers,
          };
          enter(league, me);
          leagues.set(league.id, league);
          return view(league);
        },
        async join(code) {
          if ((wrongCodes.get(me) ?? 0) >= 10) return { outcome: "too_many" };
          const league = [...leagues.values()].find((l) => l.inviteCode === code);
          if (!league) {
            wrongCodes.set(me, (wrongCodes.get(me) ?? 0) + 1);
            return { outcome: "unknown_code" };
          }
          return admit(league, me);
        },
        async listMine() {
          return [...leagues.values()].filter((l) => l.members.includes(me)).map(view);
        },
        async members(leagueId) {
          const league = leagues.get(leagueId);
          return league && league.members.includes(me) ? membersOf(league) : null;
        },
        async leave(leagueId) {
          const league = leagues.get(leagueId);
          if (!league) return "left";
          if (league.ownerId === me) {
            if (!runs(league, me)) return "official";
            if (league.members.length > 1) return "must_hand_over";
            leagues.delete(leagueId);
            return "left";
          }
          if (league.members.includes(me)) depart(league, me, false);
          return "left";
        },
        async removeMember(leagueId, userId) {
          const league = leagues.get(leagueId);
          if (!league || !runs(league, me)) return "not_owner";
          if (userId === me) return "owner";
          if (!league.members.includes(userId)) return "unknown_member";
          depart(league, userId, true);
          return "removed";
        },
        async changeCode(leagueId) {
          const league = leagues.get(leagueId);
          if (!league || !runs(league, me)) return { outcome: "not_owner" };
          league.inviteCode = newCode();
          return { outcome: "changed", code: league.inviteCode };
        },
        async closeLeague(leagueId) {
          const league = leagues.get(leagueId);
          if (!league || !runs(league, me)) return "not_owner";
          if (competitions && league.competitionSlugs.some((s) => stateOf(s) === "locked")) {
            return "in_progress";
          }
          league.closedAt ??= new Date().toISOString();
          return "closed";
        },
        async reopenLeague(leagueId) {
          const league = leagues.get(leagueId);
          if (!league || !runs(league, me)) return "not_owner";
          delete league.closedAt;
          return "reopened";
        },
        async listLeft() {
          return [...gone.entries()].flatMap(([key, left]) => {
            const [leagueId, userId] = key.split(":");
            const league = leagues.get(leagueId!);
            return userId === me && league && !left.removed
              ? [{ id: league.id, name: league.name, leftAt: left.leftAt }]
              : [];
          });
        },
        async rejoin(leagueId) {
          const league = leagues.get(leagueId);
          const left = gone.get(`${leagueId}:${me}`);
          if (!league || (!league.members.includes(me) && (!left || left.removed))) {
            return { outcome: "unknown_code" };
          }
          return admit(league, me);
        },
        async handOver(leagueId, newOwnerId) {
          const league = leagues.get(leagueId);
          if (!league || !runs(league, me)) return "not_owner";
          if (newOwnerId === me || !league.members.includes(newOwnerId)) return "unknown_member";
          league.ownerId = newOwnerId;
          return "done";
        },
        async addCompetition(leagueId, competitionSlug) {
          const league = leagues.get(leagueId);
          if (!league || league.ownerId !== me) return "not_owner";
          const state = stateOf(competitionSlug);
          if (!state) return "unknown";
          if (state === "finished") return "finished";
          if (!league.competitionSlugs.includes(competitionSlug)) {
            league.competitionSlugs = [...league.competitionSlugs, competitionSlug].sort();
            league.competitionAddedAt[competitionSlug] = new Date().toISOString();
          }
          return "added";
        },
        async addFamily(leagueId, family) {
          const league = leagues.get(leagueId);
          if (!league || league.ownerId !== me) return "not_owner";
          if (league.families.length === 0) return "all_events";
          if (!league.families.some((f) => f.family === family)) {
            league.families.push({ family, addedAt: new Date().toISOString() });
          }
          return "added";
        },
        async listPublic() {
          return [...leagues.values()]
            .filter((l) => l.isPublic && (l.id === officialId || !nothingLeft(l)))
            .map((l) => {
              const families = familiesOf(l.families).families?.map((f) => f.family);
              return {
                id: l.id,
                name: l.name,
                memberCount: l.members.length,
                competitionSlugs: [...l.competitionSlugs],
                ...(l.id === officialId ? { isOfficial: true } : {}),
                ...(families ? { families } : {}),
                createdAt: l.createdAt,
                lockedEvents: lockedEvents(l),
              };
            });
        },
        async joinPublic(leagueId) {
          const league = leagues.get(leagueId);
          if (!league?.isPublic) return { outcome: "unknown_code" };
          return admit(league, me);
        },
        async inviteStatus(code) {
          if ((wrongCodes.get(me) ?? 0) >= 10) return "too_many";
          const league = [...leagues.values()].find((l) => l.inviteCode === code);
          if (!league) {
            wrongCodes.set(me, (wrongCodes.get(me) ?? 0) + 1);
            return "unknown";
          }
          if (league.members.includes(me)) return "member";
          return league.id !== officialId && nothingLeft(league) ? "nothing_left" : "open";
        },
        async inviteJokers(code) {
          if ((wrongCodes.get(me) ?? 0) >= 10) return null;
          const league = [...leagues.values()].find((l) => l.inviteCode === code);
          if (!league) {
            wrongCodes.set(me, (wrongCodes.get(me) ?? 0) + 1);
            return null;
          }
          return [...league.jokers];
        },
        async report(leagueId) {
          const league = leagues.get(leagueId);
          if (!league?.isPublic) return "unknown";
          if (dismissedReports.has(`${leagueId}:${league.name}:${me}`)) return "reported";
          reports.set(leagueId, (reports.get(leagueId) ?? new Set()).add(me));
          return "reported";
        },
      };
    },
  };
}
