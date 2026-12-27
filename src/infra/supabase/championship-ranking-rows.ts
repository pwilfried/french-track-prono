import type {
  ChampionshipRankedLine,
  ChampionshipRanking,
} from "@/application/championship-ranking";
import { outfitOf } from "@/domain/outfit";

/** A row of pentathlon_ranking and national_team_ranking. */
export type RankedRow = {
  line_no: number;
  rank: number;
  pseudo: string;
  outfit: unknown;
  points: number;
  is_me: boolean;
  players: number;
};

export const lineOf = (row: RankedRow): ChampionshipRankedLine => ({
  line: row.line_no,
  rank: row.rank,
  pseudo: row.pseudo,
  outfit: outfitOf(row.outfit),
  points: row.points,
  isMe: row.is_me,
});

export const rankingOf = (rows: RankedRow[]): ChampionshipRanking => ({
  players: rows[0]?.players ?? 0,
  lines: rows.map(lineOf),
});
