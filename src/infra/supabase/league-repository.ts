import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type { JoinOutcome, League, LeagueMember, LeagueRepository } from "@/application/leagues";
import { bibOf } from "@/domain/bib";
import {
  LEAGUE_FAMILIES,
  inScreenOrder,
  type LeagueFamily,
  type LeagueFamilyRule,
} from "@/domain/league-families";
import { isPredictionJoker } from "@/domain/league-jokers";

import { throwIfSuspended } from "./suspended-player";

type LeagueRow = {
  id: string;
  name: string;
  invite_code: string;
  owner_id: string;
  is_public: boolean;
  is_official: boolean;
  closed_at: string | null;
  league_members: { count: number }[];
  league_competitions: { added_at: string | null; competitions: { slug: string } | null }[];
  league_families: { family: LeagueFamily; added_at: string | null }[];
};

/** The families of a league in the order of the screen; absent for a league on all events. */
const familiesOf = (rows: { family: LeagueFamily; added_at: string | null }[]) =>
  rows.length > 0
    ? {
        families: inScreenOrder(
          rows.map(
            (r): LeagueFamilyRule => ({
              family: r.family,
              addedAt: r.added_at === null ? null : new Date(r.added_at).toISOString(),
            }),
          ),
        ),
      }
    : {};

/**
 * When each competition entered the league (#614); absent when every competition counts from the
 * start (added before #614, or the official league).
 */
const addedAtOf = (rows: LeagueRow["league_competitions"]) => {
  const dated = rows.flatMap((lc) =>
    lc.competitions && lc.added_at
      ? [[lc.competitions.slug, new Date(lc.added_at).toISOString()] as const]
      : [],
  );
  return dated.length > 0 ? { competitionAddedAt: Object.fromEntries(dated) } : {};
};

const fail = (): never => {
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
};

/** What a refusal to enter a league means (join, joinPublic, rejoin). */
const joinFailure = (code: string): JoinOutcome => {
  if (code === "P0002" || code === "22P02") return { outcome: "unknown_code" };
  if (code === "54000") return { outcome: "full" };
  if (code === "FT032") return { outcome: "nothing_left" };
  if (code === "FT012") return { outcome: "too_many" };
  throwIfSuspended({ code });
  return fail();
};

