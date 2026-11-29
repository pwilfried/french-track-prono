import type { ManagerParticipant } from "./manager-leagues";

/** A participant of the league and where they stand in the open round (#1168). */
export type RoundPlayer = { userId: string; pseudo: string; finished: boolean; me: boolean };

/**
 * Who finished the open round of the mercato and who the league waits for (#1168): the players
 * who finished first, then the ones still bidding, each group in join order; the player is
 * marked. Only their state: never their bids nor how many.
 */
export function managerRoundStatus(input: {
  participants: readonly ManagerParticipant[];
  finishedBy: readonly string[];
  me: string;
}): { players: RoundPlayer[]; waiting: string[] } {
  const done = new Set(input.finishedBy);
  const players = input.participants.map((p) => ({
    userId: p.userId,
    pseudo: p.pseudo,
    finished: done.has(p.userId),
    me: p.userId === input.me,
  }));
  return {
    players: [...players.filter((p) => p.finished), ...players.filter((p) => !p.finished)],
    waiting: players.filter((p) => !p.finished && !p.me).map((p) => p.pseudo),
  };
}
