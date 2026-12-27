/** What a member of a league did lately, as the database says it (admin_league_file, #1326). */
export type LeagueActivity = {
  /** Made or changed in the last 30 days. */
  predictions: number;
  /** ISO 8601: sign-in, prediction or reaction. */
  lastActiveAt: string;
  /** Nothing for 30 days. */
  idle: boolean;
  suspended: boolean;
};

/**
 * Who can take over a league whose admin is inactive (#1326), the most active first: the most
 * predictions in the last 30 days, then the latest activity. The database refuses the others
 * (admin_set_league_admin).
 */
export function leagueHeirs<T extends LeagueActivity & { userId: string }>(
  members: readonly T[],
  adminId: string,
): T[] {
  return members
    .filter((m) => m.userId !== adminId && !m.idle && !m.suspended)
    .sort(
      (a, b) =>
        b.predictions - a.predictions || Date.parse(b.lastActiveAt) - Date.parse(a.lastActiveAt),
    );
}
