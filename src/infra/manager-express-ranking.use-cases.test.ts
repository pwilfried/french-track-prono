import { describe, expect, it } from "vitest";

import {
  expressEventsLeft,
  expressScoredTeam,
  getExpressPlay,
  getExpressRanking,
  getExpressTeamOf,
  saveExpressTeam,
} from "@/application/manager-express-team";
import { UseCaseError } from "@/application/errors";

import type { ExpressFakeEvening } from "./in-memory/express-team-repository";
import { createInMemoryExpressTeamStore } from "./index";

const PRICES = [15, 12, 10, 7, 4];
const LOCK = "2030-08-13T18:15:00.000Z";

/** A published evening of 30 credits and three events, five athletes each at 15 to 4 credits. */
const evening: ExpressFakeEvening = {
  id: "soiree",
  competitionName: "Meeting Express",
  city: "Lisbonne",
  budget: 30,
  lockAt: LOCK,
  events: [0, 1, 2].map((i) => ({
    eventId: `e${i}`,
    discipline: `Épreuve ${i}`,
    gender: "F" as const,
    startsAt: LOCK,
    athletes: PRICES.map((price, n) => ({
      athleteId: `e${i}-${n + 1}`,
      name: `Athlète ${i}-${n + 1}`,
      countryCode: "FRA",
      seasonBest: null,
      price,
      withdrawn: false,
    })),
  })),
};
const pick = (event: number, n: number) => ({ eventId: `e${event}`, athleteId: `e${event}-${n}` });

/** Teams saved before the lock, then the evening starts. Ana and Bob share a league. */
async function given(teams: Record<string, [number, number, number]>) {
  let now = new Date("2030-08-13T16:00:00Z");
  const store = createInMemoryExpressTeamStore([evening], {
    now: () => now,
    pseudos: { ana: "Ana", bob: "Bob", cid: "Cid", dan: "Dan" },
    leagues: [["ana", "bob"]],
  });
  for (const [player, [a, b, c]] of Object.entries(teams))
    await saveExpressTeam({ teams: store.session(player) }).execute({
      id: "soiree",
      picks: [pick(0, a), pick(1, b), pick(2, c)],
      signedIn: true,
      now,
    });
  now = new Date("2030-08-13T18:16:00Z");
  return {
    place: (event: number, n: number, place: number) =>
      store.enterResult(`e${event}`, `e${event}-${n}`, { status: "ok", place }),
    dns: (event: number, n: number) =>
      store.enterResult(`e${event}`, `e${event}-${n}`, { status: "dns", place: null }),
    cancel: (event: number) => store.cancelEvent(`e${event}`),
    clear: (event: number, n: number) => store.enterResult(`e${event}`, `e${event}-${n}`, null),
    ranking: (player: string, leagues = false) =>
      getExpressRanking({ teams: store.session(player) }).execute({
        id: "soiree",
        userId: player,
        leagues,
      }),
    play: (player: string) =>
      getExpressPlay({ teams: store.session(player) }).execute("soiree", true, now),
    teamOf: async (viewer: string, player: string) => {
      const teams = store.session(viewer);
      const seen = await teams.evening("soiree");
      return getExpressTeamOf({ teams }).execute({ evening: seen!, userId: player });
    },
    visitor: () =>
      getExpressRanking({ teams: store.session(null) }).execute({
        id: "soiree",
        userId: "",
        leagues: false,
      }),
  };
}

const rows = (view: Awaited<ReturnType<Awaited<ReturnType<typeof given>>["ranking"]>>) =>
  view.lines.map((l) => [l.rank, l.pseudo, l.points, l.showSpent ? l.spent : null]);

