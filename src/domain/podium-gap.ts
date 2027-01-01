/**
 * Why an athlete I picked left an open final (#3050); never a health reason. Decided by the
 * database (`private.podium_gaps`).
 */
export type GapReason = "withdrawn" | "not_qualified";

/** A hole in a podium of mine on an open final: the athlete I picked can no longer be picked. */
export type PodiumGap = { eventId: string; athleteId: string; name: string; reason: GapReason };
