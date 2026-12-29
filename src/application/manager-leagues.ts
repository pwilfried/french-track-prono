import { isBannedName } from "@/domain/banned-names";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import { normalizeInviteCode, validateLeagueName } from "@/domain/league";
import type { PickableCompetition } from "@/domain/season-picker";
import {
  canLaunchMercato,
  hasEnoughCompetitions,
  isManagerPlayerCount,
  firstRoundEnd,
  seasonCompetitions,
  seasonFormat,
  splitByStart,
  type MercatoLaunch,
  type RoundMode,
  type SeasonFormat,
  type SeasonLegs,
} from "@/domain/manager-league";
import { checkJokerCards } from "@/domain/league-joker-choice";
import { MANAGER_JOKERS, type ManagerJoker } from "@/domain/manager-jokers";
import { isRoundHours } from "@/domain/manager-round";
import type { ManagerRules } from "@/domain/manager-rules";

import { UseCaseError } from "./errors";

/** A French Track Manager league, as its participants see it. */
export type ManagerLeague = {
  id: string;
  name: string;
  isPublic: boolean;
  inviteCode: string;
  ownerId: string;
  memberCount: number;
  /** The players the league waits for, as its creator chose (#2100). */
  target: number;
};

/** A competition of a season, with what the picker groups and filters by (#663). */
export type SeasonCompetition = PickableCompetition;

export type ManagerParticipant = { userId: string; pseudo: string; outfit: Outfit };

/** A side of the season: a participant, or the place of a player who left, without a pseudo (#2954). */
export type SeasonPlayer = Omit<ManagerParticipant, "pseudo"> & { pseudo: string | null };

/** Who is who in a season: a user no longer among the participants of the league has left it. */
export function participantLookup(participants: readonly ManagerParticipant[]) {
  const byId = new Map(participants.map((p) => [p.userId, p]));
  return (userId: string): SeasonPlayer =>
    byId.get(userId) ?? { userId, pseudo: null, outfit: DEFAULT_OUTFIT };
}

/**
 * The mercato of a league, as its creator set it (#619): the players it waits for (chosen by its
 * creator, #2100), when it opens by itself (ISO, null: only when launched), when it
 * opened and closed, and whether its rounds follow French Track rules. The durations are in
 * `rules.rounds`. `closedRounds` holds the real closes of its closed rounds, in order: a round
 * closes early once every participant has finished it (#1084).
 */
export type ManagerMercato = {
  target: number;
  startsAt: string | null;
  openedAt: string | null;
  /** When the mercato closed (ISO, null: not yet), its rounds over or its participants done (#1089). */
  closedAt: string | null;
  roundMode: RoundMode["mode"];
  closedRounds: string[];
  /** The format frozen at the opening of the mercato (#2100); null before. */
  legs: SeasonLegs | null;
  /** The teams of the participants gone since the opening: the season is played with them (#2955). */
  emptyTeams: number;
};

export type MercatoSettings = { startsAt: string | null; rounds: RoundMode };

/**
 * A league with the rules it copied at its creation, its competitions (first one first) and its
 * participants, first joined first.
 */
export type ManagerLeagueFile = ManagerLeague & {
  rules: ManagerRules;
  mercato: ManagerMercato;
  competitions: SeasonCompetition[];
  participants: ManagerParticipant[];
};

/**
 * A public league the player can still join, with the format it would play (#2100): null while
 * it has too few competitions.
 */
export type PublicManagerLeague = {
  id: string;
  name: string;
  memberCount: number;
  target: number;
  season: SeasonFormat | null;
};

/** Whether an invite code still lets a player in (#781): the database answers, members or not. */
export type InviteStatus = "open" | "full" | "mercato_open" | "unknown";

/** What the invite link tells before joining (#781, #2100): the status, and the format. */
/** `jokers`: the jokers of the league behind the code, told before joining (#2212). */
export type ManagerInvite = {
  status: InviteStatus;
  season: SeasonFormat | null;
  jokers?: ManagerJoker[];
};

export type JoinOutcome =
  | { outcome: "joined"; leagueId: string }
  | { outcome: "unknown" | "full" | "too_many" | "mercato_open" };

