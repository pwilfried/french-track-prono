import { currentRound, roundEndsAt, roundHours, type RoundRules } from "./manager-round";
import { seasonRounds } from "./manager-schedule";

/**
 * A French Track Manager league (#2100, replaces the rule of #644): the creator chooses the number
 * of players, 4, 6, 8 or 10, then the competitions, one per matchday. The app chooses the format:
 * with N players and J matchdays, a home-and-away (each meets the others twice, 2 × (N − 1)
 * matchdays) once J ≥ 2 × (N − 1), else a single round (N − 1 matchdays) once J ≥ N − 1; under
 * N − 1, no launch. The matchdays left over, at the end, are bonus matchdays (Manager points only,
 * no duel). The format is frozen at the launch of the mercato. The database does the same in
 * private.manager_season_legs().
 */
export const MANAGER_PLAYER_CHOICES = [4, 6, 8, 10] as const;

export const isManagerPlayerCount = (players: number) =>
  (MANAGER_PLAYER_CHOICES as readonly number[]).includes(players);

/** 1: a single round; 2: a home-and-away. */
export type SeasonLegs = 1 | 2;

export type SeasonFormat = {
  players: number;
  legs: SeasonLegs;
  duelDays: number;
  bonusDays: number;
};

/** The format of `players` over `competitions` matchdays, or null when the season cannot start. */
export function seasonFormat(players: number, competitions: number): SeasonFormat | null {
  if (!isManagerPlayerCount(players) || !Number.isInteger(competitions)) return null;
  if (competitions < seasonRounds(players, 1)) return null;
  const legs: SeasonLegs = competitions >= seasonRounds(players, 2) ? 2 : 1;
  const duelDays = seasonRounds(players, legs);
  return { players, legs, duelDays, bonusDays: competitions - duelDays };
}

/** A competition counts only if the mercato ends at least 1 hour before its first event. */
const SEASON_MARGIN_MS = 3_600_000;

/**
 * When the first round of a mercato opening at `start` ends (ISO): a mercato lasts at least that
 * long, so the season counts the competitions starting at least 1 hour after it (#644, #1166).
 */
export const firstRoundEnd = (start: string, rounds: RoundRules) => roundEndsAt(start, rounds, 1);

/**
 * The deadline of a mercato opening at `start` (#1166): the start of the season, 1 hour before
 * the first event of its first competition (seasonCompetitions after the first round). Null when
 * no competition comes after the first round. Same rule as private.manager_mercato_deadline().
 */
export function mercatoDeadline<C extends { firstEventAt: string }>(
  competitions: readonly C[],
  start: string,
  rounds: RoundRules,
): string | null {
  const first = seasonCompetitions(competitions, firstRoundEnd(start, rounds))[0];
  return first ? new Date(Date.parse(first.firstEventAt) - SEASON_MARGIN_MS).toISOString() : null;
}

/** Where a mercato stands at `now` (#925): not open yet, in round N until `endsAt`, or over. */
export type MercatoStatus =
  { phase: "waiting" } | { phase: "round"; round: number; endsAt: string } | { phase: "over" };

/** The round under way: the first that has not ended, stopped at the deadline. */
function openRound(
  start: string,
  rounds: RoundRules,
  now: string,
  closed: readonly string[],
  deadline: string | null,
) {
  const current = currentRound(start, rounds, now, closed);
  return deadline !== null && Date.parse(deadline) < Date.parse(current.endsAt)
    ? { ...current, endsAt: deadline }
    : current;
}

/**
 * The status of a mercato opened at `openedAt` (null: not yet): rounds follow each other with no
 * limit (#1166) until it closes (`closedAt`) or its deadline; the last round stops at the deadline.
 * `closed` holds the real closes of the rounds already closed, in order (#1084).
 */
export function mercatoStatus(mercato: {
  openedAt: string | null;
  closedAt: string | null;
  rounds: RoundRules;
  now: string;
  closed?: readonly string[];
  deadline: string | null;
}): MercatoStatus {
  const { openedAt, deadline, now } = mercato;
  if (openedAt === null) return { phase: "waiting" };
  if (mercato.closedAt !== null || (deadline !== null && Date.parse(deadline) <= Date.parse(now))) {
    return { phase: "over" };
  }
  return {
    phase: "round",
    ...openRound(openedAt, mercato.rounds, now, mercato.closed ?? [], deadline),
  };
}

export type CalendarRound = {
  round: number;
  hours: number;
  endsAt: string;
  state: "past" | "current" | "upcoming";
};

/**
 * The rounds of a mercato starting at `start` (#925, #1166): before it is `open`, its first round,
 * upcoming; then the rounds closed (their real closes, `closed`, in order, #1084) and the round
 * under way, stopped at the deadline; once it is `over`, the rounds closed only.
 */
