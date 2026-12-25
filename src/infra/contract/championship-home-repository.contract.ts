import { describe, expect, it } from "vitest";

import type { ChampionshipHomeRepository } from "@/application/championship-home";

export type ChampionshipHomeHarness = {
  /** A player who has one pick of 3 athletes and no answer yet. */
  player: ChampionshipHomeRepository;
  /** The competition with both games open. */
  slug: string;
  /** A real selection published `hoursAgo`, with the player's pick in it for 3 points. */
  announce(hoursAgo: number): Promise<void>;
};

export function championshipHomeRepositoryContract(
  name: string,
  create: () => Promise<ChampionshipHomeHarness>,
) {
  describe(`ChampionshipHomeRepository contract: ${name}`, () => {
    it("gives the games still open with what the player already did", async () => {
      const { player, slug } = await create();
      const mine = (await player.mine()).find((c) => c.slug === slug);
      expect(mine?.nationalTeam).toMatchObject({
        picked: 1,
        size: 3,
        announcement: null,
        final: null,
      });
      expect(mine?.pentathlon).toMatchObject({ answered: 0, final: null });
    });

    it("gives a fresh announcement with the player's points and place", async () => {
      const { player, slug, announce } = await create();
      await announce(1);
      const mine = (await player.mine()).find((c) => c.slug === slug);
      expect(mine?.nationalTeam?.announcement).toMatchObject({
        going: 1,
        points: 3,
        rank: 1,
        players: 1,
      });
    });

    it("leaves out an old announcement", async () => {
      const { player, slug, announce } = await create();
      await announce(72);
      const mine = (await player.mine()).find((c) => c.slug === slug);
      expect(mine?.nationalTeam).toBeNull();
    });
  });
}
