import type { DisciplineFamily } from "@/domain/discipline";
import type { ChampionshipFinal } from "@/domain/pentathlon-result";

/** The rows the player's and the admin's pentathlon functions share. */
export type AthleteRow = { id: string; name: string; country_code: string };
/** private.pentathlon_finals (supabase/migrations/…_pentathlon_ranking.sql). */
export type FinalRow = {
  family: DisciplineFamily | null;
  starts_at: string;
  medallists: (AthleteRow & { rank: number; team: boolean })[];
};

export const athleteOf = (row: AthleteRow) => ({
  athleteId: row.id,
  name: row.name,
  countryCode: row.country_code,
});

export const finalOf = (row: FinalRow): ChampionshipFinal => ({
  family: row.family,
  startsAt: row.starts_at,
  medallists: row.medallists.map((m) => ({ ...athleteOf(m), rank: m.rank, team: m.team })),
});
