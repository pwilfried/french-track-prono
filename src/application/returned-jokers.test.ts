import { expect, it } from "vitest";

import type { LeagueJokerPlay } from "./league-jokers";
import type { League } from "./leagues";
import { getReturnedJokers } from "./returned-jokers";

const league = (id: string, name: string, competitionSlugs = ["meeting"]) =>
  ({ id, name, competitionSlugs }) as League;
const play = (joker: string, eventId: string, extra: object = {}) =>
  ({ userId: "me", joker, eventId, ...extra }) as LeagueJokerPlay;

it("tells each joker given back by the event, and whether it was played again", async () => {
  const plays: Record<string, LeagueJokerPlay[]> = {
    l1: [play("double", "pole", { failed: true }), play("double", "800m")],
    l2: [
      play("spy", "pole", { failed: true }),
      play("double", "pole", { failed: true, userId: "other" }),
      play("mirror", "800m"),
    ],
    l3: [play("double", "pole", { failed: true })],
  };
  const jokers = await getReturnedJokers({
    leagues: {
      listMine: async () => [
        league("l2", "Vauban"),
        league("l1", "Bureau"),
        league("l3", "Ailleurs", ["other"]),
      ],
    },
    jokers: { plays: async (id) => plays[id]! },
  }).execute({ userId: "me", eventId: "pole", competitionSlug: "meeting" });

  expect(jokers).toEqual([
    { leagueId: "l1", leagueName: "Bureau", joker: "double", replayed: true },
    { leagueId: "l2", leagueName: "Vauban", joker: "spy", replayed: false },
  ]);
});
