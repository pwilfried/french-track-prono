import type { SupabaseClient } from "@supabase/supabase-js";

import type { ConsentRepository } from "@/application/consents";
import { UseCaseError } from "@/application/errors";
import { LEGAL_TEXTS, type LegalText } from "@/domain/consent";

const fail = (): never => {
  throw new UseCaseError("CONSENTS_UNAVAILABLE");
};

type Row = { kind: string; version: string; accepted_at: string };

const isLegalText = (kind: string): kind is LegalText =>
  (LEGAL_TEXTS as readonly string[]).includes(kind);

/** The client must carry the player's session: a player reads and adds only their own rows. */
export function createSupabaseConsentRepository(client: SupabaseClient): ConsentRepository {
  return {
    async listMine(userId) {
      const { data, error } = await client
        .from("consents")
        .select("kind, version, accepted_at")
        .eq("user_id", userId)
        .returns<Row[]>();
      if (error) fail();
      return (data ?? []).flatMap((row) =>
        isLegalText(row.kind)
          ? [{ text: row.kind, version: row.version, acceptedAt: new Date(row.accepted_at) }]
          : [],
      );
    },

    async accept(_userId, texts) {
      // The database writes for the signed-in player, with its own date (accept_legal_texts).
      const { error } = await client.rpc("accept_legal_texts", {
        p_kinds: texts.map((t) => t.text),
        p_versions: texts.map((t) => t.version),
      });
      if (error) fail();
    },
  };
}