export function mercatoCalendar(mercato: {
  start: string;
  rounds: RoundRules;
  now: string;
  open: boolean;
  over: boolean;
  closed?: readonly string[];
  deadline: string | null;
}): CalendarRound[] {
  const { start, rounds } = mercato;
  const closed = mercato.closed ?? [];
  if (!mercato.open) {
    return [
      {
        round: 1,
        hours: roundHours(rounds, 1),
        endsAt: firstRoundEnd(start, rounds),
        state: "upcoming",
      },
    ];
  }
  const current = openRound(start, rounds, mercato.now, closed, mercato.deadline);
  const played = mercato.over ? closed.length : current.round - 1;
  return Array.from({ length: mercato.over ? played : current.round }, (_, i) => {
    const round = i + 1;
    return {
      round,
      hours: roundHours(rounds, round),
      endsAt: round === current.round ? current.endsAt : roundEndsAt(start, rounds, round, closed),
      state: round <= played ? "past" : "current",
    };
  });
}

/** The competitions the season counts for a mercato ending at `mercatoEndsAt`, first one first. */
export function seasonCompetitions<C extends { firstEventAt: string }>(
  competitions: readonly C[],
  mercatoEndsAt: string,
): C[] {
  const end = Date.parse(mercatoEndsAt);
  return [...competitions]
    .filter((c) => Date.parse(c.firstEventAt) - end >= SEASON_MARGIN_MS)
    .sort((a, b) => Date.parse(a.firstEventAt) - Date.parse(b.firstEventAt));
}

/**
 * The competitions already started at `now`, and those still to come (#2818): a league is created
 * on the latter only, whatever the status of the others.
 */
export function splitByStart<C extends { firstEventAt: string }>(
  competitions: readonly C[],
  now: string,
): { started: C[]; coming: C[] } {
  const isComing = (c: C) => Date.parse(c.firstEventAt) > Date.parse(now);
  return {
    started: competitions.filter((c) => !isComing(c)),
    coming: competitions.filter(isComing),
  };
}

/** The first competition the mercato misses, if any, and the one the season starts with. */
export function seasonStart<C extends { firstEventAt: string }>(
  competitions: readonly C[],
  mercatoEndsAt: string,
): { missed: C | null; first: C | null } {
  const counted = seasonCompetitions(competitions, mercatoEndsAt);
  const missed = [...competitions]
    .filter((c) => !counted.includes(c))
    .sort((a, b) => Date.parse(a.firstEventAt) - Date.parse(b.firstEventAt))[0];
  return { missed: missed ?? null, first: counted[0] ?? null };
}

/** Whether `counted` competitions hold at least a single round of `players`. */
export const hasEnoughCompetitions = (players: number, counted: number) =>
  seasonFormat(players, counted) !== null;

/** What the launch of a mercato reads: the target, the players in, and its times (ISO). */
export type MercatoLaunch = {
  target: number;
  members: number;
  openedAt: string | null;
  startsAt: string | null;
};

/** How many players the league still waits for. */
export const playersAwaited = (league: MercatoLaunch) =>
  Math.max(0, league.target - league.members);

/** The creator launches the mercato now, once the players are all in; only once. */
export const canLaunchMercato = (league: MercatoLaunch, isOwner: boolean) =>
  isOwner && league.openedAt === null && league.members === league.target;

/** How long the rounds last: as French Track rules (set by its admin), or as the creator chose. */
export type RoundMode =
  { mode: "auto" } | { mode: "custom"; firstHours: number; nextHours: number };

/** The rounds of a league: the automatic ones, or the first one then the next ones as chosen. */
export function mercatoRounds(mode: RoundMode, automatic: RoundRules): RoundRules {
  if (mode.mode === "auto") return { ...automatic };
  return { firstHours: mode.firstHours, longRounds: 1, nextHours: mode.nextHours };
}

/**
 * The rounds « Automatique » gives a league (#2627): a league already automatic keeps those it
 * was created with, one with custom rounds would take the French Track ones in force. Same rule
 * as set_manager_mercato().
 */
export const automaticRounds = (
  mode: RoundMode["mode"],
  league: RoundRules,
  frenchTrack: RoundRules,
): RoundRules => (mode === "auto" ? league : frenchTrack);

/**
 * The participant who joined last, first joined first in the list: the catalogue before the
 * mercato says « X vient de rejoindre la ligue » (#620). Nobody while the creator is alone.
 */
export const newestArrival = <P>(participants: readonly P[]): P | null =>
  participants.length > 1 ? participants[participants.length - 1]! : null;

/**
 * What the creator reads under the picker (#2100): the competitions missing for a single round,
 * else the format and how many more make a home-and-away (null once it is one).
 */
export type SeasonAdvice =
  | { kind: "too-few"; missing: number }
  | { kind: "format"; format: SeasonFormat; toHomeAndAway: number | null };

export function seasonAdvice(players: number, competitions: number): SeasonAdvice {
  const format = seasonFormat(players, competitions);
  if (!format) {
    return {
      kind: "too-few",
      missing: Math.max(0, seasonRounds(players, 1) - Math.max(0, competitions)),
    };
  }
  return {
    kind: "format",
    format,
    toHomeAndAway: format.legs === 2 ? null : seasonRounds(players, 2) - competitions,
  };
}
