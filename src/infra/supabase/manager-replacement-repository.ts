import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  ManagerReplacementRepository,
  ReplacementNumbers,
} from "@/application/manager-replacement";
import { bibOf } from "@/domain/bib";

/**
 * The refusals of the replacement functions (migrations 20261223130000_manager_replacement and
 * 20261223160000_manager_replacement_inactive, 20261224020000_manager_refusal_protection).
 */
const REFUSALS = {
  "42501": "not_allowed",
  "22P02": "not_allowed",
  FT078: "too_many",
  FT079: "mercato_not_open",
  FT080: "member",
  FT081: "unknown_player",
  FT082: "pending",
  FT083: "season_over",
  FT084: "expired",
  FT085: "active",
  FT086: "notice",
  FT089: "refused",
} as const;
type Refusal = (typeof REFUSALS)[keyof typeof REFUSALS];

function refusal<T extends Refusal>(error: { code?: string }, allowed: readonly T[]): T {
  const outcome = REFUSALS[error.code as keyof typeof REFUSALS] as T | undefined;
  if (outcome && allowed.includes(outcome)) return outcome;
  throw new UseCaseError("LEAGUES_UNAVAILABLE");
}

type NumbersRow = {
  rank: number;
  members: number;
  points: number;
  athletes: number;
  rounds_left: number;
  rounds_total: number;
};

const numbers = (row: NumbersRow): ReplacementNumbers => ({
  rank: row.rank,
  members: row.members,
  points: row.points,
  athletes: row.athletes,
  roundsLeft: row.rounds_left,
  roundsTotal: row.rounds_total,
});

const iso = (time: string) => new Date(time).toISOString();
const isoOrNull = (time: string | null) => (time ? iso(time) : null);

/** The replacement of a Manager participant (#1984), every right checked by the database. */
export function createSupabaseManagerReplacementRepository(
  client: SupabaseClient,
): ManagerReplacementRepository {
  return {
    async search(leagueId, leavingId, query) {
      const { data, error } = await client.rpc("search_manager_replacement", {
        p_league: leagueId,
        p_leaving: leavingId,
        p_query: query,
      });
      if (error) return refusal(error, ["not_allowed", "too_many"]);
      return (
        data as { pseudo: string; bib_number: number; bib_color: string; member: boolean }[]
      ).map((row) => ({
        pseudo: row.pseudo,
        bib: bibOf(row.bib_number, row.bib_color),
        member: row.member,
      }));
    },

    async place(leagueId, leavingId) {
      const { data, error } = await client
        .rpc("manager_replacement_place", { p_league: leagueId, p_leaving: leavingId })
        .maybeSingle();
      if (error) return refusal(error, ["not_allowed"]);
      if (!data) return "not_allowed";
      const row = data as NumbersRow & {
        league_name: string;
        leaving_pseudo: string;
        leaving_bib_number: number;
        leaving_bib_color: string;
        leaving_is_owner: boolean;
        mercato_open: boolean;
        invitation_id: string | null;
        invitee_pseudo: string | null;
        invitee_bib_number: number | null;
        invitee_bib_color: string | null;
        expires_at: string | null;
        takes_over_at: string | null;
      };
      return {
        leagueName: row.league_name,
        leaving: {
          pseudo: row.leaving_pseudo,
          bib: bibOf(row.leaving_bib_number, row.leaving_bib_color),
        },
        leavingIsOwner: row.leaving_is_owner,
        mercatoOpen: row.mercato_open,
        numbers: numbers(row),
        pending:
          row.invitation_id && row.invitee_pseudo && row.expires_at
            ? {
                id: row.invitation_id,
                invitee: {
                  pseudo: row.invitee_pseudo,
                  bib: bibOf(row.invitee_bib_number, row.invitee_bib_color),
                },
                expiresAt: iso(row.expires_at),
                takesOverAt: isoOrNull(row.takes_over_at),
              }
            : null,
      };
    },

    async invite(leagueId, leavingId, pseudo) {
      const { error } = await client.rpc("invite_manager_replacement", {
        p_league: leagueId,
        p_leaving: leavingId,
        p_pseudo: pseudo,
      });
      if (!error) return "invited";
      return refusal(error, [
        "not_allowed",
        "active",
        "refused",
        "mercato_not_open",
        "member",
        "unknown_player",
        "pending",
        "season_over",
      ]);
    },

    async cancel(invitationId) {
      const { error } = await client.rpc("cancel_manager_replacement", {
        p_invitation: invitationId,
      });
      if (!error) return "cancelled";
      return refusal(error, ["not_allowed"]);
    },

    async received() {
      const { data, error } = await client.rpc("my_manager_replacement_invitations");
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return (
        data as (NumbersRow & {
          id: string;
          league_id: string;
          league_name: string;
          leaving_pseudo: string;
          leaving_bib_number: number;
          leaving_bib_color: string;
          leaving_is_owner: boolean;
          expires_at: string;
          takes_over_at: string | null;
        })[]
      ).map((row) => ({
        id: row.id,
        leagueId: row.league_id,
        leagueName: row.league_name,
        leaving: {
          pseudo: row.leaving_pseudo,
          bib: bibOf(row.leaving_bib_number, row.leaving_bib_color),
        },
        leavingIsOwner: row.leaving_is_owner,
        numbers: numbers(row),
        expiresAt: iso(row.expires_at),
        takesOverAt: isoOrNull(row.takes_over_at),
      }));
    },

    async notices() {
      const { data, error } = await client.rpc("my_manager_replacement_notices");
      if (error) throw new UseCaseError("LEAGUES_UNAVAILABLE");
      return (
        data as {
          id: string;
          league_id: string;
          league_name: string;
          invitee_pseudo: string;
          invitee_bib_number: number;
          invitee_bib_color: string;
          notice_until: string;
        }[]
      ).map((row) => ({
        id: row.id,
        leagueId: row.league_id,
        leagueName: row.league_name,
        invitee: {
          pseudo: row.invitee_pseudo,
          bib: bibOf(row.invitee_bib_number, row.invitee_bib_color),
        },
        noticeUntil: iso(row.notice_until),
      }));
    },

    async replaceable(leagueId) {
      const { data, error } = await client.rpc("manager_replaceable", { p_league: leagueId });
      if (error) {
        if (error.code === "22P02") return [];
        throw new UseCaseError("LEAGUES_UNAVAILABLE");
      }
      return (data as { user_id: string }[]).map((row) => row.user_id);
    },

    async answer(invitationId, accept) {
      const { data, error } = await client.rpc("answer_manager_replacement", {
        p_invitation: invitationId,
        p_accept: accept,
      });
      if (!error) return { leagueId: data as string };
      // A blocked account (FT081) has no right to a team.
      const outcome = refusal(error, [
        "not_allowed",
        "expired",
        "member",
        "season_over",
        "unknown_player",
        "notice",
      ]);
      return outcome === "unknown_player" ? "not_allowed" : outcome;
    },

    async takeovers(leagueId) {
      const { data, error } = await client.rpc("manager_takeovers", { p_league: leagueId });
      if (error) {
        if (error.code === "22P02") return [];
        throw new UseCaseError("LEAGUES_UNAVAILABLE");
      }
      return (data as { user_id: string; from_pseudo: string | null; at: string }[]).map(
        (row) => ({ userId: row.user_id, fromPseudo: row.from_pseudo, at: iso(row.at) }),
      );
    },
  };
}
