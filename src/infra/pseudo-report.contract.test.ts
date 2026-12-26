import { describe, it } from "vitest";

import { sql } from "./contract/database";
import { pseudoReportContract } from "./contract/pseudo-report.contract";
import { signedInPlayer } from "./contract/test-player";
import { createInMemoryPseudoReportStore, createSupabasePseudoReportRepository } from "./index";

const newPseudo = () => `Cible ${crypto.randomUUID().slice(0, 13)}`;

pseudoReportContract("in-memory fake", async () => {
  const store = createInMemoryPseudoReportStore();
  const targetPseudo = newPseudo();
  store.setPseudo("me", "Moi");
  store.setPseudo("other", "Autre");
  store.setPseudo("target", targetPseudo);
  return {
    player: store.session("me"),
    other: store.session("other"),
    playerPseudo: "Moi",
    targetPseudo,
    async renameTarget() {
      const pseudo = newPseudo();
      store.setPseudo("target", pseudo);
      return pseudo;
    },
    async addPlayers(count) {
      const pseudos = Array.from({ length: count }, newPseudo);
      pseudos.forEach((pseudo) => store.setPseudo(pseudo, pseudo));
      return pseudos;
    },
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  pseudoReportContract("Supabase (local)", async () => {
    const [player, other, target] = await Promise.all([
      signedInPlayer(url, key),
      signedInPlayer(url, key),
      signedInPlayer(url, key),
    ]);
    const pseudoOf = (id: string) => sql(`select pseudo from profiles where id = '${id}'`);
    return {
      player: createSupabasePseudoReportRepository(player.client),
      other: createSupabasePseudoReportRepository(other.client),
      playerPseudo: pseudoOf(player.userId),
      targetPseudo: pseudoOf(target.userId),
      async renameTarget() {
        const pseudo = newPseudo();
        sql(`update profiles set pseudo = '${pseudo}' where id = '${target.userId}'`);
        return pseudo;
      },
      async addPlayers(count) {
        const pseudos = Array.from({ length: count }, newPseudo);
        const values = pseudos.map((p) => `(gen_random_uuid(), '${p}')`).join(", ");
        sql(`with v(id, pseudo) as materialized (values ${values}),
          u as (insert into auth.users (id, email)
                select id, id || '@example.test' from v returning id)
          insert into profiles (id, pseudo, age_confirmed_at)
          select v.id, v.pseudo, now() from v join u on u.id = v.id`);
        return pseudos;
      },
    };
  });
} else {
  describe("Supabase pseudo report repository", () => {
    const message = "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set";
    if (process.env.REQUIRE_SUPABASE_TESTS) {
      it("has a local Supabase configured", () => {
        throw new Error(message);
      });
    } else {
      it.skip(`is skipped: ${message}`, () => {});
    }
  });
}
