import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { ManagerFeedRepository } from "@/application/manager-feed";
import type { DuelSide, ManagerFacts } from "@/domain/manager-moments";
import { outfitOf } from "@/domain/outfit";

import { momentOf, type FeedRow } from "./league-moment-repository";

type Player = { user_id: string; pseudo: string; outfit: unknown };

type FeedFacts = {
  published: FeedRow[];
  wins: (Player & {
    round: number;
    athlete_id: string;
    athlete: string;
    price: number;
    closed_at: string;
  })[];
  duels: {
    round: number;
    competition_name: string | null;
    scored_at: string;
    home: Side;
    away: Side;
  }[];
  records?: (Player & {
    round: number;
    competition_name: string | null;
    scored_at: string;
    athlete_id: string;
    athlete: string;
  })[];
  transfers?: (Player & {
    signed_at: string;
    athlete: string | null;
    released: string | null;
  })[];
};

const iso = (value: string) => new Date(value).toISOString();

/** A side of a head-to-head: no pseudo nor outfit once the player left the league (#2954). */
type Side = Omit<Player, "pseudo"> & { pseudo: string | null; score: number };

const sideOf = (side: Side): DuelSide => ({
  userId: side.user_id,
  pseudo: side.pseudo,
  outfit: outfitOf(side.outfit),
  score: side.score,
});

/** The client carries the player's session: row level security shows an outsider nothing. */
export function createSupabaseManagerFeedRepository(client: SupabaseClient): ManagerFeedRepository {
  return {
    async facts(leagueId) {
      const { data, error } = await client.rpc("manager_feed", { p_league: leagueId });
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      const facts = (data ?? { published: [], wins: [], duels: [] }) as FeedFacts;
      return {
        published: facts.published.flatMap((row) => momentOf(row) ?? []),
        wins: facts.wins.map((w) => ({
          round: w.round,
          athleteId: w.athlete_id,
          athlete: w.athlete,
          price: w.price,
          userId: w.user_id,
          pseudo: w.pseudo,
          outfit: outfitOf(w.outfit),
          closedAt: iso(w.closed_at),
        })),
        duels: facts.duels.map((d) => ({
          round: d.round,
          home: sideOf(d.home),
          away: sideOf(d.away),
          ...(d.competition_name ? { competitionName: d.competition_name } : {}),
          scoredAt: iso(d.scored_at),
        })),
        records: (facts.records ?? []).map((r) => ({
          round: r.round,
          athleteId: r.athlete_id,
          athlete: r.athlete,
          userId: r.user_id,
          pseudo: r.pseudo,
          outfit: outfitOf(r.outfit),
          ...(r.competition_name ? { competitionName: r.competition_name } : {}),
          scoredAt: iso(r.scored_at),
        })),
        transfers: (facts.transfers ?? []).map((t) => ({
          userId: t.user_id,
          pseudo: t.pseudo,
          outfit: outfitOf(t.outfit),
          athlete: t.athlete,
          released: t.released,
          signedAt: iso(t.signed_at),
        })),
      } satisfies ManagerFacts;
    },
  };
}
