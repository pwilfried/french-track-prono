import type { Outfit } from "@/domain/outfit";

/** A player in the ranking of a championship game (#2341, #2344): never what they answered. */
export type ChampionshipRankedLine = {
  /** Place in the list, from 1: tied players are listed by pseudo. */
  line: number;
  rank: number;
  pseudo: string;
  outfit: Outfit;
  points: number;
  /** The reader's own line. */
  isMe: boolean;
};

export type ChampionshipRanking<Line extends ChampionshipRankedLine = ChampionshipRankedLine> = {
  /** Every player ranked, not only those read. */
  players: number;
  lines: Line[];
};

/** How many players the page of a game shows before « Voir le classement ». */
export const CHAMPIONSHIP_PODIUM = 3;
