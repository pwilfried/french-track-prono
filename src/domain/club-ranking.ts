/** A club needs this many players with points to be ranked (#386): one strong player is not a club. */
export const MIN_CLUB_PLAYERS = 3;
/** The admin sets the minimum between these (#1321). */
export const CLUB_PLAYERS_RANGE = { min: 2, max: 10 } as const;

export function isClubMinPlayers(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= CLUB_PLAYERS_RANGE.min &&
    value <= CLUB_PLAYERS_RANGE.max
  );
}

/**
 * What a minimum would change (#1321), from the number of players with points of each club:
 * how many clubs are ranked with it, against today's minimum, and whether one club stays ranked.
 */
export function minPlayersEffect(
  playersPerClub: Map<string, number>,
  current: number,
  next: number,
  focusClubId?: string,
): { ranked: number; delta: number; total: number; focusRanked: boolean | null } {
  const rankedWith = (min: number) => [...playersPerClub.values()].filter((n) => n >= min).length;
  return {
    ranked: rankedWith(next),
    delta: rankedWith(next) - rankedWith(current),
    total: playersPerClub.size,
    focusRanked: focusClubId === undefined ? null : (playersPerClub.get(focusClubId) ?? 0) >= next,
  };
}

export type ClubRank = {
  clubId: string;
  name: string;
  /** Players of the club who have points in the ranking. */
  players: number;
  /** Their average points, rounded to one decimal. */
  average: number;
  rank: number;
};

/** A ranked club with its players, best first (#1132): the ranking tab unfolds them. */
export type RankedClub<T> = ClubRank & { members: T[] };

/**
 * Club ranking (#386): the average points of each club's players. Clubs with fewer than
 * `minPlayers` players are left out. Equal averages share the rank (1, 2, 2, 4); the order the
 * players arrive in never matters.
 */
export function rankClubs<T extends { clubId: string | null; club: string | null; points: number }>(
  players: T[],
  minPlayers = MIN_CLUB_PLAYERS,
): RankedClub<T>[] {
  const byClub = new Map<string, { name: string; players: number; points: number; members: T[] }>();
  for (const p of players) {
    if (!p.clubId || !p.club) continue;
    const club = byClub.get(p.clubId) ?? { name: p.club, players: 0, points: 0, members: [] };
    club.players += 1;
    club.points += p.points;
    club.members.push(p);
    byClub.set(p.clubId, club);
  }
  const sorted = [...byClub]
    .filter(([, c]) => c.players >= minPlayers)
    .map(([clubId, c]) => ({
      clubId,
      name: c.name,
      players: c.players,
      average: Math.round((c.points / c.players) * 10) / 10,
      members: [...c.members].sort((a, b) => b.points - a.points),
    }))
    .sort(
      (a, b) =>
        b.average - a.average ||
        a.name.localeCompare(b.name, "fr", { sensitivity: "base" }) ||
        (a.clubId < b.clubId ? -1 : 1),
    );
  return sorted.map((club) => ({
    ...club,
    rank: sorted.findIndex((other) => other.average === club.average) + 1,
  }));
}
