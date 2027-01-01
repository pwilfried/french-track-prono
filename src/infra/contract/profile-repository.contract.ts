import { describe, expect, it } from "vitest";

import type { Profile, ProfileRepository } from "@/application/create-profile";

export type Player = { userId: string; profiles: ProfileRepository };

/**
 * Contract of the ProfileRepository port, run against the in-memory fake AND the real Supabase adapter.
 * `newPlayer()` gives a new signed-in player: the real database only accepts a profile
 * written by the player it belongs to.
 */
export function profileRepositoryContract(name: string, newPlayer: () => Promise<Player>) {
  const pseudo = () => `Joueur ${crypto.randomUUID().slice(0, 8)}`;
  const profileOf = (player: Player, name = pseudo()): Profile => ({
    userId: player.userId,
    pseudo: name,
    bib: { number: 42, color: "red" },
    ageConfirmedAt: new Date("2026-11-06T12:00:00.000Z"),
  });

  describe(`ProfileRepository contract: ${name}`, () => {
    it("does not take a new player for an admin", async () => {
      const player = await newPlayer();
      await player.profiles.create(profileOf(player));

      expect(await player.profiles.isAdmin(player.userId)).toBe(false);
    });

    it("finds nothing for a player without profile", async () => {
      const player = await newPlayer();

      expect(await player.profiles.find(player.userId)).toBeNull();
    });

    it("finds the profile that was created", async () => {
      const player = await newPlayer();
      const profile = profileOf(player);

      expect(await player.profiles.create(profile)).toBe("created");

      expect(await player.profiles.find(player.userId)).toEqual(profile);
    });

    it("finds the pseudos of several players in one read, and skips the unknown", async () => {
      const first = await newPlayer();
      const second = await newPlayer();
      const stranger = await newPlayer();
      const a = profileOf(first);
      const b = profileOf(second);
      await first.profiles.create(a);
      await second.profiles.create(b);

      const found = await first.profiles.findPseudos([
        first.userId,
        second.userId,
        stranger.userId,
      ]);

      expect(found.get(first.userId)).toBe(a.pseudo);
      expect(found.get(second.userId)).toBe(b.pseudo);
      expect(found.has(stranger.userId)).toBe(false);
    });

    it("refuses a pseudo taken by another player, whatever the case", async () => {
      const first = await newPlayer();
      const second = await newPlayer();
      const taken = pseudo();
      await first.profiles.create(profileOf(first, taken));

      expect(await second.profiles.create(profileOf(second, taken.toUpperCase()))).toBe(
        "pseudo_taken",
      );
      expect(await second.profiles.find(second.userId)).toBeNull();
    });

    it("refuses a pseudo taken by another player, without its accent or with a separator", async () => {
      const first = await newPlayer();
      const second = await newPlayer();
      const id = crypto.randomUUID().slice(0, 8);
      await first.profiles.create(profileOf(first, `Méthodique ${id}`));

      for (const variant of [`Methodique ${id}`, `Méthodique_${id}`]) {
        expect(await second.profiles.create(profileOf(second, variant))).toBe("pseudo_taken");
      }
      await second.profiles.create(profileOf(second));
      expect(await second.profiles.update(second.userId, { pseudo: `Methodique ${id}` })).toBe(
        "pseudo_taken",
      );
    });

    it("lets a player write their own pseudo with another accent", async () => {
      const player = await newPlayer();
      const id = crypto.randomUUID().slice(0, 8);
      await player.profiles.create(profileOf(player, `Méthodique ${id}`));

      expect(await player.profiles.update(player.userId, { pseudo: `Methodique ${id}` })).toBe(
        "updated",
      );
    });

    it("refuses a second profile for the same player", async () => {
      const player = await newPlayer();
      await player.profiles.create(profileOf(player));

      expect(await player.profiles.create(profileOf(player))).toBe("profile_exists");
    });

    it("changes my pseudo, keeps my bib, but refuses a pseudo already taken", async () => {
      const player = await newPlayer();
      const other = await newPlayer();
      const taken = pseudo();
      await player.profiles.create(profileOf(player));
      await other.profiles.create(profileOf(other, taken));
      const before = await player.profiles.find(player.userId);

      const fresh = pseudo();
      expect(await player.profiles.update(player.userId, { pseudo: fresh })).toBe("updated");
      expect(await player.profiles.find(player.userId)).toMatchObject({
        pseudo: fresh,
        bib: before!.bib,
      });
      expect(await player.profiles.update(player.userId, { pseudo: taken.toUpperCase() })).toBe(
        "pseudo_taken",
      );
    });

    it("lets two players wear the same bib", async () => {
      const first = await newPlayer();
      const second = await newPlayer();

      expect(await first.profiles.create(profileOf(first))).toBe("created");
      expect(await second.profiles.create(profileOf(second))).toBe("created");
    });

    it("deletes my account: my profile is gone and my pseudo is free again", async () => {
      const player = await newPlayer();
      const other = await newPlayer();
      const mine = pseudo();
      await player.profiles.create(profileOf(player, mine));

      await player.profiles.deleteMine(player.userId);

      expect(await other.profiles.find(player.userId)).toBeNull();
      expect(await other.profiles.create(profileOf(other, mine))).toBe("created");
    });
  });
}