/** Port: the Manager leagues of the signed-in player. Real adapter = Supabase, fake = in memory. */
export interface ManagerLeagueRepository {
  /** The competitions a league can be created with: eligible, not started, first one first. */
  availableCompetitions(): Promise<SeasonCompetition[]>;
  /**
   * The database checks the players (4, 6, 8 or 10) and the competitions again: available, at
   * least N − 1. `jokers`: the 5 of a private league (null: the proposed selection); a public
   * league always gets the active cards of its fixed set (#2212). The database refuses a joker
   * turned off (« jokers_refused »).
   */
  create(
    name: string,
    isPublic: boolean,
    competitionIds: string[],
    players: number,
    jokers?: string[] | null,
  ): Promise<
    { id: string } | "banned" | "competitions_refused" | "players_refused" | "jokers_refused"
  >;
  /** With a code; joining a league twice simply answers it. */
  join(code: string): Promise<JoinOutcome>;
  joinPublic(id: string): Promise<JoinOutcome>;
  /** An unknown code counts as a wrong code, as when joining; a participant reads « open ». */
  inviteStatus(code: string): Promise<ManagerInvite>;
  listPublic(): Promise<PublicManagerLeague[]>;
  listMine(): Promise<ManagerLeague[]>;
  /** Null for a league the player is not in. */
  find(id: string): Promise<ManagerLeagueFile | null>;
  /**
   * The creator only, while the mercato is not open: the players and the competitions. The
   * database checks them again: never fewer players than already in, at least N − 1 available
   * competitions.
   */
  setCompetitions(
    id: string,
    competitionIds: string[],
    players: number,
  ): Promise<"set" | "not_owner" | "mercato_open" | "competitions_refused" | "players_refused">;
  /** The creator only, while the mercato is not open. */
  setMercato(id: string, settings: MercatoSettings): Promise<"set" | "not_owner" | "mercato_open">;
  /**
   * The creator only, once the target is reached and enough competitions start at least 1 hour
   * after the planned end of the mercato: round 1 opens.
   */
  launchMercato(
    id: string,
  ): Promise<
    "launched" | "not_owner" | "mercato_open" | "players_missing" | "competitions_missing"
  >;
  /**
   * The player leaves the league while its mercato is not open (#1983): their place frees up,
   * their drafts go. Not the creator (they delete it, #1985). Leaving twice simply answers « left ».
   */
  leave(id: string): Promise<"left" | "owner" | "mercato_open">;
  /**
   * The creator deletes the league while its mercato is not open (#1985): everything of it goes,
   * the other participants are told. Deleting a league already gone answers « deleted ».
   */
  remove(id: string): Promise<"deleted" | "not_owner" | "mercato_open">;
  /**
   * The creator of a private league changes its 5 jokers while the mercato is not open (#2212); the
   * save, even unchanged, stops offering the jokers turned on before it. « frozen »: the mercato is
   * open, or the league is public. The database refuses a joker turned off (« jokers_refused »).
   */
  setJokers(
    id: string,
    jokers: ManagerJoker[],
  ): Promise<"set" | "not_owner" | "frozen" | "jokers_refused">;
  /**
   * The jokers the admin turned on since the creator last saved, that the league does not have:
   * for the creator of a private league whose mercato is not open; anyone else, none (#2212).
   */
  newJokers(id: string): Promise<ManagerJoker[]>;
}

type Ports = { managerLeagues: ManagerLeagueRepository };
type OwnerPorts = Ports & { userId: string };

/** The competitions a creator chooses from: eligible, not started, first one first (#644, #2818). */
export function listSeasonCompetitions(ports: Ports) {
  return { execute: () => ports.managerLeagues.availableCompetitions() };
}

/** The players chosen: 4, 6, 8 or 10. */
function chosenPlayers(players: number): number {
  if (!isManagerPlayerCount(players)) throw new UseCaseError("MANAGER_PLAYERS_INVALID");
  return players;
}

/** The competitions chosen, each once; at least N − 1 of them for `players` (#2100). */
function chosenCompetitions(ids: readonly string[], players: number): string[] {
  const unique = [...new Set(ids.filter((id) => id !== ""))];
  if (!seasonFormat(players, unique.length)) throw new UseCaseError("MANAGER_COMPETITIONS_TOO_FEW");
  return unique;
}

