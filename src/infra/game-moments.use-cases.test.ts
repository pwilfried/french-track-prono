import { describe, expect, it } from "vitest";

import type { GameEvening } from "@/domain/game-moments";
import { createInMemoryGameMomentStore } from "./in-memory/game-moment-repository";

import { getGameMoments, publishGameMoments } from "@/application/game-moments";

const evening = (day: string, before: string, after: string): GameEvening => ({
  day,
  firstOfSeason: false,
  general: {
    before: [{ id: before, points: 10, rank: 1 }],
    after: [
      { id: after, points: 30, rank: 1 },
      { id: before, points: 12, rank: 2 },
    ],
  },
  families: [],
  clubs: { before: [], after: [] },
  podiums: [],
});

const world = (evenings: GameEvening[]) =>
  createInMemoryGameMomentStore({
    competitions: { lievin: { name: "Meeting de Liévin", evenings } },
    players: { puma: { pseudo: "Agile Puma" }, bison: { pseudo: "Rapide Bison" } },
  });

describe("publishing the big moments of the game", () => {
  it("publishes the new n° 1 of an evening once, even when the points are computed again", async () => {
    // given an evening where Agile Puma takes the 1st place from Rapide Bison
    const store = world([evening("2027-02-14", "bison", "puma")]);
    const publish = publishGameMoments({ gameMoments: store.as("admin", { admin: true }) });
    // when the points are computed twice
    const first = await publish.execute({ competitionSlug: "lievin" });
    const again = await publish.execute({ competitionSlug: "lievin" });
    // then one moment is told, once
    expect(first).toBe(1);
    expect(again).toBe(0);
    expect(store.stored().map((m) => m.key)).toEqual(["new_leader:2027-02-14"]);
  });

  it("keeps the n° 1 at the end of the evening when the place changes again", async () => {
    const store = world([evening("2027-02-14", "lynx", "bison")]);
    const publish = publishGameMoments({ gameMoments: store.as("admin", { admin: true }) });
    await publish.execute({ competitionSlug: "lievin" });
    store.setEvenings("lievin", [evening("2027-02-14", "lynx", "puma")]);
    await publish.execute({ competitionSlug: "lievin" });
    expect(store.stored().map((m) => m.subjectId)).toEqual(["puma"]);
  });

  it("refuses a player who is not an admin", async () => {
    const store = world([evening("2027-02-14", "bison", "puma")]);
    await expect(
      publishGameMoments({ gameMoments: store.as("puma") }).execute({ competitionSlug: "lievin" }),
    ).rejects.toMatchObject({ code: "NOT_ADMIN" });
  });
});

describe("reading the big moments of the game", () => {
  it("shows a player without a league the moments, theirs marked as theirs", async () => {
    const store = world([evening("2027-02-14", "bison", "puma")]);
    await publishGameMoments({ gameMoments: store.as("admin", { admin: true }) }).execute({
      competitionSlug: "lievin",
    });
    const seen = await getGameMoments({ gameMoments: store.as("puma") }).execute();
    expect(seen?.hero).toMatchObject({
      kind: "new_leader",
      pseudo: "Agile Puma",
      otherPseudo: "Rapide Bison",
      isMe: true,
      competitionName: "Meeting de Liévin",
    });
    const other = await getGameMoments({ gameMoments: store.as("lynx") }).execute();
    expect(other?.hero.isMe).toBe(false);
  });

  it("never shows a blocked player", async () => {
    const store = world([evening("2027-02-14", "bison", "puma")]);
    await publishGameMoments({ gameMoments: store.as("admin", { admin: true }) }).execute({
      competitionSlug: "lievin",
    });
    store.block("puma");
    expect(await getGameMoments({ gameMoments: store.as("lynx") }).execute()).toBeNull();
  });
});
