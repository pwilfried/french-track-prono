/**
 * What the games of a major championship share (the pentathlon #2339, « Ma sélection » #2342):
 * set in the back-office as a draft, then published once; nothing of a player changes from its lock.
 */

/** From the instant of the lock on; the database decides (this is what the screens show). */
export const isLocked = (lockAt: string, now: Date) => Date.parse(lockAt) <= now.getTime();

/** Where a game stands, as the competition sheet shows it: to create, draft, published. */
export type ChampionshipGameState = "new" | "draft" | "published";

export function championshipGameState(
  game: { publishedAt: string | null } | null,
): ChampionshipGameState {
  if (!game) return "new";
  return game.publishedAt ? "published" : "draft";
}