/**
 * Any player creates a league and is its admin; every name is moderated, public or not. They
 * choose its number of players (4, 6, 8 or 10), then its competitions, at least N − 1: the format
 * follows (#2100). The creator of a private league picks its 5 jokers, the proposed selection
 * untouched; a public league gets its fixed set, whatever is sent (#2212).
 */
export function createManagerLeague(ports: Ports) {
  return {
    async execute(input: {
      name: string;
      isPublic: boolean;
      players: number;
      competitionIds: string[];
      jokers?: readonly string[];
    }): Promise<{ id: string }> {
      const name = validateLeagueName(input.name);
      if (!name.ok) throw new UseCaseError(name.code);
      if (isBannedName(name.name)) throw new UseCaseError("LEAGUE_NAME_BANNED");
      let jokers: ManagerJoker[] | null = null;
      if (!input.isPublic && input.jokers) {
        const choice = checkJokerCards(input.jokers, MANAGER_JOKERS);
        if (!choice.ok) throw new UseCaseError(choice.code);
        jokers = choice.jokers;
      }
      const players = chosenPlayers(input.players);
      const competitions = chosenCompetitions(input.competitionIds, players);
      const created = await ports.managerLeagues.create(
        name.name,
        input.isPublic,
        competitions,
        players,
        jokers,
      );
      if (created === "banned") throw new UseCaseError("LEAGUE_NAME_BANNED");
      if (created === "jokers_refused") throw new UseCaseError("LEAGUE_JOKERS_INVALID");
      if (created === "players_refused") throw new UseCaseError("MANAGER_PLAYERS_INVALID");
      if (created === "competitions_refused") {
        throw new UseCaseError("MANAGER_COMPETITIONS_REFUSED");
      }
      return created;
    },
  };
}

export function listMyManagerLeagues(ports: Ports) {
  return {
    async execute(): Promise<ManagerLeague[]> {
      const leagues = await ports.managerLeagues.listMine();
      return [...leagues].sort((a, b) =>
        a.name.localeCompare(b.name, "fr", { sensitivity: "base" }),
      );
    },
  };
}

export function getManagerLeague(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<ManagerLeagueFile> {
      const league = await ports.managerLeagues.find(input.id);
      if (!league) throw new UseCaseError("LEAGUE_NOT_FOUND");
      return league;
    },
  };
}

function joined(result: JoinOutcome, unknown: "LEAGUE_CODE_UNKNOWN" | "LEAGUE_NOT_FOUND"): string {
  if (result.outcome === "joined") return result.leagueId;
  if (result.outcome === "full") throw new UseCaseError("MANAGER_LEAGUE_FULL");
  if (result.outcome === "too_many") throw new UseCaseError("LEAGUE_TOO_MANY_ATTEMPTS");
  if (result.outcome === "mercato_open") throw new UseCaseError("MERCATO_OPEN");
  throw new UseCaseError(unknown);
}

/** A private (or public) league joined with its code, until it is full or its mercato opens. */
export function joinManagerLeague(ports: Ports) {
  return {
    async execute(input: { code: string }): Promise<string> {
      const code = normalizeInviteCode(input.code);
      if (!code) throw new UseCaseError("LEAGUE_CODE_UNKNOWN");
      return joined(await ports.managerLeagues.join(code), "LEAGUE_CODE_UNKNOWN");
    },
  };
}

/** A public league joined in one tap while places are left. */
export function joinPublicManagerLeague(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<string> {
      return joined(await ports.managerLeagues.joinPublic(input.id), "LEAGUE_NOT_FOUND");
    },
  };
}

/**
 * What the invite link says before the player taps (#781): a league whose mercato is open or that
 * is full shows why instead of the button.
 */
export function checkManagerInvite(ports: Ports) {
  return {
    async execute(input: { code: string }): Promise<ManagerInvite> {
      const code = normalizeInviteCode(input.code);
      return code ? ports.managerLeagues.inviteStatus(code) : { status: "unknown", season: null };
    },
  };
}

export function listPublicManagerLeagues(ports: Ports) {
  return { execute: () => ports.managerLeagues.listPublic() };
}

