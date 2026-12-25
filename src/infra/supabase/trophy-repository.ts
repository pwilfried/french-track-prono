import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { SeasonFacts, TrophyRepository } from "@/application/trophies";
import type { LeagueFamilyRule } from "@/domain/league-families";
import type { Animal } from "@/domain/band";
import type { Metal, Trophy, TrophyKind } from "@/domain/trophies";

import { leaguePlaysOf, type LeaguePlayRow } from "./league-plays";
import { periodsOf, type MemberPeriodsJson } from "./member-periods";

type ChampionshipGameRow = { id: string; name: string; winners: string[] };

const gameOf = (row: ChampionshipGameRow) => ({
  competitionId: row.id,
  competitionName: row.name,
  winnerIds: row.winners,
});

type FactsJson = {
  witness_id: string | null;
  competitions: { slug: string; ends_on: string }[];
  leagues: {
    id: string;
    name: string;
    members: ({ user_id: string; joined_at: string; counted?: string[] } & MemberPeriodsJson)[];
    competitions: { slug: string; ends_on: string; added_at: string | null }[];
    families: { family: LeagueFamilyRule["family"]; added_at: string | null }[];
    jokers?: LeaguePlayRow[];
    closed?: boolean;
  }[];
  manager: {
    league_id: string;
    league_name: string;
    ended_at: string;
    standings: { user_id: string; rank: number }[];
  }[];
  exclusions?: { user_id: string; league_id: string | null }[];
  pentathlons?: ChampionshipGameRow[];
  national_teams?: (ChampionshipGameRow & { ends_on: string })[];
};

type TrophyRow = {
  user_id: string;
  season: number;
  kind: TrophyKind;
  metal: Metal | null;
  league_id: string | null;
  league_name: string | null;
  animal: Animal | null;
};

const iso = (value: string | null) => (value ? new Date(value).toISOString() : null);

const toFacts = (json: FactsJson): SeasonFacts => ({
  witnessId: json.witness_id,
  competitions: json.competitions.map((c) => ({ slug: c.slug, endsOn: c.ends_on })),
  leagues: json.leagues.map((l) => ({
    id: l.id,
    name: l.name,
    members: l.members.map((m) => ({
      userId: m.user_id,
      joinedAt: iso(m.joined_at)!,
      countedEvents: m.counted ?? [],
      // A member gone stays in the final ranking, with the points won before (#1202).
      ...periodsOf(m),
    })),
    competitions: l.competitions.map((c) => ({
      slug: c.slug,
      endsOn: c.ends_on,
      addedAt: iso(c.added_at),
    })),
    families: l.families.map((f) => ({ family: f.family, addedAt: iso(f.added_at) })),
    jokerPlays: leaguePlaysOf(l.jokers),
    closed: l.closed ?? false,
  })),
  manager: json.manager.map((h) => ({
    leagueId: h.league_id,
    leagueName: h.league_name,
    endedAt: iso(h.ended_at)!,
    standings: (h.standings ?? []).map((s) => ({ userId: s.user_id, rank: s.rank })),
  })),
  exclusions: (json.exclusions ?? []).map((x) => ({ userId: x.user_id, leagueId: x.league_id })),
  pentathlons: (json.pentathlons ?? []).map(gameOf),
  nationalTeams: (json.national_teams ?? []).map((g) => ({ ...gameOf(g), endsOn: g.ends_on })),
});

const toTrophy = (row: TrophyRow): Trophy => ({
  userId: row.user_id,
  season: row.season,
  kind: row.kind,
  metal: row.metal,
  leagueId: row.league_id,
  leagueName: row.league_name,
  animal: row.animal,
});

const toRow = (t: Trophy) => ({
  user_id: t.userId,
  kind: t.kind,
  metal: t.metal,
  league_id: t.leagueId,
  league_name: t.leagueName,
  animal: t.animal,
});

/** Code 42501: the database refused a player who is not an admin. */
const refuse = (error: { code?: string }): never => {
  throw new UseCaseError(error.code === "42501" ? "NOT_ADMIN" : "TROPHIES_UNAVAILABLE");
};

/** The season trophies (#822): drawn by the admin, read under row level security. */
export function createSupabaseTrophyRepository(client: SupabaseClient): TrophyRepository {
  return {
    async seasonFacts(season) {
      const { data, error } = await client.rpc("admin_trophy_facts", { p_season: season });
      if (error) return refuse(error);
      return toFacts(data as FactsJson);
    },
    async seasonTrophies(season) {
      const { data, error } = await client.rpc("admin_season_trophies", { p_season: season });
      if (error) return refuse(error);
      return ((data ?? []) as TrophyRow[]).map(toTrophy);
    },
    async replaceSeason(season, trophies, announcements) {
      const { error } = await client.rpc("admin_replace_trophies", {
        p_season: season,
        p_trophies: trophies.map(toRow),
        p_moments: announcements.moments.map((m) => ({
          feed: m.feed,
          league_id: m.leagueId,
          key: m.key,
          user_id: m.userId,
          data: {
            trophy: m.trophy,
            season: m.season,
            ...(m.animal ? { animal: m.animal } : {}),
            ...(m.points !== undefined ? { points: m.points } : {}),
            ...(m.podium
              ? { podium: m.podium.map((p) => ({ user_id: p.userId, metal: p.metal })) }
              : {}),
            ...(m.updated ? { updated: true } : {}),
          },
        })),
        p_news: announcements.news.map((t) => ({ ...toRow(t), points: t.points ?? null })),
      });
      if (error) refuse(error);
    },
    async ofPlayer(userId) {
      // A few trophies a season: one page is enough.
      const { data, error } = await client
        .from("trophies")
        .select("user_id, season, kind, metal, league_id, league_name, animal")
        .eq("user_id", userId)
        .order("season", { ascending: false });
      if (error) throw new UseCaseError("TROPHIES_UNAVAILABLE");
      return ((data ?? []) as TrophyRow[]).map(toTrophy);
    },
    async unseen(userId) {
      // League mates can read each other's trophies; only the winner has unseen ones.
      const { data: auth } = await client.auth.getUser();
      if (auth.user?.id !== userId) return [];
      const { data, error } = await client
        .from("trophies")
        .select("user_id, season, kind, metal, league_id, league_name, animal")
        .eq("user_id", userId)
        .is("seen_at", null)
        .order("season", { ascending: false });
      if (error) throw new UseCaseError("TROPHIES_UNAVAILABLE");
      return ((data ?? []) as TrophyRow[]).map(toTrophy);
    },
    async markSeen() {
      const { error } = await client.rpc("mark_my_trophies_seen");
      if (error) throw new UseCaseError("TROPHIES_UNAVAILABLE");
    },
    async witness() {
      const { data, error } = await client.rpc("admin_trophy_witness");
      if (error) return refuse(error);
      return (data as string | null) ?? null;
    },
    async setWitness(pseudo) {
      const { data, error } = await client.rpc("admin_set_trophy_witness", { p_pseudo: pseudo });
      if (error) return refuse(error);
      return data as "saved" | "cleared" | "unknown";
    },
  };
}
