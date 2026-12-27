import type { FamilyRankingRepository } from "@/application/family-ranking";
import type { RankedLine, RankingPageRepository } from "@/application/ranking-page";
import type { RankingLine } from "@/application/rankings";
import { rankClubs } from "@/domain/club-ranking";
import { DEFAULT_OUTFIT } from "@/domain/outfit";
import { movesSinceCompetitions, rankPlayers, totalsOf } from "@/domain/ranking";

/** The most lines a page holds, as the database (ranking_page). */
const MAX_LIMIT = 100;
/** Neighbours of the reader read on each side, as the database. */
const NEIGHBOURS = 2;

/**
 * Test double of the RankingPageRepository port (#1854): the score lines given by competition
 * slug, ranked by the domain, read as `me` (absent: a visitor). The same page as the database.
 */
export function createInMemoryRankingPageRepository(
  linesByCompetition: Record<string, RankingLine[]>,
  options: { me?: string; families?: Pick<FamilyRankingRepository, "members"> } = {},
): RankingPageRepository {
  const linesOf = (slugs: string[]): RankingLine[] =>
    slugs.flatMap((slug) =>
      (linesByCompetition[slug] ?? []).map((l) => ({ ...l, competitionSlug: slug })),
    );
  const pseudoOf = (lines: RankingLine[]) => {
    const byUser = new Map(lines.map((l) => [l.userId, l]));
    return (id: string) => byUser.get(id)?.pseudo ?? "";
  };
  return {
    async page(query) {
      let lines = linesOf(query.competitionSlugs);
      if (query.family) {
        if (!options.me) return { players: 0, lines: [] };
        const members = new Set(await options.families?.members(query.family));
        lines = lines.filter((l) => members.has(l.userId));
      }
      const byUser = new Map(lines.map((l) => [l.userId, l]));
      const previous = query.previousSlugs?.filter((s) => query.competitionSlugs.includes(s));
      const moves = query.previousSlugs
        ? movesSinceCompetitions(lines, pseudoOf(lines), previous ?? [])
        : new Map<string, number | null>();
      const all = rankPlayers(totalsOf(lines, pseudoOf(lines))).map((p, i): RankedLine => {
        const club = lines.find((l) => l.userId === p.userId && l.clubId);
        return {
          line: i + 1,
          rank: p.rank,
          pseudo: p.pseudo,
          outfit: byUser.get(p.userId)?.outfit ?? DEFAULT_OUTFIT,
          club: club?.club ?? null,
          clubId: club?.clubId ?? null,
          points: p.points,
          perfectPodiums: p.perfectPodiums,
          winnersFound: p.winnersFound,
          change: moves.get(p.userId) ?? null,
          isMe: p.userId === options.me,
        };
      });
      const offset = Math.max(query.offset, 0);
      const limit = Math.min(Math.max(query.limit, 0), MAX_LIMIT);
      const me = all.find((l) => l.isMe);
      const ahead = me && all.filter((l) => l.rank < me.rank).at(-1);
      const behind = me && all.find((l) => l.rank > me.rank);
      const shown = all.filter(
        (l) =>
          (l.line > offset && l.line <= offset + limit) ||
          (me && Math.abs(l.line - me.line) <= NEIGHBOURS) ||
          l === ahead ||
          l === behind,
      );
      return { players: all.length, lines: shown };
    },
    async clubs(query) {
      const lines = linesOf(query.competitionSlugs);
      const players = rankPlayers(totalsOf(lines, pseudoOf(lines))).map((p) => {
        const club = lines.find((l) => l.userId === p.userId && l.clubId);
        return {
          pseudo: p.pseudo,
          points: p.points,
          isMe: p.userId === options.me,
          clubId: club?.clubId ?? null,
          club: club?.club ?? null,
        };
      });
      // By pseudo first: a club lists its players best first, then by pseudo, as the database.
      players.sort((a, b) => a.pseudo.localeCompare(b.pseudo, "fr", { sensitivity: "base" }));
      return rankClubs(players, query.minPlayers).map((c) => ({
        ...c,
        members: c.members.map(({ pseudo, points, isMe }) => ({ pseudo, points, isMe })),
      }));
    },
  };
}