/** The creator changes the 5 jokers of a private league, until the mercato opens (#2212). */
export function changeManagerLeagueJokers(ports: Ports) {
  return {
    async execute(input: { leagueId: string; jokers: readonly string[] }): Promise<void> {
      const choice = checkJokerCards(input.jokers, MANAGER_JOKERS);
      if (!choice.ok) throw new UseCaseError(choice.code);
      const outcome = await ports.managerLeagues.setJokers(input.leagueId, choice.jokers);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "frozen") throw new UseCaseError("MANAGER_JOKERS_FROZEN");
      if (outcome === "jokers_refused") throw new UseCaseError("LEAGUE_JOKERS_INVALID");
    },
  };
}

/** The jokers turned on since, offered to the creator of a league not started (#2212). */
export function listManagerNewJokers(ports: Ports) {
  return {
    execute: (input: { leagueId: string }) => ports.managerLeagues.newJokers(input.leagueId),
  };
}

/** What the launch rules read of a league. */
export const mercatoLaunch = (league: ManagerLeagueFile): MercatoLaunch => ({
  target: league.mercato.target,
  members: league.memberCount,
  openedAt: league.mercato.openedAt,
  startsAt: league.mercato.startsAt,
});

/** The league of the creator, its mercato not open yet. */
async function ownLeagueBeforeMercato(ports: OwnerPorts, id: string): Promise<ManagerLeagueFile> {
  const league = await ports.managerLeagues.find(id);
  if (!league) throw new UseCaseError("LEAGUE_NOT_FOUND");
  if (league.ownerId !== ports.userId) throw new UseCaseError("NOT_LEAGUE_OWNER");
  if (league.mercato.openedAt !== null) throw new UseCaseError("MERCATO_OPEN");
  return league;
}

function refused(
  outcome:
    | "not_owner"
    | "mercato_open"
    | "competitions_refused"
    | "players_refused"
    | "players_missing"
    | "competitions_missing",
) {
  if (outcome === "not_owner") return new UseCaseError("NOT_LEAGUE_OWNER");
  if (outcome === "players_refused") return new UseCaseError("MANAGER_COMPETITIONS_UNDER_PLAYERS");
  if (outcome === "mercato_open") return new UseCaseError("MERCATO_OPEN");
  if (outcome === "competitions_refused") return new UseCaseError("MANAGER_COMPETITIONS_REFUSED");
  if (outcome === "competitions_missing") return new UseCaseError("MERCATO_COMPETITIONS_MISSING");
  return new UseCaseError("MERCATO_PLAYERS_MISSING");
}

/**
 * The creator changes the number of players and the competitions while the mercato has not
 * started (#2100): never fewer players than already in, at least N − 1 competitions.
 * A competition of the league that has started since leaves it (#2818). Tells
 * whether the league went from a home-and-away to a single round, so the creator sees why.
 */
export function setManagerCompetitions(ports: OwnerPorts) {
  return {
    async execute(input: {
      id: string;
      players: number;
      competitionIds: string[];
      now: string;
    }): Promise<{ toSingleRound: boolean }> {
      const league = await ownLeagueBeforeMercato(ports, input.id);
      const players = chosenPlayers(input.players);
      if (players < league.memberCount) {
        throw new UseCaseError("MANAGER_COMPETITIONS_UNDER_PLAYERS");
      }
      const started = new Set(
        splitByStart(league.competitions, input.now).started.map((c) => c.id),
      );
      const competitions = chosenCompetitions(
        input.competitionIds.filter((id) => !started.has(id)),
        players,
      );
      const before = plannedFormat(league, input.now);
      const outcome = await ports.managerLeagues.setCompetitions(input.id, competitions, players);
      if (outcome !== "set") throw refused(outcome);
      const after = await ports.managerLeagues.find(input.id);
      return {
        toSingleRound: before?.legs === 2 && !!after && plannedFormat(after, input.now)?.legs === 1,
      };
    },
  };
}

/**
 * The creator sets the mercato (#619): when it opens by itself; rounds as French Track rules or
 * 12 to 72 hours.
 */
