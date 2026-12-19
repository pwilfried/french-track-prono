/**
 * The only reactions, on a revealed prediction and under a moment of a league's feed: six
 * athletics moments of the stand (#1728), no free text (non-goal: no chat). Codes only:
 * src/app/messages.fr.ts writes their names and src/components/game/reaction-picto.tsx draws them.
 * The database checks the same list (supabase/migrations/20261216170000_stand_reactions.sql).
 */
export const REACTIONS = [
  "clap",
  "false_start",
  "photo_finish",
  "record",
  "hurdle_down",
  "on_the_line",
] as const;
export type Reaction = (typeof REACTIONS)[number];

export function isReaction(value: string): value is Reaction {
  return (REACTIONS as readonly string[]).includes(value);
}

/** Reaction counts for one prediction, in the fixed order of REACTIONS, zero counts left out. */
export function reactionCounts(reactions: Reaction[]): { reaction: Reaction; count: number }[] {
  return REACTIONS.map((reaction) => ({
    reaction,
    count: reactions.filter((r) => r === reaction).length,
  })).filter((c) => c.count > 0);
}

/**
 * What the stand shows the instant a player taps (#1857), before the server answers: the tapped
 * reaction replaces mine, tapping mine again removes it. Only reactions are shown ahead of the
 * server; a podium or anything with a lock time waits for it.
 */
export function withTappedReaction(
  counts: Partial<Record<Reaction, number>>,
  mine: Reaction | null,
  tapped: Reaction,
): { counts: Partial<Record<Reaction, number>>; mine: Reaction | null } {
  const next = { ...counts };
  if (mine) next[mine] = Math.max(0, (next[mine] ?? 0) - 1);
  if (mine === tapped) return { counts: next, mine: null };
  next[tapped] = (next[tapped] ?? 0) + 1;
  return { counts: next, mine: tapped };
}
