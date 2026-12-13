import type { ComponentProps } from "react";

import { RaceLanes } from "./race-lanes";
import { raceItems, raceLanes } from "./race-rows";
import type { LeaderboardRow } from "./ranking-row";

/**
 * The race of « Ligues » and « Ce soir » (#1488). A server component: it turns the rows into lanes
 * without any player id before they reach the browser (#1544), then draws them with `RaceLanes`.
 *
 * `cut` keeps only the lanes shown (podium, the player and the neighbours, the last) on the server,
 * without a button for everyone: « Ce soir » of all the players, whose page would otherwise grow
 * with the number of players (#1549). A league (50 players at most) sends every lane.
 */
export function RankingRace({
  rows,
  meId,
  cut = false,
  ...rest
}: Omit<ComponentProps<typeof RaceLanes>, "lanes" | "total" | "max" | "fixed"> & {
  rows: readonly LeaderboardRow[];
  meId?: string;
  cut?: boolean;
}) {
  const lanes = raceLanes(rows, meId);
  if (!cut) return <RaceLanes lanes={lanes} {...rest} />;
  return (
    <RaceLanes
      lanes={raceItems(lanes)}
      total={lanes.length}
      max={Math.max(0, ...lanes.map((lane) => lane.points))}
      fixed
      {...rest}
    />
  );
}