export function setManagerMercato(ports: OwnerPorts) {
  return {
    async execute(input: { id: string } & MercatoSettings): Promise<void> {
      await ownLeagueBeforeMercato(ports, input.id);
      const { rounds } = input;
      if (
        rounds.mode === "custom" &&
        !(isRoundHours(rounds.firstHours) && isRoundHours(rounds.nextHours))
      ) {
        throw new UseCaseError("MERCATO_ROUNDS_INVALID");
      }
      if (input.startsAt !== null && Number.isNaN(Date.parse(input.startsAt))) {
        throw new UseCaseError("DATE_INVALID");
      }
      const outcome = await ports.managerLeagues.setMercato(input.id, {
        startsAt: input.startsAt,
        rounds,
      });
      if (outcome !== "set") throw refused(outcome);
    },
  };
}

/**
 * How many competitions the season would count if the mercato opened at `start`: those whose
 * first event is at least 1 hour after its first round (#644, #1166).
 */
const countedCompetitions = (league: ManagerLeagueFile, start: string) =>
  seasonCompetitions(league.competitions, firstRoundEnd(start, league.rules.rounds)).length;

/** Whether a mercato opening at `start` leaves the league enough competitions (#644). */
export const seasonFits = (league: ManagerLeagueFile, start: string) =>
  hasEnoughCompetitions(league.mercato.target, countedCompetitions(league, start));

/**
 * How many competitions the season of the league counts (#2100): once the mercato is open, from
 * its opening; before, if it opened as planned (at its time, else `now`).
 */
export function plannedCompetitions(league: ManagerLeagueFile, now: string): number {
  const { openedAt, startsAt } = league.mercato;
  const start =
    openedAt ?? (startsAt !== null && Date.parse(startsAt) > Date.parse(now) ? startsAt : now);
  return countedCompetitions(league, start);
}

/**
 * The format of the league (#2100): once the mercato is open, the one frozen then; before, the
 * one it would play over plannedCompetitions(). Null while the competitions are too few. The
 * database tells the same in private.manager_planned_legs().
 */
export function plannedFormat(league: ManagerLeagueFile, now: string): SeasonFormat | null {
  const { target, legs } = league.mercato;
  const counted = plannedCompetitions(league, now);
  const format = seasonFormat(target, counted);
  if (legs === null || !format) return format;
  const duelDays = legs * (target - 1);
  return { players: target, legs, duelDays, bonusDays: Math.max(0, counted - duelDays) };
}

/**
 * The creator launches the mercato now, once every player it waits for is in and enough
 * competitions start after its first round: round 1 opens.
 */
export function launchManagerMercato(ports: OwnerPorts) {
  return {
    async execute(input: { id: string; now: string }): Promise<void> {
      const league = await ownLeagueBeforeMercato(ports, input.id);
      if (!canLaunchMercato(mercatoLaunch(league), true)) {
        throw new UseCaseError("MERCATO_PLAYERS_MISSING");
      }
      if (!seasonFits(league, input.now)) throw new UseCaseError("MERCATO_COMPETITIONS_MISSING");
      const outcome = await ports.managerLeagues.launchMercato(input.id);
      if (outcome !== "launched") throw refused(outcome);
    },
  };
}

/**
 * A participant leaves a league before its mercato (#1983): they may come back with the code (or
 * in one tap if it is public) while a place is left. Once the mercato is open, they get replaced
 * instead (#1984); the creator deletes the league (#1985).
 */
export function leaveManagerLeague(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<void> {
      const outcome = await ports.managerLeagues.leave(input.id);
      if (outcome === "owner") throw new UseCaseError("MANAGER_OWNER_CANNOT_LEAVE");
      if (outcome === "mercato_open") throw new UseCaseError("MANAGER_LEAVE_MERCATO_OPEN");
    },
  };
}

/**
 * The creator deletes a league before its mercato (#1985): it leaves the lists of its
 * participants, who are told, and its code no longer works. Once the mercato is open, it stays.
 */
export function deleteManagerLeague(ports: Ports) {
  return {
    async execute(input: { id: string }): Promise<void> {
      const outcome = await ports.managerLeagues.remove(input.id);
      if (outcome === "not_owner") throw new UseCaseError("NOT_LEAGUE_OWNER");
      if (outcome === "mercato_open") throw new UseCaseError("MANAGER_DELETE_MERCATO_OPEN");
    },
  };
}
