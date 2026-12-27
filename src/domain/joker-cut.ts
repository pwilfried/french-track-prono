/**
 * « Couper partout » (#2378): the emergency stop of a joker, in every league at once, for a reason
 * told to the players. It waits a few seconds, counted by the database, during which it can be
 * cancelled.
 */
export const JOKER_CUT_REASONS = ["bug", "too_strong", "other"] as const;
export type JokerCutReason = (typeof JOKER_CUT_REASONS)[number];

export const isJokerCutReason = (value: unknown): value is JokerCutReason =>
  (JOKER_CUT_REASONS as readonly unknown[]).includes(value);

/** A stop, waiting (`done` false) or in force; one cancelled or undone is gone. */
export type JokerCut = {
  id: string;
  joker: string;
  reason: JokerCutReason;
  /** What is left to cancel it. */
  seconds: number;
  done: boolean;
  /** The cards on events not locked yet: given back, or to give back while it waits. */
  cards: number;
};