describe("Manager express: the points and the ranking of the evening", () => {
  it("puts the player who spent fewer credits ahead at equal points, and says the credits", async () => {
    // Given Ana (29 credits) and Bob (28 credits) with the same points
    const w = await given({ ana: [1, 3, 5], bob: [2, 2, 5], cid: [5, 5, 5] });
    w.place(0, 1, 1);
    w.place(0, 2, 2);
    w.place(1, 2, 1);
    w.place(1, 3, 2);
    // When Ana opens the ranking
    const view = await w.ranking("ana");
    // Then Bob is ahead, both lines say their credits, Cid has nothing
    expect(rows(view)).toEqual([
      [1, "Bob", 17, 28],
      [2, "Ana", 17, 29],
      [3, "Cid", 0, null],
    ]);
    expect(view.me).toMatchObject({ rank: 2, points: 17 });
  });

  it("ranks the same points and the same credits ex aequo", async () => {
    const w = await given({ ana: [2, 2, 5], bob: [2, 2, 5], cid: [3, 3, 3] });
    w.place(0, 2, 1);
    expect(rows(await w.ranking("cid"))).toEqual([
      [1, "Ana", 10, null],
      [1, "Bob", 10, null],
      [3, "Cid", 0, null],
    ]);
  });

  it("scores each athlete of the team by their place, after each result", async () => {
    const w = await given({ ana: [1, 3, 5] });
    w.place(0, 1, 3);
    w.dns(1, 3);
    const { evening: seen, team } = await w.play("ana");
    const scored = expressScoredTeam(seen, team!);
    expect(scored.map((s) => s.points)).toEqual([5, 0, 0]);
    expect(expressEventsLeft(seen)).toBe(1);
    expect((await w.ranking("ana")).me?.points).toBe(5);
  });

  it("no longer counts a cancelled event as left to run", async () => {
    // Given a locked evening with one event run and two to come
    const w = await given({ ana: [1, 3, 5] });
    w.place(0, 1, 1);
    expect(expressEventsLeft((await w.play("ana")).evening)).toBe(2);
    // When the last one is cancelled
    w.cancel(2);
    // Then one event is left, and the athlete's line knows theirs is cancelled
    const { evening: seen, team } = await w.play("ana");
    expect(expressEventsLeft(seen)).toBe(1);
    const scored = expressScoredTeam(seen, team!);
    expect(scored.map((s) => [s.event.cancelled, s.points])).toEqual([
      [false, 10],
      [false, 0],
      [true, 0],
    ]);
  });

  it("changes the points when a result is corrected, and counts nothing for an event called off", async () => {
    const w = await given({ ana: [1, 3, 5], bob: [2, 2, 5] });
    w.place(0, 1, 1);
    w.place(0, 2, 6);
    w.place(0, 1, 6);
    w.place(0, 2, 1);
    expect(rows(await w.ranking("ana"))).toEqual([
      [1, "Bob", 10, null],
      [2, "Ana", 1, null],
    ]);
    // The event is called off: its results go, the credits stay those of the locked team
    w.clear(0, 1);
    w.clear(0, 2);
    const view = await w.ranking("ana");
    expect(view.lines.map((l) => [l.pseudo, l.points, l.spent])).toEqual([
      ["Bob", 0, 28],
      ["Ana", 0, 29],
    ]);
  });

  it("keeps the players of my leagues with « Mes ligues », and says when I have no league", async () => {
    const w = await given({ ana: [1, 3, 5], bob: [2, 2, 5], cid: [5, 5, 5] });
    const mine = await w.ranking("ana", true);
    expect(mine.lines.map((l) => l.pseudo)).toEqual(["Bob", "Ana"]);
    expect(mine.hasLeague).toBe(true);
    const alone = await w.ranking("cid", true);
    expect(alone.lines.map((l) => l.pseudo)).toEqual(["Cid"]);
    expect(alone.hasLeague).toBe(false);
  });

  it("shows the ranking to signed-in players only", async () => {
    const w = await given({ ana: [1, 3, 5] });
    await expect(w.visitor()).rejects.toThrowError(new UseCaseError("EXPRESS_SIGN_IN"));
  });

  it("shows the team of a player of my leagues with its points, never the team of another", async () => {
    // Given Ana and Bob, who share a league, and Cid, who shares none
    const w = await given({ ana: [1, 3, 5], bob: [2, 2, 5], cid: [5, 5, 5] });
    w.place(0, 2, 1);
    // When Ana opens Bob's team, then Cid's
    const bob = await w.teamOf("ana", "bob");
    // Then she sees Bob's athletes and what each brings, and nothing of Cid's
    expect(bob?.map((s) => [s.athlete.athleteId, s.points])).toEqual([
      ["e0-2", 10],
      ["e1-2", 0],
      ["e2-5", 0],
    ]);
    expect(await w.teamOf("ana", "cid")).toBeNull();
  });
});
