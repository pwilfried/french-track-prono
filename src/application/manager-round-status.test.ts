import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { managerRoundStatus } from "./manager-round-status";

const player = (userId: string, pseudo: string) => ({ userId, pseudo, outfit: DEFAULT_OUTFIT });
const participants = [
  player("u1", "Gazelle"),
  player("u2", "Fusée"),
  player("u3", "Moi"),
  player("u4", "Comète"),
];

describe("managerRoundStatus", () => {
  it("lists the players who finished the round first, then the ones still bidding, marking the player", () => {
    // Given four participants, two of whom finished the round, the player last
    const finishedBy = ["u4", "u3"];
    // When the player looks at the round
    const status = managerRoundStatus({ participants, finishedBy, me: "u3" });
    // Then the ones who finished come first, in join order, then the others
    expect(status.players).toEqual([
      { userId: "u3", pseudo: "Moi", finished: true, me: true },
      { userId: "u4", pseudo: "Comète", finished: true, me: false },
      { userId: "u1", pseudo: "Gazelle", finished: false, me: false },
      { userId: "u2", pseudo: "Fusée", finished: false, me: false },
    ]);
    // And the player waits for the others, by pseudo
    expect(status.waiting).toEqual(["Gazelle", "Fusée"]);
  });

  it("waits for nobody once every participant finished, and never for the player", () => {
    const all = managerRoundStatus({ participants, finishedBy: ["u1", "u2", "u4"], me: "u3" });
    expect(all.waiting).toEqual([]);
    expect(all.players.at(-1)).toMatchObject({ userId: "u3", finished: false, me: true });
  });

  it("ignores a user who finished but is no longer among the participants", () => {
    const status = managerRoundStatus({ participants, finishedBy: ["gone"], me: "u3" });
    expect(status.players.map((p) => p.userId)).toEqual(["u1", "u2", "u3", "u4"]);
  });
});
