import type {
  ChampionshipRankedLine,
  ChampionshipRanking,
} from "@/application/championship-ranking";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";

/**
 * The ranking of a championship game as the database makes it: best first, equal players sharing
 * their place and listed by pseudo; the lines asked, plus the reader's own.
 */
export function rankTotals(
  totals: Map<string, number>,
  query: {
    pseudoOf: (userId: string) => string;
    outfit?: Outfit;
    me: string;
    offset: number;
    limit: number;
  },
): ChampionshipRanking<ChampionshipRankedLine & { playerId: string }> {
  const { pseudoOf, outfit = DEFAULT_OUTFIT, me, offset, limit } = query;
  const sorted = [...totals].sort(
    ([a, p], [b, q]) => q - p || pseudoOf(a).localeCompare(pseudoOf(b), "fr"),
  );
  const lines = sorted.map(([id, points], i) => ({
    line: i + 1,
    rank: sorted.findIndex(([, p]) => p === points) + 1,
    pseudo: pseudoOf(id),
    outfit,
    points,
    isMe: id === me,
    playerId: id,
  }));
  return {
    players: lines.length,
    lines: lines.filter((l) => l.isMe || (l.line > offset && l.line <= offset + limit)),
  };
}
