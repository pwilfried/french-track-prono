import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import type { SuggestionRepository } from "@/application/suggestions";

export type SuggestionWorld = {
  me: { userId: string; suggestions: SuggestionRepository };
  /** Another player, to check privacy. */
  other: { userId: string; suggestions: SuggestionRepository };
  admin: SuggestionRepository;
};

const idea = (text: string) => ({ kind: "idea" as const, text, page: "/accueil" });

/** Contract of the SuggestionRepository port (#1349). */
export function suggestionRepositoryContract(name: string, world: () => Promise<SuggestionWorld>) {
  describe(`SuggestionRepository contract: ${name}`, () => {
    it("lists what the player sent, newest first, received and without reply", async () => {
      const { me } = await world();
      await me.suggestions.send(me.userId, idea("Première idée pour l'app"));
      await me.suggestions.send(me.userId, { kind: "bug", text: "Un bug sur la page", page: null });

      const mine = await me.suggestions.listMine(me.userId);
      expect(mine.map((s) => [s.kind, s.text, s.page, s.status, s.reply])).toEqual([
        ["bug", "Un bug sur la page", null, "received", null],
        ["idea", "Première idée pour l'app", "/accueil", "received", null],
      ]);
    });

    it("refuses the sixth suggestion of the day", async () => {
      const { me } = await world();
      for (let i = 1; i <= 5; i += 1)
        await me.suggestions.send(me.userId, idea(`Idée numéro ${i}`));
      await expect(me.suggestions.send(me.userId, idea("Idée numéro 6"))).rejects.toEqual(
        new UseCaseError("SUGGESTION_LIMIT"),
      );
    });

    it("keeps the suggestions private to their author and the admins", async () => {
      const { me, other, admin } = await world();
      await me.suggestions.send(me.userId, idea("Une idée privée pour l'app"));

      expect(await other.suggestions.listMine(me.userId)).toEqual([]);
      expect(await other.suggestions.listAll()).toBe("not_admin");
      const all = await admin.listAll();
      if (all === "not_admin") throw new Error("the admin reads the inbox");
      expect(all.some((s) => s.text === "Une idée privée pour l'app")).toBe(true);
    });

    it("lets only an admin change the status and reply", async () => {
      const { me, other, admin } = await world();
      await me.suggestions.send(me.userId, idea("Une idée à faire vite"));
      const [{ id }] = await me.suggestions.listMine(me.userId);

      expect(await other.suggestions.setStatus(id, "done", null)).toBe("not_admin");
      await admin.setStatus(id, "done", "C'est en ligne !");

      const [mine] = await me.suggestions.listMine(me.userId);
      expect([mine.status, mine.reply]).toEqual(["done", "C'est en ligne !"]);
    });

    it("says when the suggestion is unknown", async () => {
      const { admin } = await world();
      await expect(
        admin.setStatus("00000000-0000-0000-0000-000000000000", "done", null),
      ).rejects.toEqual(new UseCaseError("SUGGESTION_UNKNOWN"));
    });
  });
}
