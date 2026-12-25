import { describe, expect, it } from "vitest";

import { JOKER_CUT_REASONS } from "@/domain/joker-cut";

import { messages } from "./messages.fr";

describe("the announcement of a joker stopped everywhere (#2378)", () => {
  const { announcement } = messages.leagueJokers.adminCut;

  // The database refuses more (joker_cuts, announcements): the stop would fail.
  it("fits its card, whatever the joker and the reason", () => {
    const names = [
      ...Object.values(messages.leagueJokers.name),
      ...Object.values(messages.managerJokers.name),
    ];

    for (const name of names) expect(announcement.title(name).length).toBeLessThanOrEqual(60);
    for (const reason of JOKER_CUT_REASONS) {
      expect(announcement.subtitle[reason].length).toBeLessThanOrEqual(120);
    }
  });
});
