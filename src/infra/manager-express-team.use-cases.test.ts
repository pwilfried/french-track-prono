import { describe, expect, it } from "vitest";

import {
  getExpressPlay,
  getOpenExpressEvening,
  saveExpressTeam,
} from "@/application/manager-express-team";

import type { ExpressFakeEvening } from "./in-memory/express-team-repository";
import { createInMemoryExpressTeamStore } from "./index";

const PRICES = [15, 12, 10, 7, 4];
const LOCK = "2030-08-13T18:15:00.000Z";
const BEFORE = new Date("2030-08-13T16:00:00Z");

/** A published evening of `events` events and `budget` credits; the third of the 100 m withdrew. */
function evening(budget: number, events: number): ExpressFakeEvening {
  return {
    id: "soiree",
    competitionName: "Meeting Express",
    city: "Lisbonne",
    budget,
    lockAt: LOCK,
    events: Array.from({ length: events }, (_, i) => ({
      eventId: `e${i}`,
      discipline: i === 0 ? "100 m" : `Épreuve ${i}`,
      gender: "F" as const,
      startsAt: LOCK,
      athletes: PRICES.map((price, n) => ({
        athleteId: `e${i}-${n + 1}`,
        name: `Athlète ${i}-${n + 1}`,
        countryCode: "FRA",
        seasonBest: null,
        price,
        withdrawn: i === 0 && n === 2,
      })),
    })),
  };
}
const pick = (event: number, n: number) => ({ eventId: `e${event}`, athleteId: `e${event}-${n}` });

function given(budget = 30, events = 3, now = BEFORE) {
  const store = createInMemoryExpressTeamStore([evening(budget, events)], { now: () => now });
  return {
    as: (userId: string | null) => ({ teams: store.session(userId) }),
    save: (userId: string | null, picks: ReturnType<typeof pick>[]) =>
      saveExpressTeam({ teams: store.session(userId) }).execute({
        id: "soiree",
        picks,
        signedIn: userId !== null,
        now,
      }),
  };
}

describe("Manager express: the player builds a team", () => {
  it("shows a visitor the evening and its prices, and asks them to sign in to validate", async () => {
    // Given a published evening, when a visitor opens it
    const world = given();
    const { evening: seen, team } = await getExpressPlay(world.as(null)).execute(
      "soiree",
      false,
      BEFORE,
    );
    // Then they see the credits and the prices, no team, and validating asks for an account
    expect(seen.budget).toBe(30);
    expect(seen.events[0]?.athletes.map((a) => a.price)).toEqual(PRICES);
    expect(team).toBeNull();
    await expect(world.save(null, [pick(0, 1), pick(1, 3), pick(2, 5)])).rejects.toMatchObject({
      code: "EXPRESS_SIGN_IN",
    });
  });

  it("saves a team within the credits and lets the player change it before the lock", async () => {
    const world = given();
    expect(await world.save("lea", [pick(0, 1), pick(1, 3), pick(2, 5)])).toEqual({ spent: 29 });
    expect(await world.save("lea", [pick(0, 2), pick(1, 2), pick(2, 5)])).toEqual({ spent: 28 });
    const { team, locked } = await getExpressPlay(world.as("lea")).execute("soiree", true, BEFORE);
    expect(team).toMatchObject({ spent: 28 });
    expect(locked).toBe(false);
  });

  it("on an evening of 5 events and 50 credits, refuses a team of 51", async () => {
    const world = given(50, 5);
    await expect(
      world.save("lea", [pick(0, 1), pick(1, 1), pick(2, 3), pick(3, 4), pick(4, 5)]),
    ).rejects.toMatchObject({ code: "EXPRESS_OVER_BUDGET" });
    expect(
      await world.save("lea", [pick(0, 1), pick(1, 1), pick(2, 2), pick(3, 5), pick(4, 5)]),
    ).toEqual({ spent: 50 });
  });

  it("refuses an athlete who withdrew before the lock", async () => {
    await expect(given().save("lea", [pick(0, 3), pick(1, 5), pick(2, 5)])).rejects.toMatchObject({
      code: "EXPRESS_WITHDRAWN",
    });
  });

  it("refuses two athletes in one event", async () => {
    await expect(given().save("lea", [pick(0, 4), pick(0, 5), pick(2, 5)])).rejects.toMatchObject({
      code: "EXPRESS_TEAM_EVENTS",
    });
  });

  it("refuses any change after the lock", async () => {
    await expect(
      given(30, 3, new Date(LOCK)).save("lea", [pick(0, 1), pick(1, 3), pick(2, 5)]),
    ).rejects.toMatchObject({ code: "EXPRESS_LOCKED" });
  });

  it("does not find an evening that is not published", async () => {
    await expect(
      getExpressPlay(given().as("lea")).execute("brouillon", true, BEFORE),
    ).rejects.toMatchObject({ code: "EXPRESS_NOT_FOUND" });
  });
});

describe("Manager express: the home offers the open evening", () => {
  it("offers the evening with its own credits and athletes, and notes a composed team", async () => {
    // Given an evening of 40 credits and 4 events
    const world = given(40, 4);
    // When a player without a team opens the home
    const before = await getOpenExpressEvening(world.as("anne")).execute(true);
    // Then the line reads the evening's own settings
    expect(before).toMatchObject({ id: "soiree", budget: 40, events: 4, composed: false });
    // When they validate a team
    await world.save("anne", [pick(0, 1), pick(1, 5), pick(2, 5), pick(3, 5)]);
    // Then the line knows it, and a visitor is never marked as having a team
    expect((await getOpenExpressEvening(world.as("anne")).execute(true))?.composed).toBe(true);
    expect((await getOpenExpressEvening(world.as(null)).execute(false))?.composed).toBe(false);
  });

  it("offers nothing once the evening is locked", async () => {
    const world = given(30, 3, new Date("2030-08-13T19:00:00Z"));
    expect(await getOpenExpressEvening(world.as("anne")).execute(true)).toBeNull();
  });
});
