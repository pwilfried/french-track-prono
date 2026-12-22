import { describe, expect, it } from "vitest";

import type { ClubAdminRepository } from "@/application/club-admin";

export type ClubAdminWorld = {
  admin: ClubAdminRepository;
  notAdmin: ClubAdminRepository;
  /** A club a player typed, not validated yet; returns its id. */
  playerClub(name: string): Promise<string>;
  /** A player chooses this club. */
  playerOn(clubId: string): Promise<void>;
  /** `count` imported clubs named `<prefix> 0001`…; returns a clean-up that deletes them. */
  importClubs(prefix: string, count: number): Promise<() => Promise<void>>;
};

// Letters only, 16 per character: a digit becomes g to p (the old "x" for every digit made
// "Zcxxxxxx" common enough for two tests of one run to collide).
const tag = () =>
  `Zc${crypto
    .randomUUID()
    .slice(0, 6)
    .replace(/[0-9]/g, (d) => String.fromCharCode(103 + Number(d)))}`;

/** Contract of the ClubAdminRepository port (#366), run against the fake AND Supabase. */
export function clubAdminContract(name: string, world: () => Promise<ClubAdminWorld>) {
  describe(`ClubAdminRepository contract: ${name}`, () => {
    it("lists the clubs to validate first, then validates one", async () => {
      const w = await world();
      const t = tag();
      const id = await w.playerClub(`Foulées ${t}`);

      const pending = await w.admin.list(t, true);
      expect(pending !== "not_admin" && pending.map((c) => c.id)).toEqual([id]);
      expect(await w.admin.validate(id)).toBe("done");
      expect(await w.admin.list(t, true)).toEqual([]);
      const all = await w.admin.list(t, false);
      expect(all !== "not_admin" && all[0]).toMatchObject({ id, validated: true });
    });

    it("finds a club whose words are in another order than the query", async () => {
      const w = await world();
      const t = tag();
      const id = await w.playerClub(`Foulées ${t} Athlé`);

      const found = await w.admin.list(`athle foulees ${t}`, false);
      expect(found !== "not_admin" && found.map((c) => c.id)).toEqual([id]);
    });

    it("creates, renames and deletes a club", async () => {
      const w = await world();
      const t = tag();
      const id = await w.admin.save(null, { name: `Club ${t}`, city: "Ici", department: "75" });
      expect(typeof id === "string" && id.length > 10).toBe(true);
      if (id === "not_admin" || id === "unknown" || id === "banned") return;

      expect(await w.admin.save(id, { name: `Stade ${t}`, city: "Là", department: "13" })).toBe(id);
      const found = await w.admin.list(t, false);
      expect(found !== "not_admin" && found[0]).toMatchObject({
        id,
        name: `Stade ${t}`,
        city: "Là",
        department: "13",
        source: "admin",
        validated: true,
      });

      expect(await w.admin.remove(id)).toBe("done");
      expect(await w.admin.remove(id)).toBe("unknown");
      expect(await w.admin.list(t, false)).toEqual([]);
    });

    it("merges a duplicate into the right club with its players", async () => {
      const w = await world();
      const t = tag();
      const typed = await w.playerClub(`AC ${t}`);
      const right = await w.admin.save(null, {
        name: `Athletic Club ${t}`,
        city: "",
        department: "",
      });
      if (typeof right !== "string" || right === "not_admin") throw new Error("not created");
      await w.playerOn(typed);

      expect(await w.admin.merge(typed, typed)).toBe("same");
      expect(await w.admin.merge(typed, right)).toBe(1);
      expect(await w.admin.merge(typed, right)).toBe("unknown");
      const left = await w.admin.list(t, false, 5000);
      expect(left !== "not_admin" && left.map((c) => [c.id, c.playerCount])).toEqual([[right, 1]]);
      expect(left !== "not_admin" && Date.parse(left[0]!.createdAt) > 0).toBe(true);
      expect(await w.notAdmin.merge(right, typed)).toBe("not_admin");
    });

    it("lists the merges made into a club and undoes the last one", async () => {
      const w = await world();
      const t = tag();
      const typed = await w.playerClub(`AC ${t}`);
      const right = await w.admin.save(null, {
        name: `Athletic Club ${t}`,
        city: "",
        department: "",
      });
      if (typeof right !== "string" || right === "not_admin") throw new Error("not created");
      await w.playerOn(typed);
      expect(await w.admin.merge(typed, right)).toBe(1);

      const merges = await w.admin.merges(right);
      expect(merges !== "not_admin" && merges.map((m) => [m.name, m.players])).toEqual([
        [`AC ${t}`, 1],
      ]);
      expect(await w.notAdmin.undo(typed)).toBe("not_admin");
      expect(await w.notAdmin.merges(right)).toBe("not_admin");

      expect(await w.admin.undo(typed)).toBe("done");
      // Back as before: the club exists with its player, and the merge is no longer listed.
      const back = await w.admin.list(t, false, 5000);
      expect(back !== "not_admin" && back.map((c) => [c.id, c.playerCount])).toEqual(
        expect.arrayContaining([
          [typed, 1],
          [right, 0],
        ]),
      );
      expect(await w.admin.merges(right)).toEqual([]);
      expect(await w.admin.undo(typed)).toBe("unknown");
    });

    it("undoes a validation", async () => {
      const w = await world();
      const t = tag();
      const id = await w.playerClub(`Foulées ${t}`);
      expect(await w.admin.validate(id)).toBe("done");
      expect(await w.admin.undo(id)).toBe("done");
      const pending = await w.admin.list(t, true);
      expect(pending !== "not_admin" && pending.map((c) => c.id)).toEqual([id]);
    });

    it("lists every club past the 1,000 rows of one API answer", async () => {
      const w = await world();
      const t = tag();
      const cleanUp = await w.importClubs(t, 1001);
      try {
        const all = await w.admin.list(t, false, "all");
        if (all === "not_admin") throw new Error("not admin");
        expect(all).toHaveLength(1001);
        expect(new Set(all.map((c) => c.id)).size).toBe(1001);
        expect(all.at(-1)?.name).toBe(`${t} 1001`);
        expect(await w.notAdmin.list(t, false, "all")).toBe("not_admin");
      } finally {
        await cleanUp();
      }
    });

    it("refuses banned words and a player who is not admin", async () => {
      const w = await world();
      expect(
        await w.admin.save(null, { name: "Club Officiel FFA", city: "", department: "" }),
      ).toBe("banned");
      expect(await w.notAdmin.list("", false)).toBe("not_admin");
      expect(await w.notAdmin.save(null, { name: "Club", city: "", department: "" })).toBe(
        "not_admin",
      );
    });
  });
}
