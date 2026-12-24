import { UseCaseError } from "@/application/errors";
import type { PodiumFlag, RankingExclusionRepository } from "@/application/ranking-exclusions";

/** What the fake knows: the flags the database would compute, the leagues' members, the admins. */
export type RankingExclusionFixture = {
  flags?: PodiumFlag[];
  /** The members of each league, by league id. */
  leagues?: Record<string, string[]>;
  /** Pseudo by player id. */
  players: Record<string, string>;
  admins?: string[];
};

/**
 * Test double of the RankingExclusionRepository port, with the rules of the database: admins only;
 * a player excluded once from a ranking of a season (`ALREADY_EXCLUDED` when every one given is);
 * a group kept once (`ALREADY_DISMISSED`); a group kept, or with a member excluded from the
 * league's ranking, is no longer flagged as it was.
 */
export function createInMemoryRankingExclusionStore(fixture: RankingExclusionFixture) {
  const exclusions = new Set<string>();
  const dismissed = new Set<string>();
  let lines = 0;
  const exclusionKey = (userId: string, leagueId: string | null, season: number) =>
    `${userId}|${leagueId ?? ""}|${season}`;
  const groupKey = (leagueId: string, season: number, userIds: string[]) =>
    `${leagueId}|${season}|${[...userIds].sort().join(",")}`;
  return {
    /** The exclusions, as `user|league|season` (league empty: the general ranking). */
    exclusions: () => [...exclusions],
    session(userId: string): RankingExclusionRepository {
      const admin = () => {
        if (!fixture.admins?.includes(userId)) throw new UseCaseError("NOT_ADMIN");
      };
      const member = (leagueId: string | null, id: string) =>
        id in fixture.players && (leagueId === null || !!fixture.leagues?.[leagueId]?.includes(id));
      return {
        async podiumFlags(season) {
          admin();
          return structuredClone(
            (fixture.flags ?? []).flatMap((flag) => {
              if (flag.season !== season) return [];
              const players = flag.players.filter(
                (p) => !exclusions.has(exclusionKey(p.userId, flag.leagueId, season)),
              );
              const ids = players.map((p) => p.userId);
              if (players.length < 2 || dismissed.has(groupKey(flag.leagueId, season, ids))) {
                return [];
              }
              return [{ ...flag, players }];
            }),
          );
        },
        async dismissFlag({ leagueId, season, userIds }) {
          admin();
          if (!userIds.every((id) => member(leagueId, id))) {
            throw new UseCaseError("RANKING_EXCLUSION_INVALID");
          }
          const key = groupKey(leagueId, season, userIds);
          if (dismissed.has(key)) throw new UseCaseError("PODIUM_FLAG_ALREADY_DISMISSED");
          dismissed.add(key);
          return `line-${++lines}`;
        },
        async exclude({ userIds, leagueId, season }) {
          admin();
          if (leagueId !== null && !fixture.leagues?.[leagueId]) {
            throw new UseCaseError("RANKING_EXCLUSION_INVALID");
          }
          if (!userIds.every((id) => member(leagueId, id))) {
            throw new UseCaseError("RANKING_EXCLUSION_INVALID");
          }
          const fresh = userIds.filter((id) => !exclusions.has(exclusionKey(id, leagueId, season)));
          if (fresh.length === 0) throw new UseCaseError("RANKING_ALREADY_EXCLUDED");
          for (const id of fresh) exclusions.add(exclusionKey(id, leagueId, season));
          return `line-${++lines}`;
        },
      };
    },
  };
}
