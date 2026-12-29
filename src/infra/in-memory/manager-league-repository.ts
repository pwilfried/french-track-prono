import {
  plannedFormat,
  seasonFits,
  type JoinOutcome,
  type ManagerLeagueFile,
  type ManagerLeagueRepository,
  type ManagerParticipant,
  type SeasonCompetition,
} from "@/application/manager-leagues";
import type { ManagerRuleSet } from "@/application/manager-rules";
import { isBannedName } from "@/domain/banned-names";
import {
  managerPublicHand,
  PROPOSED_MANAGER_JOKERS,
  validateManagerJokerChoice,
} from "@/domain/manager-joker-choice";
import { MANAGER_JOKERS, type ManagerJoker } from "@/domain/manager-jokers";
import {
  automaticRounds,
  isManagerPlayerCount,
  mercatoRounds,
  seasonFormat,
  splitByStart,
} from "@/domain/manager-league";

/**
 * Test double of the ManagerLeagueRepository port: one store, a session per player. `rules` is
 * read at each creation, like the table of the rules: change it to test that leagues keep theirs.
 * `available` are the competitions a league can be created with (eligible), offered until
 * their first event starts.
 */
export function createInMemoryManagerLeagueStore(
  rules: { current: ManagerRuleSet },
  available: SeasonCompetition[] = [],
) {
  const leagues: (Omit<ManagerLeagueFile, "memberCount" | "participants" | "target"> & {
    members: ManagerParticipant[];
  })[] = [];
  /** The jokers of each league (#2212), in the order of the catalogue; every joker is on here. */
  const jokersOf = new Map<string, ManagerJoker[]>();
  let next = 0;
  const view = (league: (typeof leagues)[number]): ManagerLeagueFile => {
    const { members, ...rest } = structuredClone(league);
    return {
      ...rest,
      memberCount: members.length,
      target: rest.mercato.target,
      participants: members,
    };
  };
  const isOpen = (league: (typeof leagues)[number]) => league.mercato.openedAt !== null;
  return {
    /** Opens a mercato as the database would, whatever its players. */
    openMercato(id: string) {
      const league = leagues.find((l) => l.id === id);
      if (league) league.mercato.openedAt = new Date().toISOString();
    },
    /** Takes a participant out as the database would: an empty team once the mercato is open. */
    removeMember(id: string, userId: string) {
      const league = leagues.find((l) => l.id === id);
      const at = league?.members.findIndex((m) => m.userId === userId) ?? -1;
      if (!league || at < 0) return;
      league.members.splice(at, 1);
      if (isOpen(league)) league.mercato.emptyTeams += 1;
    },
    session(player: ManagerParticipant): ManagerLeagueRepository {
      const enter = (league: (typeof leagues)[number]): JoinOutcome => {
        if (league.members.some((m) => m.userId === player.userId)) {
          return { outcome: "joined", leagueId: league.id };
        }
        if (isOpen(league)) return { outcome: "mercato_open" };
        if (league.members.length >= league.mercato.target) return { outcome: "full" };
        league.members.push({ ...player });
        return { outcome: "joined", leagueId: league.id };
      };
      const mine = () => leagues.filter((l) => l.members.some((m) => m.userId === player.userId));
      /** The league of this player, created by them, its mercato not open. */
      const own = (id: string) => {
        const league = leagues.find((l) => l.id === id);
        if (!league || league.ownerId !== player.userId) return "not_owner" as const;
        if (isOpen(league)) return "mercato_open" as const;
        return league;
      };
      const coming = () => splitByStart(available, new Date().toISOString()).coming;
      /** The competitions chosen, first one first, or null if one is not available. */
      const pick = (ids: string[]) => {
        const chosen = coming().filter((c) => ids.includes(c.id));
        if (chosen.length !== new Set(ids).size) return null;
        return [...chosen].sort((a, b) => a.firstEventAt.localeCompare(b.firstEventAt));
      };
      return {
        async availableCompetitions() {
          return pick(coming().map((c) => c.id))!;
        },
        async setJokers(id, sent) {
          const league = own(id);
          if (league === "not_owner") return league;
          if (league === "mercato_open" || league.isPublic) return "frozen";
          const choice = validateManagerJokerChoice(sent, MANAGER_JOKERS);
          if (!choice.ok) return "jokers_refused";
          jokersOf.set(id, choice.jokers);
          return "set";
        },
        // Every joker is on from the start here: none is ever new.
        async newJokers() {
          return [];
        },
        async create(name, isPublic, competitionIds, players, sent: string[] | null = null) {
          let jokers: ManagerJoker[];
          if (isPublic) {
            jokers = managerPublicHand(MANAGER_JOKERS);
            if (sent && [...sent].sort().join() !== [...jokers].sort().join()) {
              return "jokers_refused";
            }
          } else {
            const choice = validateManagerJokerChoice(
              sent ?? PROPOSED_MANAGER_JOKERS,
              MANAGER_JOKERS,
            );
            if (!choice.ok) return "jokers_refused";
            jokers = choice.jokers;
          }
          if (isBannedName(name)) return "banned";
          if (!isManagerPlayerCount(players)) return "players_refused";
          const competitions = pick(competitionIds);
          if (!competitions || !seasonFormat(players, competitions.length)) {
            return "competitions_refused";
          }
          const id = `manager-league-${++next}`;
          jokersOf.set(id, jokers);
          leagues.push({
            id,
            name,
            isPublic,
            inviteCode: `MGR${String(next).padStart(3, "2")}`,
            ownerId: player.userId,
            rules: structuredClone(rules.current.rules),
            competitions,
            mercato: {
              target: players,
              startsAt: null,
              openedAt: null,
              closedAt: null,
              roundMode: "auto",
              closedRounds: [],
              legs: null,
              emptyTeams: 0,
            },
            members: [{ ...player }],
          });
          return { id };
        },
        async join(code) {
          const league = leagues.find((l) => l.inviteCode === code);
          return league ? enter(league) : { outcome: "unknown" };
        },
        async joinPublic(id) {
          const league = leagues.find((l) => l.id === id && l.isPublic);
          return league ? enter(league) : { outcome: "unknown" };
        },
        async inviteStatus(code) {
          const league = leagues.find((l) => l.inviteCode === code);
          if (!league) return { status: "unknown", season: null };
          const season = plannedFormat(view(league), new Date().toISOString());
          const jokers = MANAGER_JOKERS.filter((j) => jokersOf.get(league.id)?.includes(j));
          if (league.members.some((m) => m.userId === player.userId)) {
            return { status: "open", season, jokers };
          }
          if (isOpen(league)) return { status: "mercato_open", season, jokers };
          const full = league.members.length >= league.mercato.target;
          return { status: full ? "full" : "open", season, jokers };
        },
        async listPublic() {
          return leagues
            .filter(
              (l) =>
                l.isPublic &&
                !isOpen(l) &&
                l.members.length < l.mercato.target &&
                !l.members.some((m) => m.userId === player.userId),
            )
            .map((l) => ({
              id: l.id,
              name: l.name,
              memberCount: l.members.length,
              target: l.mercato.target,
              season: plannedFormat(view(l), new Date().toISOString()),
            }));
        },
        async listMine() {
          return mine().map(({ id, name, isPublic, inviteCode, ownerId, members, mercato }) => ({
            id,
            name,
            isPublic,
            inviteCode,
            ownerId,
            memberCount: members.length,
            target: mercato.target,
          }));
        },
        async find(id) {
          const league = mine().find((l) => l.id === id);
          return league ? view(league) : null;
        },
        async setCompetitions(id, competitionIds, players) {
          const league = own(id);
          if (typeof league === "string") return league;
          if (!isManagerPlayerCount(players) || players < league.members.length) {
            return "players_refused";
          }
          // One the league had and that has started since leaves it (#2818).
          const { started } = splitByStart(league.competitions, new Date().toISOString());
          const competitions = pick(competitionIds.filter((c) => !started.some((s) => s.id === c)));
          if (!competitions || !seasonFormat(players, competitions.length)) {
            return "competitions_refused";
          }
          league.competitions = competitions;
          league.mercato.target = players;
          return "set";
        },
        async setMercato(id, settings) {
          const league = own(id);
          if (typeof league === "string") return league;
          league.rules.rounds = mercatoRounds(
            settings.rounds,
            automaticRounds(
              league.mercato.roundMode,
              league.rules.rounds,
              rules.current.rules.rounds,
            ),
          );
          league.mercato = {
            ...league.mercato,
            startsAt: settings.startsAt,
            roundMode: settings.rounds.mode,
          };
          return "set";
        },
        async launchMercato(id) {
          const league = own(id);
          if (typeof league === "string") return league;
          if (league.members.length !== league.mercato.target) return "players_missing";
          const now = new Date().toISOString();
          if (!seasonFits(view(league), now)) return "competitions_missing";
          league.mercato.legs = plannedFormat(view(league), now)!.legs;
          league.mercato.openedAt = now;
          return "launched";
        },
        async leave(id) {
          const league = leagues.find((l) => l.id === id);
          const at = league?.members.findIndex((m) => m.userId === player.userId) ?? -1;
          if (!league || at < 0) return "left";
          if (league.ownerId === player.userId) return "owner";
          if (isOpen(league)) return "mercato_open";
          league.members.splice(at, 1);
          return "left";
        },
        async remove(id) {
          const at = leagues.findIndex((l) => l.id === id);
          if (at < 0) return "deleted";
          const league = leagues[at]!;
          if (league.ownerId !== player.userId) return "not_owner";
          if (isOpen(league)) return "mercato_open";
          leagues.splice(at, 1);
          return "deleted";
        },
      };
    },
  };
}
