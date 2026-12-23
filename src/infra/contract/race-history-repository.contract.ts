import { describe, expect, it } from "vitest";

import type { RaceHistoryRepository, RaceMeetingSave } from "@/application/race-history";

/**
 * `admin` is an admin of the app, `player` is not; `athleteIds` are two athletes of the catalogue
 * the test owns; `name` a meeting name no other test uses.
 */
export type RaceHistoryWorld = {
  admin: RaceHistoryRepository;
  player: RaceHistoryRepository;
  athleteIds: [string, string];
  name: string;
};

/** Contract of the RaceHistoryRepository port (#1264), run against the fake AND Supabase. */
export function raceHistoryRepositoryContract(
  name: string,
  world: () => Promise<RaceHistoryWorld>,
) {
  const meeting = (
    w: RaceHistoryWorld,
    fields: Partial<RaceMeetingSave> = {},
  ): RaceMeetingSave => ({
    meetingId: null,
    name: w.name,
    heldOn: "2025-06-01",
    level: "diamond_league",
    kind: "results",
    entries: [
      { athleteId: w.athleteIds[0], event: "100m Women" },
      { athleteId: w.athleteIds[0], event: "200m Women" },
    ],
    records: [],
    ...fields,
  });
  const historyOf = async (w: RaceHistoryWorld, athleteId: string) =>
    (await w.admin.counts(athleteId)).find((r) => r.season === 2025 && r.level === "diamond_league")
      ?.history ?? 0;

  describe(`RaceHistoryRepository contract: ${name}`, () => {
    it("creates athletes for an admin only, and never twice", async () => {
      const w = await world();
      // A name no other test uses, from the meeting name (letters only).
      const unique = `Zz${w.name.replace(/[^A-Za-z]/g, "").slice(0, 20)} Inventee`;
      const one = {
        index: 0,
        name: unique,
        countryCode: "FRA",
        gender: "F" as const,
        birthDate: null,
        slug: "zz-inventee-contract",
      };

      const withOne = meeting(w, {
        entries: [{ created: 0, event: "100m Women" }],
        create: [one],
      });

      expect(await w.player.saveMeeting(withOne)).toBe("not_admin");
      const saved = await w.admin.saveMeeting(withOne);
      expect(saved).toMatchObject({ meetingId: expect.any(String) });
      const made = (await w.admin.catalogue()).find((a) => a.name === unique);
      expect(made).toBeDefined();
      const file = await w.admin.findMeeting((saved as { meetingId: string }).meetingId);
      expect(file?.entries.map((e) => e.athleteId)).toEqual([made!.athleteId]);
      expect(
        await w.admin.saveMeeting(
          meeting(w, {
            name: `${w.name} bis`,
            create: [{ ...one, slug: "zz-inventee-contract-bis" }],
          }),
        ),
      ).toBe("duplicate");
      expect((await w.admin.listMeetings()).some((m) => m.name === `${w.name} bis`)).toBe(false);
    });

    it("undoes the athletes an import created, and only those", async () => {
      const w = await world();
      const unique = `Zz${w.name.replace(/[^A-Za-z]/g, "").slice(0, 20)} Annulee`;
      const saved = (await w.admin.saveMeeting(
        meeting(w, {
          entries: [
            { athleteId: w.athleteIds[0], event: "100m Women" },
            { created: 0, event: "100m Women" },
          ],
          create: [
            {
              index: 0,
              name: unique,
              countryCode: "FRA",
              gender: "F",
              birthDate: null,
              slug: "zz-annulee-contract",
            },
          ],
        }),
      )) as { meetingId: string };
      expect((await w.admin.catalogue()).map((a) => a.name)).toContain(unique);

      expect(await w.player.undoImport(saved.meetingId)).toBe("not_admin");
      expect(await w.admin.undoImport(saved.meetingId)).toBe("saved");

      const after = await w.admin.catalogue();
      expect(after.map((a) => a.name)).not.toContain(unique);
      expect(after.map((a) => a.athleteId)).toContain(w.athleteIds[0]);
      expect((await w.admin.findMeeting(saved.meetingId))?.entries.map((e) => e.athleteId)).toEqual(
        [w.athleteIds[0]],
      );
      expect(await w.admin.undoImport(saved.meetingId)).toBe("unknown");
    });

    it("keeps no athlete nor variant of a meeting it refuses", async () => {
      const w = await world();
      const unique = `Zz${w.name.replace(/[^A-Za-z]/g, "").slice(0, 20)} Refusee`;
      const variant = `Zz${w.name.replace(/[^A-Za-z]/g, "").slice(0, 20)} Variante`;
      await w.admin.saveMeeting(meeting(w));

      expect(
        await w.admin.saveMeeting(
          meeting(w, {
            kind: "start_list",
            entries: [{ created: 0, event: "100m Women" }],
            create: [
              {
                index: 0,
                name: unique,
                countryCode: "FRA",
                gender: "F",
                birthDate: null,
                slug: "zz-refusee-contract",
              },
            ],
            variants: [{ athleteId: w.athleteIds[1], name: variant }],
          }),
        ),
      ).toBe("results_kept");
      const names = (await w.admin.catalogue()).map((a) => a.name);
      expect(names).not.toContain(unique);
      expect(names).not.toContain(variant);
    });

    it("counts one race per meeting for an athlete of several events", async () => {
      const w = await world();

      const saved = await w.admin.saveMeeting(meeting(w));

      expect(saved).toMatchObject({ meetingId: expect.any(String) });
      expect(await historyOf(w, w.athleteIds[0])).toBe(1);
      const id = (saved as { meetingId: string }).meetingId;
      expect((await w.admin.listMeetings()).map((m) => m.meetingId)).toContain(id);
      expect((await w.admin.findMeeting(id))?.entries.map((e) => e.event).sort()).toEqual([
        "100m Women",
        "200m Women",
      ]);
    });

    it("refuses a player who imports a meeting or corrects a count", async () => {
      const w = await world();

      expect(await w.player.saveMeeting(meeting(w))).toBe("not_admin");
      expect(await w.player.setCount(w.athleteIds[0], 2025, "diamond_league", 3)).toBe("not_admin");
      expect(await historyOf(w, w.athleteIds[0])).toBe(0);
    });

    it("replaces a start list with the results of the same meeting, never the other way", async () => {
      const w = await world();
      await w.admin.saveMeeting(
        meeting(w, {
          kind: "start_list",
          entries: [
            { athleteId: w.athleteIds[0], event: "100m Women" },
            { athleteId: w.athleteIds[1], event: "100m Women" },
          ],
        }),
      );

      await w.admin.saveMeeting(meeting(w, { name: w.name.toUpperCase() }));

      expect(await historyOf(w, w.athleteIds[1])).toBe(0);
      expect(await w.admin.saveMeeting(meeting(w, { kind: "start_list" }))).toBe("results_kept");
    });

    it("keeps the admin's correction apart from the count", async () => {
      const w = await world();
      await w.admin.saveMeeting(meeting(w));

      expect(await w.admin.setCount(w.athleteIds[0], 2025, "diamond_league", 4)).toBe("saved");

      const row = (await w.admin.counts(w.athleteIds[0])).find(
        (r) => r.season === 2025 && r.level === "diamond_league",
      );
      expect(row).toMatchObject({ history: 1, adjustment: 3 });
    });

    it("proposes the PB read in a file until the admin handles it", async () => {
      const w = await world();
      await w.admin.saveMeeting(
        meeting(w, {
          records: [{ athleteId: w.athleteIds[0], discipline: "100 m", kind: "pr", mark: "10.92" }],
        }),
      );

      expect(await w.admin.proposals(w.athleteIds[0])).toEqual([
        { discipline: "100 m", kind: "pr", mark: "10.92", meetingName: w.name },
      ]);
      await w.admin.dismissProposal(w.athleteIds[0], "100 m", "pr");
      expect(await w.admin.proposals(w.athleteIds[0])).toEqual([]);
    });

    it("forgets the races of a deleted meeting", async () => {
      const w = await world();
      const saved = (await w.admin.saveMeeting(meeting(w))) as { meetingId: string };

      expect(await w.admin.deleteMeeting(saved.meetingId)).toBe("saved");

      expect(await historyOf(w, w.athleteIds[0])).toBe(0);
      expect(await w.admin.findMeeting(saved.meetingId)).toBeNull();
    });
  });
}
