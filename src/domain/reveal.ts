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
