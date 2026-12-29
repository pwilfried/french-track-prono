import { describe, expect, it } from "vitest";

import type { CompetitionAdminRepository } from "@/application/create-competition";
import type { CompetitionEditRepository } from "@/application/edit-competition";

type Repository = CompetitionAdminRepository & CompetitionEditRepository;

/** An admin, a player, and ways to have someone predict an event and to let its lock pass. */
export type CompetitionEditWorld = {
  admin: Repository;
  player: Repository;
  predict: (eventSlug: string) => Promise<void>;
  /** As if the lock of this event, now past, had been typed before its time. */
  typedInTime: (eventSlug: string) => Promise<void>;
};

/** Contract of the CompetitionEditRepository port, run against the in-memory fake AND Supabase. */
export function competitionEditRepositoryContract(
  name: string,
  world: () => Promise<CompetitionEditWorld>,
) {
  describe(`CompetitionEditRepository contract: ${name}`, () => {
    it("leads each round to the next one, and lets the admin choose between two", async () => {
      const w = await world();
      const tag = Math.random().toString(36).slice(2, 8);
      const slug = (await w.admin.create({
        slug: `rounds-${tag}`,
        name: `Test rounds ${tag}`,
        scope: "france",
        venue: "outdoor",
        city: null,
        countryCode: null,
        startsOn: "2099-06-10",
        endsOn: "2099-06-11",
      })) as string;
      const add = (round: "final" | "semi" | "series", name: string) =>
        w.admin.addEvent(slug, {
          slug: `${slug}-${name}`,
          discipline: "100 m",
          gender: "F",
          round,
          startsAt: "2099-06-10T18:35:00.000Z",
          lockAt: "2099-06-10T18:30:00.000Z",
        }) as Promise<string>;
      const heat = await add("series", "heat");
      const final = await add("final", "final");
      expect(await w.admin.nextRounds(heat)).toEqual([
        { slug: final, round: "final", startsAt: "2099-06-10T18:35:00.000Z", chosen: true },
      ]);
      expect(await w.admin.nextRounds(final)).toEqual([]);

      const semi1 = await add("semi", "semi-1");
      const chosen = async () =>
        (await w.admin.nextRounds(heat)).map((r) => [r.slug, r.chosen] as const);
      expect(await chosen()).toEqual([[semi1, true]]);
      const toChoose = async () =>
        (await w.admin.find(slug))!.eventList.filter((e) => e.nextToChoose).map((e) => e.slug);
      expect(await toChoose()).toEqual([]);

      const semi2 = await add("semi", "semi-2");
      expect(await chosen()).toEqual([
        [semi1, false],
        [semi2, false],
      ]);
      expect(await toChoose()).toEqual([heat]);

      expect(await w.player.setNextRound(heat, semi2)).toBe("not_admin");
      expect(await w.admin.setNextRound(heat, final)).toBe("unknown");
      expect(await w.admin.setNextRound(heat, semi2)).toBe("saved");
      expect(await chosen()).toEqual([
        [semi1, false],
        [semi2, true],
      ]);
      expect(await toChoose()).toEqual([]);

      await w.admin.removeEvent(semi2);
      expect(await chosen()).toEqual([[semi1, true]]);
      await w.admin.remove(slug);
    });

    const setUp = async (w: CompetitionEditWorld) => {
      const tag = Math.random().toString(36).slice(2, 8);
      const slug = (await w.admin.create({
        slug: `edit-${tag}`,
        name: `Test edit ${tag}`,
        scope: "france",
        venue: "outdoor",
        city: null,
        countryCode: null,
        startsOn: "2099-06-10",
        endsOn: "2099-06-11",
      })) as string;
      // Two races: a heat of the same one would keep the predicted final closed (#3048).
      const event = (round: "final" | "series", n: number, discipline: string) =>
        w.admin.addEvent(slug, {
          slug: `${slug}-f-100m-${n}`,
          discipline,
          gender: "F",
          round,
          startsAt: "2099-06-10T18:35:00.000Z",
          lockAt: "2099-06-10T18:30:00.000Z",
        }) as Promise<string>;
      return {
        slug,
        free: await event("series", 1, "200 m"),
        predicted: await event("final", 2, "100 m"),
      };
    };

    it("lets the admin correct a competition and move an event", async () => {
      const w = await world();
      const { slug, free } = await setUp(w);

      expect(
        await w.admin.update(slug, {
          name: "Test edit bis",
          scope: "international",
          venue: "indoor",
          city: "Lyon",
          countryCode: "FRA",
          startsOn: "2099-06-10",
          endsOn: "2099-06-12",
        }),
      ).toBe("saved");
      expect(
        await w.admin.updateEvent(free, {
          round: "final",
          startsAt: "2099-06-11T18:35:00.000Z",
          lockAt: "2099-06-11T18:30:00.000Z",
          reopen: false,
          reason: null,
        }),
      ).toBe("saved");

      const file = await w.admin.find(slug);
      expect(file).toMatchObject({
        name: "Test edit bis",
        scope: "international",
        venue: "indoor",
        city: "Lyon",
      });
      expect(file?.eventList.find((e) => e.slug === free)).toMatchObject({
        round: "final",
        startsAt: "2099-06-11T18:35:00.000Z",
      });
      await w.admin.removeEvent(free);
      await w.admin.remove(slug);
    });

    it("moves every event of a competition by whole days, at the same Paris time", async () => {
      const w = await world();
      const { slug, free, predicted } = await setUp(w);
      await w.predict(predicted);

      expect(await w.player.shiftEvents(slug, 7)).toBe("not_admin");
      expect(await w.admin.shiftEvents(`${slug}-none`, 7)).toBe("unknown");
      expect(await w.admin.shiftEvents(slug, 7)).toBe("saved");

      const moved = (await w.admin.find(slug))?.eventList.map((e) => [e.slug, e.startsAt]);
      expect(new Map(moved as [string, string][])).toEqual(
        new Map([
          [free, "2099-06-17T18:35:00.000Z"],
          [predicted, "2099-06-17T18:35:00.000Z"],
        ]),
      );
    });

    it("keeps what was predicted, deletes the rest, and refuses a player", async () => {
      const w = await world();
      const { slug, free, predicted } = await setUp(w);
      await w.predict(predicted);
      const move = {
        startsAt: "2099-06-10T18:35:00.000Z",
        lockAt: "2099-06-10T18:30:00.000Z",
        reopen: false,
        reason: null,
      };

      expect(await w.player.removeEvent(free)).toBe("not_admin");
      expect(await w.admin.updateEvent(predicted, { round: "semi", ...move })).toBe(
        "has_predictions",
      );
      expect(await w.admin.removeEvent(predicted)).toBe("has_predictions");
      expect(await w.admin.remove(slug)).toBe("has_predictions");
      expect(await w.admin.removeEvent(free)).toBe("saved");
      expect(await w.admin.removeEvent(free)).toBe("unknown");
      expect((await w.admin.find(slug))?.eventList.map((e) => e.slug)).toEqual([predicted]);
    });

    it("keeps the first lock of a published competition once passed, whatever moves then", async () => {
      const w = await world();
      const { slug } = await setUp(w);
      const add = (n: number, lockAt: string) =>
        w.admin.addEvent(slug, {
          slug: `${slug}-f-200m-${n}`,
          discipline: "200 m",
          gender: "F",
          round: "final",
          startsAt: lockAt,
          lockAt,
        }) as Promise<string>;
      const firstLock = async () =>
        (await w.admin.list()).find((c) => c.slug === slug)?.firstLockAt ?? null;
      const FIRST = "2000-06-10T18:30:00.000Z";
      const first = await add(1, FIRST);
      const second = await add(2, "2000-06-10T19:30:00.000Z");
      expect(await firstLock()).toBeNull();

      await w.typedInTime(first);
      await w.admin.publish(slug);
      await w.admin.updateEvent(first, {
        round: "final",
        startsAt: "2099-06-10T18:30:00.000Z",
        lockAt: "2099-06-10T18:30:00.000Z",
        reopen: true,
        reason: "Storm",
      });
      expect(await firstLock()).toBe(FIRST);

      await w.admin.removeEvent(second);
      await add(3, "2000-06-09T18:30:00.000Z");
      expect(await firstLock()).toBe(FIRST);
      await w.admin.remove(slug);
    });

    it("keeps no first lock from a date mistyped in the past, once corrected (#2565)", async () => {
      const w = await world();
      const { slug } = await setUp(w);
      await w.admin.publish(slug);
      const mistyped = (n: number) =>
        w.admin.addEvent(slug, {
          slug: `${slug}-f-200m-${n}`,
          discipline: "200 m",
          gender: "F",
          round: "final",
          startsAt: "2000-06-10T18:30:00.000Z",
          lockAt: "2000-06-10T18:30:00.000Z",
        }) as Promise<string>;
      const firstLock = async () =>
        (await w.admin.list()).find((c) => c.slug === slug)?.firstLockAt ?? null;

      const moved = await mistyped(1);
      await w.admin.updateEvent(moved, {
        round: "final",
        startsAt: "2099-06-10T18:30:00.000Z",
        lockAt: "2099-06-10T18:30:00.000Z",
        reopen: true,
        reason: "Wrong year",
      });
      expect(await firstLock()).toBeNull();

      await w.admin.removeEvent(await mistyped(2));
      expect(await firstLock()).toBeNull();
      await w.admin.remove(slug);
    });

    it("keeps the first lock typed in time while an older one, typed late, stays in place (#2604)", async () => {
      const w = await world();
      const { slug } = await setUp(w);
      await w.admin.publish(slug);
      const add = (n: number, lockAt: string) =>
        w.admin.addEvent(slug, {
          slug: `${slug}-f-200m-${n}`,
          discipline: "200 m",
          gender: "F",
          round: "final",
          startsAt: lockAt,
          lockAt,
        }) as Promise<string>;
      const putOff = (event: string) =>
        w.admin.updateEvent(event, {
          round: "final",
          startsAt: "2099-06-10T18:30:00.000Z",
          lockAt: "2099-06-10T18:30:00.000Z",
          reopen: true,
          reason: "Storm",
        });
      const firstLock = async () =>
        (await w.admin.list()).find((c) => c.slug === slug)?.firstLockAt ?? null;
      const IN_TIME = "2000-06-10T19:30:00.000Z";
      const late = await add(1, "2000-06-10T18:30:00.000Z");
      const inTime = await add(2, IN_TIME);
      await w.typedInTime(inTime);

      await putOff(inTime);
      expect(await firstLock()).toBe(IN_TIME);
      await putOff(late);
      expect(await firstLock()).toBe(IN_TIME);
      await w.admin.remove(slug);
    });

    it("changes a locked event only with a reason (« Corriger une erreur »)", async () => {
      const w = await world();
      const { slug } = await setUp(w);
      const past = (await w.admin.addEvent(slug, {
        slug: `${slug}-f-200m`,
        discipline: "200 m",
        gender: "F",
        round: "final",
        startsAt: "2000-06-10T18:35:00.000Z",
        lockAt: "2000-06-10T18:30:00.000Z",
      })) as string;
      const change = {
        round: "final" as const,
        startsAt: "2000-06-10T19:05:00.000Z",
        lockAt: "2000-06-10T19:00:00.000Z",
        reopen: false,
      };

      expect(await w.admin.updateEvent(past, { ...change, reason: null })).toBe("locked");
      expect((await w.admin.find(slug))?.eventList.find((e) => e.slug === past)?.startsAt).toBe(
        "2000-06-10T18:35:00.000Z",
      );
      expect(await w.admin.updateEvent(past, { ...change, reason: "Wrong time" })).toBe("saved");
      expect((await w.admin.find(slug))?.eventList.find((e) => e.slug === past)?.startsAt).toBe(
        "2000-06-10T19:05:00.000Z",
      );
      await w.admin.remove(slug);
    });
  });
}
