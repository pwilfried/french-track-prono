/** Above this many players, the race shows the top, the player and the last only (#1488). */
export const RACE_FULL_LIMIT = 15;

export type RaceItem<T> = T | { gap: "between" | "below"; hidden: number };

/**
 * The lanes of a race (#1488): every player up to `RACE_FULL_LIMIT`; beyond, the podium, the
 * player and the neighbours on each side, and the last, with the players left out counted in a
 * line: « between the podium and you » when they sit just before the player, « further down » else.
 */
export function raceItems<T extends { userId: string }>(
  rows: readonly T[],
  meId: string | undefined,
  showAll = false,
): RaceItem<T>[] {
  if (showAll || rows.length <= RACE_FULL_LIMIT) return [...rows];
  const me = rows.findIndex((r) => r.userId === meId);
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
