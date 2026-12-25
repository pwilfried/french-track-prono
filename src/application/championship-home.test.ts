import { describe, expect, it } from "vitest";

import type { ChampionshipHomeFacts } from "@/domain/championship-home";

import { getChampionshipHomeCard } from "./championship-home";

const fake = (championships: ChampionshipHomeFacts[]) => ({ mine: async () => championships });

describe("getChampionshipHomeCard", () => {
  it("shows the player what is left to do before the lock", async () => {
    // given a player with 7 athletes of 15
    const championshipHome = fake([
      {
        slug: "mondiaux",
        name: "Mondiaux Démo",
        nationalTeam: {
          lockAt: "2027-08-02T00:00:00Z",
          picked: 7,
          size: 15,
          announcement: null,
          final: null,
        },
        pentathlon: null,
      },
    ]);
    // when they open the home
    const card = await getChampionshipHomeCard({ championshipHome }).execute({
      now: new Date("2027-07-27T00:00:00Z"),
    });
    // then the card names the championship and the team to finish
    expect(card?.name).toBe("Mondiaux Démo");
    expect(card?.lines).toMatchObject([{ game: "nationalTeam", kind: "todo", done: 7 }]);
  });

  it("shows nothing without a championship game", async () => {
    const championshipHome = fake([]);
    await expect(
      getChampionshipHomeCard({ championshipHome }).execute({ now: new Date() }),
    ).resolves.toBeNull();
  });
});
