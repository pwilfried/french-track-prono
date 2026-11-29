import { currentRound, roundEndsAt, roundHours, type RoundRules } from "./manager-round";

/**
 * A French Track Manager league plays a home-and-away championship (#644): with N players, each
 * meets the others twice, 2 × (N − 1) matchdays, one competition each. The creator chooses the
 * competitions (at least 6, none finished); the players follow, exactly: the largest even N from 4
 * to 10 whose home-and-away fits. The competitions left over, at the end, are bonus matchdays
 * (Manager points only, no duel). The database does the same in private.manager_player_count().
 */
export const MIN_SEASON_COMPETITIONS = 6;
/** The player counts a league can reach: 4 with the minimum of 6 competitions, 10 at most. */
export const MANAGER_LEAGUE_MIN = 4;
export const MANAGER_LEAGUE_MAX = 10;

/** The matchdays of a home-and-away championship of `players`. */
const duelDaysOf = (players: number) => 2 * (players - 1);

export type SeasonFormat = { players: number; duelDays: number; bonusDays: number };

/** The players and matchdays of `competitions`, or null under 6 competitions. */
export function seasonFormat(competitions: number): SeasonFormat | null {
  if (!Number.isInteger(competitions) || competitions < MIN_SEASON_COMPETITIONS) return null;
  const fitting = Math.floor(competitions / 2) + 1;
  const players = Math.min(MANAGER_LEAGUE_MAX, fitting - (fitting % 2));
  const duelDays = duelDaysOf(players);
  return { players, duelDays, bonusDays: competitions - duelDays };
}

/** Competitions the creator may keep: at least 6, never fewer players than already in. */
export const fitsMembers = (competitions: number, members: number) =>
  (seasonFormat(competitions)?.players ?? 0) >= members;

/** The round durations a creator may choose, in hours; 6 h for a short mercato (#1166). */
export const ROUND_HOUR_CHOICES = [6, 12, 24, 48, 72] as const;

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

/** Whether `counted` competitions hold the home-and-away of `players`. */
export const hasEnoughCompetitions = (players: number, counted: number) =>
  counted >= duelDaysOf(players);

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

/** At its chosen time, the mercato opens by itself if and only if the players are all in. */
export const opensAutomatically = (league: MercatoLaunch, now: string) =>
  league.openedAt === null &&
  league.startsAt !== null &&
  Date.parse(league.startsAt) <= Date.parse(now) &&
  league.members === league.target;

/** How long the rounds last: as French Track rules (set by its admin), or as the creator chose. */
export type RoundMode =
  { mode: "auto" } | { mode: "custom"; firstHours: number; nextHours: number };

export const isRoundHours = (h: number) => (ROUND_HOUR_CHOICES as readonly number[]).includes(h);

/** The rounds of a league: the French Track ones, or the first one then the next ones as chosen. */
export function mercatoRounds(mode: RoundMode, frenchTrack: RoundRules): RoundRules {
  if (mode.mode === "auto") return { ...frenchTrack };
  return { firstHours: mode.firstHours, longRounds: 1, nextHours: mode.nextHours };
}

/**
 * The participant who joined last, first joined first in the list: the catalogue before the
 * mercato says « X vient de rejoindre la ligue » (#620). Nobody while the creator is alone.
 */
export const newestArrival = <P>(participants: readonly P[]): P | null =>
  participants.length > 1 ? participants[participants.length - 1]! : null;

/**
 * How to land exactly (#663), under the picker: the competitions missing under 6, else the format,
 * how many more for 2 more players (none at the cap of 10) and how many to remove for a
 * home-and-away without bonus (the bonus matchdays, 0 when it fits exactly).
 */
export type SeasonAdvice =
  | { kind: "too-few"; missing: number }
  | {
      kind: "format";
      format: SeasonFormat;
      next: { players: number; missing: number } | null;
      trim: number;
    };

export function seasonAdvice(competitions: number): SeasonAdvice {
  const format = seasonFormat(competitions);
  if (!format) {
    return { kind: "too-few", missing: MIN_SEASON_COMPETITIONS - Math.max(0, competitions) };
  }
  const players = format.players + 2;
  const next =
    players > MANAGER_LEAGUE_MAX ? null : { players, missing: duelDaysOf(players) - competitions };
  return { kind: "format", format, next, trim: format.bonusDays };
}