/** The client must carry the player's session: the database functions act as that player. */
export function createSupabaseLeagueRepository(client: SupabaseClient): LeagueRepository {
  const listMine = async (): Promise<League[]> => {
    // Row level security only shows the leagues the player is a member of.
    const { data, error } = await client
      .from("leagues")
      .select("id, name, invite_code, owner_id, is_public, is_official, closed_at, league_members(count), league_competitions(added_at, competitions(slug)), league_families(family, added_at)")
      .returns<LeagueRow[]>();
    if (error) fail();
    return data!.map((row) => ({
      id: row.id,
      name: row.name,
      inviteCode: row.invite_code,
      ownerId: row.owner_id,
      memberCount: row.league_members[0]?.count ?? 0,
      competitionSlugs: row.league_competitions
        .flatMap((lc) => (lc.competitions ? [lc.competitions.slug] : []))
        .sort(),
      ...addedAtOf(row.league_competitions),
      isPublic: row.is_public,
      ...(row.closed_at ? { closedAt: new Date(row.closed_at).toISOString() } : {}),
      // Only when it is: the other leagues stay as the contract describes them.
      ...(row.is_official ? { isOfficial: true } : {}),
      ...familiesOf(row.league_families),
    }));
  };

  return {
    listMine,

    async create(name, competitionSlugs, isPublic, families = [], jokers) {
      const { data, error } = await client.rpc("create_league", {
        p_name: name,
        p_competition_slugs: competitionSlugs,
        p_public: isPublic,
        p_families: families,
        // None: « Classique », or the active cards of the public set (#2043, #2389).
        p_jokers: jokers ?? null,
      });
      if (error?.code === "FT087") throw new UseCaseError("LEAGUE_JOKERS_INVALID");
      if (error?.code === "FT010") throw new UseCaseError("LEAGUE_NAME_BANNED");
      if (error?.code === "FT076") throw new UseCaseError("LEAGUE_NAME_INVALID");
      throwIfSuspended(error);
      if (error?.code === "FT009") throw new UseCaseError("COMPETITION_FINISHED");
      if (error?.code === "FT030") throw new UseCaseError("LEAGUE_COMPETITION_REQUIRED");
      const row = (data as { league_id: string; invite_code: string }[] | null)?.[0];
      if (error || !row) return fail();
      // Read back, with the dates the competitions entered it at (#614).
      return (await listMine()).find((l) => l.id === row.league_id) ?? fail();
    },

    async join(code) {
      const before = new Set((await listMine()).map((l) => l.id));
      const { data, error } = await client.rpc("join_league", { p_code: code });
      if (error) return joinFailure(error.code);
      // An unknown code answers nothing (the database remembers the failed attempt).
      if (!data) return { outcome: "unknown_code" };
      const leagueId = data as string;
      return { outcome: before.has(leagueId) ? "already_member" : "joined", leagueId };
    },

    async members(leagueId) {
      // Every member, gone or not (#1202): row level security shows them to the members present.
      // Read with the competitions each excluded member is out of (#1316).
      const [{ data, error }, exclusions] = await Promise.all([
        client
        .from("league_memberships")
        .select(
          "user_id, joined_at, left_at, removed, profiles!inner(pseudo, bib_number, bib_color, club:clubs(name)), league_predictions(event_id), league_member_absences(left_at, back_at)",
        )
        .eq("league_id", leagueId)
        .returns<
          {
            user_id: string;
            joined_at: string;
            left_at: string | null;
            removed: boolean;
            league_predictions: { event_id: string }[];
            league_member_absences: { left_at: string; back_at: string }[];
            profiles: {
              pseudo: string;
              bib_number: number;
              bib_color: string;
              club: { name: string } | null;
            };
          }[]
        >(),
        client.rpc("league_ranking_exclusions", { p_league: leagueId }),
      ]);
      if (error) fail();
      // A non member reads no row (row level security); a league has at least its owner.
      if (data!.length === 0) return null;
      if (exclusions.error) fail();
      const excludedFrom = new Map<string, string[]>();
      const excludedRows = (exclusions.data ?? []) as { user_id: string; competition_slug: string }[];
      for (const x of excludedRows) {
        excludedFrom.set(x.user_id, [...(excludedFrom.get(x.user_id) ?? []), x.competition_slug]);
      }
      const iso = (value: string) => new Date(value).toISOString();
      return data!.map(
        (row): LeagueMember => ({
          userId: row.user_id,
          pseudo: row.profiles.pseudo,
          bib: bibOf(row.profiles.bib_number, row.profiles.bib_color),
          club: row.profiles.club?.name ?? null,
          joinedAt: iso(row.joined_at),
          // Only the predictions they added to the league count in it (#1068).
          countedEvents: row.league_predictions.map((lp) => lp.event_id),
          ...(row.left_at
            ? { leftAt: iso(row.left_at), ...(row.removed ? { removed: true } : {}) }
            : {}),
          ...(row.league_member_absences.length > 0
            ? {
                absences: row.league_member_absences
                  .map((a) => ({ leftAt: iso(a.left_at), backAt: iso(a.back_at) }))
                  .sort((a, b) => a.leftAt.localeCompare(b.leftAt)),
              }
            : {}),
          ...(excludedFrom.has(row.user_id) ? { excludedFrom: excludedFrom.get(row.user_id) } : {}),
        }),
      );
    },

    async closeLeague(leagueId) {
      const { error } = await client.rpc("close_league", { p_league: leagueId });
      if (!error) return "closed";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT062") return "in_progress";
      return fail();
    },

    async reopenLeague(leagueId) {
      const { error } = await client.rpc("reopen_league", { p_league: leagueId });
      if (!error) return "reopened";
      if (error.code === "42501") return "not_owner";
      return fail();
    },

    async leave(leagueId) {
      const { error } = await client.rpc("leave_league", { p_league: leagueId });
      if (!error) return "left";
      if (error.code === "2BP01") return "must_hand_over";
      if (error.code === "FT138") return "official";
      return fail();
    },

    async removeMember(leagueId, userId) {
      const { error } = await client.rpc("remove_league_member", {
        p_league: leagueId,
        p_user: userId,
      });
      if (!error) return "removed";
      if (error.code === "42501") return "not_owner";
      if (error.code === "P0002" || error.code === "22P02") return "unknown_member";
      if (error.code === "2BP01") return "owner";
      return fail();
    },

    async changeCode(leagueId) {
      const { data, error } = await client.rpc("regenerate_league_code", { p_league: leagueId });
      if (error?.code === "42501") return { outcome: "not_owner" };
      if (error || typeof data !== "string") return fail();
      return { outcome: "changed", code: data };
    },

    async listLeft() {
      const { data, error } = await client.rpc("my_left_leagues");
      if (error) return fail();
      return (data as { league_id: string; name: string; left_at: string }[]).map((row) => ({
        id: row.league_id,
        name: row.name,
        leftAt: new Date(row.left_at).toISOString(),
      }));
    },

    async rejoin(leagueId) {
      const { error } = await client.rpc("rejoin_league", { p_league: leagueId });
      if (error) return joinFailure(error.code);
      return { outcome: "joined", leagueId };
    },

    async handOver(leagueId, newOwnerId) {
      const { error } = await client.rpc("transfer_league", { p_league: leagueId, p_new_owner: newOwnerId });
      if (!error) return "done";
      if (error.code === "42501") return "not_owner";
      if (error.code === "P0002") return "unknown_member";
      return fail();
    },

    async addCompetition(leagueId, competitionSlug) {
      const { error } = await client.rpc("add_league_competition", {
        p_league: leagueId,
        p_competition_slug: competitionSlug,
      });
      if (!error) return "added";
      if (error.code === "42501") return "not_owner";
      if (error.code === "P0002") return "unknown";
      if (error.code === "FT009") return "finished";
      return fail();
    },

    async addFamily(leagueId, family) {
      const { error } = await client.rpc("add_league_family", {
        p_league: leagueId,
        p_family: family,
      });
      if (!error) return "added";
      if (error.code === "42501") return "not_owner";
      if (error.code === "FT029") return "all_events";
      return fail();
    },

    async listPublic() {
      const { data, error } = await client.rpc("list_public_leagues");
      if (error) return fail();
      return (
        data as {
          league_id: string;
          name: string;
          member_count: number;
          competition_slugs: string[];
          is_official: boolean;
          families: LeagueFamily[];
          created_at: string;
          locked_events: number;
        }[]
      ).map((row) => {
        const families = LEAGUE_FAMILIES.filter((f) => row.families.includes(f));
        return {
          id: row.league_id,
          name: row.name,
          memberCount: Number(row.member_count),
          competitionSlugs: row.competition_slugs,
          ...(row.is_official ? { isOfficial: true } : {}),
          ...(families.length > 0 ? { families } : {}),
          createdAt: new Date(row.created_at).toISOString(),
          lockedEvents: Number(row.locked_events),
        };
      });
    },

    async joinPublic(leagueId) {
      const before = new Set((await listMine()).map((l) => l.id));
      const { error } = await client.rpc("join_public_league", { p_league: leagueId });
      if (error) return joinFailure(error.code);
      return { outcome: before.has(leagueId) ? "already_member" : "joined", leagueId };
    },

    async inviteStatus(code) {
      const { data, error } = await client.rpc("league_invite_status", { p_code: code });
      if (error?.code === "FT012") return "too_many";
      if (error) return fail();
      // An unknown code answers nothing (the database remembers the failed attempt).
      if (data === "member" || data === "nothing_left" || data === "open") return data;
      return "unknown";
    },

    async inviteJokers(code) {
      const { data, error } = await client.rpc("league_invite_jokers", { p_code: code });
      if (error?.code === "FT012") return null;
      if (error) return fail();
      // An unknown code answers nothing (the database remembers the failed attempt).
      return Array.isArray(data) ? data.filter(isPredictionJoker) : null;
    },

    async report(leagueId) {
      const { error } = await client.rpc("report_league", { p_league: leagueId });
      if (!error) return "reported";
      throwIfSuspended(error);
      if (error.code === "P0002" || error.code === "22P02") return "unknown";
      if (error.code === "FT035") return "too_many";
      return fail();
    },
  };
}
