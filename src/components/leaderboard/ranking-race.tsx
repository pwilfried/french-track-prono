import type { ComponentProps } from "react";

import { RaceLanes } from "./race-lanes";
import { raceLanes } from "./race-rows";
import type { LeaderboardRow } from "./ranking-row";

/**
 * The race of « Ligues » and « Ce soir » (#1488). A server component: it turns the rows into lanes
 * without any player id before they reach the browser (#1544), then draws them with `RaceLanes`.
 */
export function RankingRace({
  rows,
  meId,
  ...rest
}: Omit<ComponentProps<typeof RaceLanes>, "lanes"> & {
  rows: readonly LeaderboardRow[];
  meId?: string;
}) {
  return <RaceLanes lanes={raceLanes(rows, meId)} {...rest} />;
}
