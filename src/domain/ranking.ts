import { competitionDay } from "./competition";
import type { ScoreReason } from "./scoring";

/** One player's totals over the events counted by a ranking. */
export type PlayerTotals = {
  userId: string;
  pseudo: string;
  points: number;
  perfectPodiums: number;
  winnersFound: number;
};

export type RankedPlayer = PlayerTotals & { rank: number };

/** Adds up the score lines of each player (one line per scored event). */
export function totalsOf(
  lines: { userId: string; points: number; reasons: ScoreReason[] }[],
  pseudoOf: (userId: string) => string,
): PlayerTotals[] {
  const byUser = new Map<string, PlayerTotals>();
  for (const line of lines) {
    const totals = byUser.get(line.userId) ?? {
      userId: line.userId,
      pseudo: pseudoOf(line.userId),
      points: 0,
      perfectPodiums: 0,
      winnersFound: 0,
    };
    totals.points += line.points;
    if (line.reasons.some((r) => r.kind === "perfect_podium")) totals.perfectPodiums += 1;
    if (line.reasons.some((r) => r.kind === "exact" && r.slot === 1)) totals.winnersFound += 1;
    byUser.set(line.userId, totals);
  }
  return [...byUser.values()];
}

const compareScore = (a: PlayerTotals, b: PlayerTotals) =>
  b.points - a.points || b.perfectPodiums - a.perfectPodiums || b.winnersFound - a.winnersFound;

/**
 * Ranking (R9): points, then perfect podiums, then winners found. Players still equal share the
 * same rank (1, 2, 2, 4) and are listed by pseudo; the order the lines arrive in never matters.
 */
