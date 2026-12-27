import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import {
  createExpressEvening,
  getExpressEvening,
  publishExpressEvening,
  saveExpressEvening,
} from "@/application/manager-express-admin";
import type { DisciplineFamily } from "@/domain/discipline";

import { createInMemoryExpressEveningStore } from "./index";

const now = new Date("2030-08-13T10:00:00Z");
const athletes = (event: string) =>
  Array.from({ length: 7 }, (_, i) => ({
    athleteId: `${event}-${i}`,
    name: `${event} ${i}`,
    seasonBest: null,
    odds: null,
    outdoor: { sb: null, pb: null },
    indoor: { sb: null, pb: null },
  }));
const event = (eventId: string, discipline: string, family: DisciplineFamily, hour: number) => ({
  eventId,
  discipline,
  gender: "F" as const,
  family,
  unit: "time" as const,
  lowerIsBetter: true,
  otherOdds: null,
  startsAt: `2030-08-13T${hour}:00:00.000Z`,
  entrants: athletes(eventId),
});

/** Given a competition with two sprints, a distance race and a jump, and an admin. */
function given() {
  const store = createInMemoryExpressEveningStore(
    [
      {
        slug: "lisbonne",
        name: "Meeting de Lisbonne",
        startsOn: "2030-08-13",
        events: [
          event("100m", "100 m", "sprint", 18),
          event("200m", "200 m", "sprint", 19),
          event("1500m", "1500 m", "middle", 20),
          event("longueur", "Saut en longueur", "horizontal_jumps", 21),
        ],
      },
    ],
    { now: () => now },
  );
  const evenings = store.session({ isAdmin: true });
  return { evenings, player: store.session({ isAdmin: false }) };
}

const priced = (eventId: string, prices = [15, 12, 10, 7, 4]) => ({
  eventId,
  prices: prices.map((price, i) => ({ athleteId: `${eventId}-${i}`, price })),
});

const refused = async (run: Promise<unknown>) => {
  const error = await run.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(UseCaseError);
  return (error as UseCaseError).code;
};

describe("the admin prepares a Manager express evening", () => {
  it("publishes an evening with a sprint, a distance race and a field event, locked at the first start", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");

    await saveExpressEvening({ evenings }).execute(id, {
      budget: 30,
      eventCount: 3,
      events: [priced("100m"), priced("1500m"), priced("longueur")],
    });
    const { lockAt } = await publishExpressEvening({ evenings }).execute(id, now);

    expect(lockAt).toBe("2030-08-13T18:00:00.000Z");
    expect((await getExpressEvening({ evenings }).execute(id)).publishedAt).not.toBeNull();
  });

  it("refuses to publish 3 events without a distance race", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    await saveExpressEvening({ evenings }).execute(id, {
      budget: 30,
      eventCount: 3,
      events: [priced("100m"), priced("200m"), priced("longueur")],
    });

    expect(await refused(publishExpressEvening({ evenings }).execute(id, now))).toBe(
      "EXPRESS_FAMILIES",
    );
  });

  it("lets the admin pick freely beyond 3 events, with the credits of the evening", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    await saveExpressEvening({ evenings }).execute(id, {
      budget: 40,
      eventCount: 4,
      events: [priced("100m"), priced("200m"), priced("1500m"), priced("longueur")],
    });

    expect(await publishExpressEvening({ evenings }).execute(id, now)).toEqual({
      lockAt: "2030-08-13T18:00:00.000Z",
    });
  });

  it("refuses to publish when an event lacks priced athletes", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    await saveExpressEvening({ evenings }).execute(id, {
      budget: 30,
      eventCount: 3,
      events: [priced("100m"), priced("1500m", [10, 8, 6, 4]), priced("longueur")],
    });

    expect(await refused(publishExpressEvening({ evenings }).execute(id, now))).toBe(
      "EXPRESS_ATHLETES",
    );
  });

  it("refuses to publish prices that leave no real choice", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    const cheap = [1, 1, 1, 1, 1];
    await saveExpressEvening({ evenings }).execute(id, {
      budget: 30,
      eventCount: 3,
      events: [priced("100m", cheap), priced("1500m", cheap), priced("longueur", cheap)],
    });

    expect(await refused(publishExpressEvening({ evenings }).execute(id, now))).toBe(
      "EXPRESS_CHOICE",
    );
  });

  it("refuses settings out of bounds and prices that are not whole credits", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    const save = (input: Parameters<ReturnType<typeof saveExpressEvening>["execute"]>[1]) =>
      refused(saveExpressEvening({ evenings }).execute(id, input));

    expect(await save({ budget: 4, eventCount: 3, events: [] })).toBe("EXPRESS_INVALID");
    expect(await save({ budget: 30, eventCount: 6, events: [] })).toBe("EXPRESS_INVALID");
    expect(await save({ budget: 30, eventCount: 3, events: [priced("100m", [2.5])] })).toBe(
      "EXPRESS_INVALID",
    );
    expect(
      await save({ budget: 30, eventCount: 3, events: [priced("100m", [1, 2, 3, 4, 5, 6, 7])] }),
    ).toBe("EXPRESS_INVALID");
  });

  it("no longer changes the prices once the evening is published", async () => {
    const { evenings } = given();
    const { id } = await createExpressEvening({ evenings }).execute("lisbonne");
    const input = {
      budget: 30,
      eventCount: 3,
      events: [priced("100m"), priced("1500m"), priced("longueur")],
    };
    await saveExpressEvening({ evenings }).execute(id, input);
    await publishExpressEvening({ evenings }).execute(id, now);

    expect(await refused(saveExpressEvening({ evenings }).execute(id, input))).toBe(
      "EXPRESS_PUBLISHED",
    );
    expect(await refused(publishExpressEvening({ evenings }).execute(id, now))).toBe(
      "EXPRESS_PUBLISHED",
    );
  });

  it("refuses a player who is not an admin", async () => {
    const { player } = given();
    expect(await refused(createExpressEvening({ evenings: player }).execute("lisbonne"))).toBe(
      "NOT_ADMIN",
    );
  });
});
