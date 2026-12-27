import type { SupabaseClient } from "@supabase/supabase-js";

import { UseCaseError } from "@/application/errors";
import type {
  InboxSuggestion,
  MySuggestion,
  SuggestionRepository,
} from "@/application/suggestions";
import { isSuggestionKind, isSuggestionStatus } from "@/domain/suggestion";

import { throwIfSuspended } from "./suspended-player";

const fail = (): never => {
  throw new UseCaseError("SUGGESTIONS_UNAVAILABLE");
};

type Row = {
  id: string;
  kind: string;
  body: string;
  page: string | null;
  status: string;
  reply: string | null;
  created_at: string;
};

/** A row the app knows how to show; a kind or status it does not know is left out. */
function toSuggestion(row: Row): MySuggestion[] {
  const { kind, status } = row;
  if (!isSuggestionKind(kind) || !isSuggestionStatus(status)) return [];
  return [
    {
      id: row.id,
      kind,
      text: row.body,
      page: row.page,
      status,
      reply: row.reply,
      createdAt: new Date(row.created_at),
    },
  ];
}

/**
 * The client must carry the session: a player sends and reads their own suggestions
 * (send_suggestion, row level security), an admin reads them all and reviews them
 * (admin_suggestions, admin_set_suggestion_status: 42501 for a player).
 */
export function createSupabaseSuggestionRepository(client: SupabaseClient): SuggestionRepository {
  return {
    async send(_userId, suggestion) {
      // The database writes for the signed-in player, with its own date and the daily limit.
      const { error } = await client.rpc("send_suggestion", {
        p_kind: suggestion.kind,
        p_body: suggestion.text,
        p_page: suggestion.page,
      });
      throwIfSuspended(error);
      if (error?.code === "FT065") throw new UseCaseError("SUGGESTION_LIMIT");
      if (error?.code === "22023") throw new UseCaseError("SUGGESTION_INVALID");
      if (error) fail();
    },

    async listMine(userId) {
      const { data, error } = await client
        .from("suggestions")
        .select("id, kind, body, page, status, reply, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .returns<Row[]>();
      if (error) fail();
      return (data ?? []).flatMap(toSuggestion);
    },

    async listAll() {
      const { data, error } = await client.rpc("admin_suggestions");
      if (error?.code === "42501") return "not_admin";
      if (error) fail();
      return ((data ?? []) as (Row & { pseudo: string | null })[]).flatMap((row): InboxSuggestion[] =>
        toSuggestion(row).map((s) => ({ ...s, pseudo: row.pseudo })),
      );
    },

    async setStatus(id, status, reply) {
      const { error } = await client.rpc("admin_set_suggestion_status", {
        p_id: id,
        p_status: status,
        p_reply: reply,
      });
      if (error?.code === "42501") return "not_admin";
      // FT066, or an id that is not a uuid: the suggestion is not there.
      if (error?.code === "FT066" || error?.code === "22P02") {
        throw new UseCaseError("SUGGESTION_UNKNOWN");
      }
      if (error?.code === "22023") throw new UseCaseError("SUGGESTION_INVALID");
      if (error) fail();
    },
  };
}
