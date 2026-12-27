import type { LeaderboardRow } from "./ranking-row";

/**
 * One lane of the race as the browser gets it (#1544): no player id, only `me` for the player's
 * own lane and a `key` for React. The race is a client component, so these props land in the page.
 */
export type RaceLane = Pick<
  LeaderboardRow,
  "rank" | "pseudo" | "points" | "outfit" | "departure"
> & {
  key: string;
  me: boolean;
  club: string | null;
  /** Another player shares this rank. */
  tied: boolean;
  /** The last lane of the whole race (never set for a race of one). */
  last: boolean;
};

/** The lanes of `rows`, field by field: nothing else of a row reaches the browser (#1544). */
export function raceLanes(rows: readonly LeaderboardRow[], meId: string | undefined): RaceLane[] {
  const sharing = new Map<number, number>();
  for (const row of rows) sharing.set(row.rank, (sharing.get(row.rank) ?? 0) + 1);
  return rows.map((row, i) => ({
    key: String(i),
    tied: (sharing.get(row.rank) ?? 0) > 1,
    last: rows.length > 1 && i === rows.length - 1,
    me: meId !== undefined && row.userId === meId,
    rank: row.rank,
    pseudo: row.pseudo,
    points: row.points,
    outfit: row.outfit,
    club: row.club ?? null,
    ...(row.departure ? { departure: row.departure } : {}),
  }));
}

/** Above this many players, the race shows the top, the player and the last only (#1488). */
export const RACE_FULL_LIMIT = 15;

export type RaceItem<T> = T | { gap: "between" | "below"; hidden: number };

/**
 * The lanes of a race (#1488): every player up to `RACE_FULL_LIMIT`; beyond, the podium, the
 * player and the neighbours on each side, and the last, with the players left out counted in a
 * line: « between the podium and you » when they sit just before the player, « further down » else.
 */
export function raceItems<T extends { me: boolean }>(
  rows: readonly T[],
  showAll = false,
): RaceItem<T>[] {
  if (showAll || rows.length <= RACE_FULL_LIMIT) return [...rows];
  const me = rows.findIndex((r) => r.me);
  const shown = rows.map(
    (_, i) => i < 3 || i === rows.length - 1 || (me >= 0 && Math.abs(i - me) <= 1),
  );
  const items: RaceItem<T>[] = [];
  let hidden = 0;
  rows.forEach((row, i) => {
    if (!shown[i]) {
      hidden += 1;
      return;
    }
    if (hidden > 0) {
      items.push({ gap: me >= 0 && me > 3 && i === me - 1 ? "between" : "below", hidden });
      hidden = 0;
    }
    items.push(row);
  });
  return items;
}
