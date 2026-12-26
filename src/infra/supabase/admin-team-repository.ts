import type { SupabaseClient } from "@supabase/supabase-js";

import type { AdminTeamRepository, TeamMember } from "@/application/admin-team";
import { UseCaseError, type ErrorCode } from "@/application/errors";
import { bibOf } from "@/domain/bib";

type Row = {
  user_id: string;
  pseudo: string;
  bib_number: number;
  bib_color: string;
  is_owner: boolean;
  last_sign_in_at: string | null;
  second_factor: boolean;
};

/** What `admin_add_admin` and `admin_remove_admin` raise (#1297), as error codes. */
const ADD_ERRORS: Record<string, ErrorCode> = {
  "42501": "NOT_OWNER",
  P0002: "ADMIN_PLAYER_UNKNOWN",
  FT071: "ADMIN_ALREADY",
  FT072: "ADMIN_PLAYER_SUSPENDED",
};
const REMOVE_ERRORS: Record<string, ErrorCode> = {
  "42501": "NOT_OWNER",
  P0002: "ADMIN_UNKNOWN",
  // An id that is not a uuid: no such admin.
  "22P02": "ADMIN_UNKNOWN",
  FT073: "OWNER_NOT_REMOVABLE",
};

/** The client must carry the admin's session: the SQL functions check who calls them. */
export function createSupabaseAdminTeamRepository(client: SupabaseClient): AdminTeamRepository {
  const fail = (codes: Record<string, ErrorCode>, code: string | undefined): never => {
    throw new UseCaseError(codes[code ?? ""] ?? "ADMIN_TEAM_UNAVAILABLE", { cause: code });
  };
  return {
    async list() {
      const { data, error } = await client.rpc("admin_team");
      if (error) fail({ "42501": "NOT_ADMIN" }, error.code);
      return (data as Row[]).map(
        (row): TeamMember => ({
          id: row.user_id,
          pseudo: row.pseudo,
          bib: bibOf(row.bib_number, row.bib_color),
          role: row.is_owner ? "owner" : "admin",
          lastSignInAt: row.last_sign_in_at ? new Date(row.last_sign_in_at).toISOString() : null,
          secondFactor: row.second_factor,
        }),
      );
    },
    async add(pseudo) {
      const { error } = await client.rpc("admin_add_admin", { p_pseudo: pseudo });
      if (error) fail(ADD_ERRORS, error.code);
    },
    async remove(userId) {
      const { error } = await client.rpc("admin_remove_admin", { p_user: userId });
      if (error) fail(REMOVE_ERRORS, error.code);
    },
  };
}
