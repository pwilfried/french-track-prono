import { describe, expect, it } from "vitest";

import type { AdminLogRepository, LoggedMerge } from "@/application/list-admin-actions";

/** The merge `actMerge` does: two namesakes, the Belgian one disappears. */
export const MERGED: LoggedMerge = {
  name: "Contrat Homonyme",
  into: "Contrat Homonyme",
  intoCountry: "FRA",
  lost: {
    countryCode: "BEL",
    gender: "F",
    birthDate: "2001-02-03",
    managerPrice: null,
    wikidataId: null,
    worldAthleticsId: null,
    disciplines: ["800 m", "1500 m"],
    records: [{ discipline: "800 m", kind: "pr", surface: "outdoor", mark: "1:59.10" }],
  },
};

/**
 * Two events of their own; `act` makes the admin enter the start list of one of them (a real
 * back-office action, which the log must record); `actReversible` makes them do a reversible
 * action that changes nothing others could see (a value of the scale set to itself); `actMerge`
 * makes them merge two athletes of their own (`MERGED`).
 */
export type AdminLogWorld = {
  adminId: string;
  adminPseudo: string;
  eventIds: [string, string];
  act: (eventId: string) => Promise<void>;
  actReversible: () => Promise<void>;
  actMerge: () => Promise<void>;
  admin: AdminLogRepository;
  player: AdminLogRepository;
};

/** Contract of the AdminLogRepository port, run against the in-memory fake AND Supabase. */
export function adminLogRepositoryContract(name: string, world: () => Promise<AdminLogWorld>) {
  describe(`AdminLogRepository contract: ${name}`, () => {
    it("shows an admin who did what on which event, newest first", async () => {
      const w = await world();
      await w.act(w.eventIds[0]);
      await w.act(w.eventIds[1]);

      const lines = await w.admin.list({ adminId: w.adminId }, 50);

      expect(lines.map((l) => l.event?.id)).toEqual([w.eventIds[1], w.eventIds[0]]);
      expect(lines[0]).toMatchObject({
        kind: "set_start_list",
        admin: { id: w.adminId, pseudo: w.adminPseudo },
        size: 4,
        reversible: false,
        undoneBy: null,
      });
    });

    it("filters by category and by date", async () => {
      const w = await world();
      await w.act(w.eventIds[0]);

      const results = await w.admin.list({ adminId: w.adminId, category: "results" }, 50);
      const security = await w.admin.list({ adminId: w.adminId, category: "security" }, 50);
      const future = await w.admin.list({ adminId: w.adminId, since: "2999-01-01" }, 50);

      expect(results.map((l) => l.event?.id)).toEqual([w.eventIds[0]]);
      expect(security).toEqual([]);
      expect(future).toEqual([]);
    });

    it("undoes a reversible line once, with a line of its own", async () => {
      const w = await world();
      await w.actReversible();
      const [line] = await w.admin.list({ adminId: w.adminId }, 1);

      expect(line).toMatchObject({ reversible: true, undoneBy: null });
      expect(await w.admin.undo(line!.id)).toBe("undone");
      expect(await w.admin.undo(line!.id)).toBe("already_undone");

      const [undo, undone] = await w.admin.list({ adminId: w.adminId }, 2);
      expect(undo).toMatchObject({
        kind: line!.kind,
        undoes: line!.id,
        before: line!.after,
        after: line!.before,
      });
      expect(undone).toMatchObject({ id: line!.id, undoneBy: undo!.id });
    });

    it("tells which athletes were merged and keeps the file that disappeared", async () => {
      const w = await world();
      await w.act(w.eventIds[0]);
      await w.actMerge();

      const [merge, other] = await w.admin.list({ adminId: w.adminId }, 2);

      expect(merge).toMatchObject({ kind: "edit_athlete", merged: MERGED });
      expect(other!.merged).toBeNull();
    });

    it("does not undo a line that is not reversible", async () => {
      const w = await world();
      await w.act(w.eventIds[0]);
      const [line] = await w.admin.list({ adminId: w.adminId }, 1);

      expect(await w.admin.undo(line!.id)).toBe("not_reversible");
    });

    it("shows nothing to a player who is not admin, and does not let them undo", async () => {
      const w = await world();
      await w.actReversible();
      const [line] = await w.admin.list({ adminId: w.adminId }, 1);

      expect(await w.player.list({ adminId: w.adminId }, 50)).toEqual([]);
      expect(await w.player.undo(line!.id)).toBe("not_admin");
    });
  });
}
