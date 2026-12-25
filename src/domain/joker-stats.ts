/**
 * The figures of a joker over the current season (#1312), computed by the database
 * (`admin_joker_stats`) for the admin only.
 */
export type JokerStats = {
  joker: string;
  /** The open leagues that have it. */
  leagues: number;
  /** The leagues not started without it: their creator is told once it is turned on. */
  told: number;
  /** The other open leagues of the game: nothing changes there. */
  others: number;
  /** The cards played, once their event is locked. */
  played: number;
  /** The open leagues it was played in. */
  playedLeagues: number;
  /** The cards played whose points exist. */
  measured: number;
  /** What it changed on average, negative for a joker that hits somebody else; null: nothing yet. */
  points: number | null;
  /** The measured cards that paid: points added, or taken from the target. */
  winners: number;
};

/** The jokers that show something or swap an athlete: no effect on the points. */
const WITHOUT_POINTS: readonly string[] = ["spy", "scout", "express_transfer"];
export const movesPoints = (joker: string) => !WITHOUT_POINTS.includes(joker);

/** The jokers whose points are what somebody else lost. */
const ON_OTHERS: readonly string[] = ["sabotage", "false_start"];
export const hitsOthers = (joker: string) => ON_OTHERS.includes(joker);

/** The share of the measured cards that paid, in percent; null while nothing is measured. */
export function winnerShare(stats: JokerStats): number | null {
  return stats.measured === 0 ? null : Math.round((100 * stats.winners) / stats.measured);
}

/** Below this share of its leagues, a joker is rarely played… */
const RARE_SHARE = 0.1;
/** …unless too few leagues have it to tell. */
const RARE_MIN_LEAGUES = 10;

/** The share of the leagues with the joker where it was played, from 0 to 1. */
export const playedShare = (stats: JokerStats) =>
  stats.leagues === 0 ? 0 : stats.playedLeagues / stats.leagues;

/**
 * True for a joker the leagues have but hardly play, while another joker of the game is played
 * twice as much or more: at the start of a season, nothing is rare yet. Few leagues having it is
 * their creators' choice, never told.
 */
export function rarelyPlayed(stats: JokerStats, all: readonly JokerStats[]): boolean {
  return (
    stats.leagues >= RARE_MIN_LEAGUES &&
    playedShare(stats) < RARE_SHARE &&
    all.some((s) => playedShare(s) >= 2 * RARE_SHARE)
  );
}

/**
 * The joker whose figures to wait for before turning another one on (one at a time, decision of
 * the owner, 23 Dec 2026): the last one turned on, while it has none. An advice, not a rule.
 */
export function jokerToWatch(
  cards: readonly {
    joker: string;
    active: boolean;
    activatedAt?: string | null;
    stats: JokerStats;
  }[],
): string | null {
  const last = cards
    .flatMap((c) => (c.active && c.activatedAt ? [{ ...c, at: Date.parse(c.activatedAt) }] : []))
    .sort((a, b) => b.at - a.at)[0];
  if (!last) return null;
  const seen = movesPoints(last.joker) ? last.stats.measured : last.stats.played;
  return seen === 0 ? last.joker : null;
}