export function rankPlayers(players: PlayerTotals[]): RankedPlayer[] {
  const sorted = [...players].sort(
    (a, b) =>
      compareScore(a, b) ||
      a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" }) ||
      (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
  );
  return sorted.map((player, index) => {
    const first = sorted.findIndex((other) => compareScore(other, player) === 0);
    return { ...player, rank: first === index ? index + 1 : first + 1 };
  });
}

/**
 * How many of the first `places` ranks are no longer held by the same players from one ranking to
 * the other (#2376): two players who swap count for 2, a player who drops out of the last one for
 * 1, a tie that breaks for the ranks it touches.
 */
export function placesChanged(
  before: readonly Pick<RankedPlayer, "userId" | "rank">[],
  after: readonly Pick<RankedPlayer, "userId" | "rank">[],
  places: number,
): number {
  const holders = (ranking: typeof before, rank: number) =>
    ranking
      .filter((p) => p.rank === rank)
      .map((p) => p.userId)
      .sort()
      .join();
  return Array.from({ length: places }, (_, i) => i + 1).filter(
    (rank) => holders(before, rank) !== holders(after, rank),
  ).length;
}

/** A score line with its event; an empty `eventStartsAt` is a player without any event yet. */
type DatedLine = {
  userId: string;
  eventStartsAt: string;
  points: number;
  reasons: ScoreReason[];
};

/**
 * Places won (+) or lost (−) by each player since an earlier ranking, the one made of the lines
 * `before` keeps; null for a player who was not ranked in it. The order of the lines never matters.
 */
function movesSince<T extends DatedLine>(
  lines: T[],
  pseudoOf: (userId: string) => string,
  before: (line: T) => boolean,
): Map<string, number | null> {
  const now = rankPlayers(totalsOf(lines, pseudoOf));
  const previous = new Map(
    rankPlayers(totalsOf(lines.filter(before), pseudoOf)).map((p) => [p.userId, p.rank]),
  );
  return new Map(
    now.map((player) => {
      const rank = previous.get(player.userId);
      return [player.userId, rank === undefined ? null : rank - player.rank];
    }),
  );
}

/**
 * Places won (+) or lost (−) by each player since the ranking at the end of the competition day
 * before `today` (#551): every event of the day counts as one move. Null for a player who was not
 * ranked yesterday. A player without any event (a league member at 0) is ranked on both days.
 * The order of the lines never matters.
 */
export function movesSinceYesterday(
  lines: DatedLine[],
  pseudoOf: (userId: string) => string,
  today: string,
): Map<string, number | null> {
  return movesSince(
    lines,
    pseudoOf,
    (l) => !l.eventStartsAt || competitionDay(l.eventStartsAt) < today,
  );
}

/**
 * The competitions the rankings tab offers one by one (#1339): those with finals, the events
 * players predict. A competition without any (a season made for the Manager alone, such as the
 * « Saison Manager … » of the end-to-end tests) can give no point: it gets no chip.
 */
export function rankingCompetitions<T extends { finals: number }>(competitions: T[]): T[] {
  return competitions.filter((c) => c.finals > 0);
}

/**
 * The competitions the previous ranking of the rankings tab counts (#661): the finished ones
 * (ended before `today`), but those ending on the last end day. Null while fewer than two
 * competitions are finished: there is nothing to compare with.
 */
export function previousCompetitionSlugs(
  competitions: { slug: string; endsOn: string }[],
  today: string,
): string[] | null {
  const finished = competitions.filter((c) => c.endsOn < today);
  const last = finished.reduce((max, c) => (c.endsOn > max ? c.endsOn : max), "");
  const previous = finished.filter((c) => c.endsOn < last).map((c) => c.slug);
  return previous.length > 0 ? previous : null;
}

/**
 * Places won (+) or lost (−) by each player since the ranking made of the competitions
 * `previousSlugs` only (#661); null for a new player, who was not ranked in it. A line without a
 * competition (a league member at 0) counts in both rankings.
 */
export function movesSinceCompetitions(
  lines: (DatedLine & { competitionSlug?: string })[],
  pseudoOf: (userId: string) => string,
  previousSlugs: string[],
): Map<string, number | null> {
  const previous = new Set(previousSlugs);
  return movesSince(lines, pseudoOf, (l) => !l.competitionSlug || previous.has(l.competitionSlug));
}

/** Where the player stands, for the « Ta place » card (#661). */
export type Place = {
  rank: number;
  points: number;
  change: number | null;
  /** The player just ahead (strictly better rank) and the points between them; null when first. */
  ahead: { pseudo: string; rank: number; gap: number } | null;
  /** First place only: the points over the best player behind (0 when tied); null otherwise. */
  lead: number | null;
  /** « Top n % »: the rank over the players of the ranking, rounded up, at least 1. */
  topPercent: number;
};

/**
 * The « Ta place » card of a player (#661); null when they are not ranked or have no points.
 * `players`: how many are ranked, when `rows` is only a page around the player (#1854).
 */
export function placeOf(
  rows: (RankedPlayer & { change?: number | null })[],
  userId: string | undefined,
  players = rows.length,
): Place | null {
  const index = rows.findIndex((r) => r.userId === userId);
  const me = rows[index];
  if (!me || me.points === 0) return null;
  const ahead = rows
    .slice(0, index)
    .filter((r) => r.rank < me.rank)
    .at(-1);
  const behind = ahead ? undefined : rows.find((r) => r.rank > me.rank);
  return {
    rank: me.rank,
    points: me.points,
    change: me.change ?? null,
    lead: ahead ? null : behind ? me.points - behind.points : 0,
    ahead: ahead ? { pseudo: ahead.pseudo, rank: ahead.rank, gap: ahead.points - me.points } : null,
    topPercent: Math.max(1, Math.ceil((me.rank / players) * 100)),
  };
}

/** The score lines of one competition day (« Ce soir », #551). */
export function linesOfDay<T extends { eventStartsAt: string }>(lines: T[], day: string): T[] {
  return lines.filter((l) => l.eventStartsAt !== "" && competitionDay(l.eventStartsAt) === day);
}

/**
 * The evening « Ce soir » shows when nothing is scheduled today (#1132): the last competition day,
 * up to `today`, with points (the night up to 6 am belongs to the evening before). Null before any.
 */
export function lastEvening(
  lines: { eventStartsAt: string; points: number }[],
  today: string,
): string | null {
  let last: string | null = null;
  for (const l of lines) {
    if (l.eventStartsAt === "" || l.points <= 0) continue;
    const day = competitionDay(l.eventStartsAt);
    if (day <= today && (last === null || day > last)) last = day;
  }
  return last;
}

/**
 * Places won (+) or lost (−) by each player over the evening `day` (#1132): the ranking up to the
 * end of that day compared with the one before it; later days are left out. Null for a player not
 * ranked before. A line without an event (a league member at 0) counts on both sides.
 */
export function movesOverEvening(
  lines: DatedLine[],
  pseudoOf: (userId: string) => string,
  day: string,
): Map<string, number | null> {
  return movesSinceYesterday(
    lines.filter((l) => !l.eventStartsAt || competitionDay(l.eventStartsAt) <= day),
    pseudoOf,
    day,
  );
}

/** What moved for a player over the last evening of a ranking (#1450). */
export type EveningRecap = {
  /** The last competition day with points, up to today; null before any. */
  day: string | null;
  rank: number;
  points: number;
  /** How many players the ranking has. */
  players: number;
  /** The player's rank before that evening; null without an evening or when not ranked then. */
  rankBefore: number | null;
  /** Players not ahead before the evening and ahead now, the best first, at most three. */
  passedBy: { pseudo: string; rank: number }[];
  /** The two closest players strictly ahead, in the order of the ranking. */
  above: { pseudo: string; rank: number; points: number }[];
  /** Points between the player just ahead and the player; null when first. */
  gap: number | null;
};

const PASSED_BY = 3;
const ABOVE = 2;

/**
 * Where a player stands now and before the last evening with points (#1450), for « Toi et tes
 * potes »: the ranking before is the one made of the lines before that evening, in the same order
 * and with the same ties as the ranking shown. Null for a player not ranked.
 */
export function eveningRecap(
  lines: DatedLine[],
  pseudoOf: (userId: string) => string,
  userId: string,
  today: string,
): EveningRecap | null {
  const rows = rankPlayers(totalsOf(lines, pseudoOf));
  const index = rows.findIndex((r) => r.userId === userId);
  const me = rows[index];
  if (!me) return null;
  const day = lastEvening(lines, today);
  const before = day
    ? new Map(
        rankPlayers(
          totalsOf(
            lines.filter((l) => !l.eventStartsAt || competitionDay(l.eventStartsAt) < day),
            pseudoOf,
          ),
        ).map((p) => [p.userId, p.rank]),
      )
    : new Map<string, number>();
  const rankBefore = before.get(userId) ?? null;
  const passedBy =
    rankBefore === null
      ? []
      : rows
          .filter((r) => r.rank < me.rank && (before.get(r.userId) ?? Infinity) >= rankBefore)
          .slice(0, PASSED_BY)
          .map((r) => ({ pseudo: r.pseudo, rank: r.rank }));
  const above = rows
    .slice(0, index)
    .filter((r) => r.rank < me.rank)
    .slice(-ABOVE);
  const next = above.at(-1);
  return {
    day,
    rank: me.rank,
    points: me.points,
    players: rows.length,
    rankBefore,
    passedBy,
    above: above.map((r) => ({ pseudo: r.pseudo, rank: r.rank, points: r.points })),
    gap: next ? next.points - me.points : null,
  };
}

/**
 * A page of a ranking with its gaps (#1854): the rows read, by their place in the list, and
 * between two rows that do not follow each other, how many players lie there.
 */
export function withGaps<T extends { line: number }>(rows: T[]): (T | { gap: number })[] {
  const items: (T | { gap: number })[] = [];
  rows.forEach((row, i) => {
    const before = rows[i - 1];
    if (before && row.line > before.line + 1) items.push({ gap: row.line - before.line - 1 });
    items.push(row);
  });
  return items;
}
