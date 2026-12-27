import { describe, expect, it } from "vitest";

import type { MomentReactionRepository } from "@/application/moment-reactions";

import { TEST_OUTFIT } from "./test-player";

/**
 * A league `leagueId` with two members, and one perfect podium moment
 * (`momentKey`). `member` and `friend` as the members, `outsider` as a
 * player outside the league. `friendPseudo` names the friend.
 */
export type MomentReactionWorld = {
  member: MomentReactionRepository;
  friend: MomentReactionRepository;
  outsider: MomentReactionRepository;
  leagueId: string;
  momentKey: string;
  friendPseudo: string;
};

/** Contract of the MomentReactionRepository port, run against the in-memory fake AND Supabase. */
export function momentReactionContract(name: string, world: () => Promise<MomentReactionWorld>) {
  describe(`MomentReactionRepository contract: ${name}`, () => {
    it("adds an emoji once per sort and player, then removes it", async () => {
      const w = await world();
      expect(await w.friend.addReaction(w.leagueId, w.momentKey, "record")).toBe("done");
      expect(await w.friend.addReaction(w.leagueId, w.momentKey, "record")).toBe("done");
      expect(await w.friend.addReaction(w.leagueId, w.momentKey, "clap")).toBe("done");
      const listed = await w.member.list(w.leagueId);
      expect(listed.map((r) => [r.kind, r.code, r.mine]).sort()).toEqual([
        ["emoji", "clap", false],
        ["emoji", "record", false],
      ]);
      expect(listed[0]).toMatchObject({
        momentKey: w.momentKey,
        pseudo: w.friendPseudo,
        outfit: TEST_OUTFIT,
      });

      expect(await w.friend.removeReaction(w.leagueId, w.momentKey, "record")).toBe("done");
      expect((await w.friend.list(w.leagueId)).map((r) => [r.code, r.mine])).toEqual([
        ["clap", true],
      ]);
    });

    it("keeps one preset message per player and moment: the second replaces the first", async () => {
      const w = await world();
      await w.friend.sendMessage(w.leagueId, w.momentKey, "well_played");
      await w.friend.sendMessage(w.leagueId, w.momentKey, "rematch");
      const listed = await w.member.list(w.leagueId);
      expect(listed.map((r) => [r.kind, r.code])).toEqual([["message", "rematch"]]);
    });

    it("refuses a player outside the league, and shows them nothing", async () => {
      const w = await world();
      await w.friend.addReaction(w.leagueId, w.momentKey, "photo_finish");
      expect(await w.outsider.addReaction(w.leagueId, w.momentKey, "record")).toBe("refused");
      expect(await w.outsider.sendMessage(w.leagueId, w.momentKey, "bad_luck")).toBe("refused");
      expect(await w.outsider.list(w.leagueId)).toEqual([]);
    });

    it("refuses a moment that does not exist", async () => {
      const w = await world();
      expect(await w.friend.addReaction(w.leagueId, "streak:nobody:5:x", "record")).toBe("refused");
    });

    it("takes one report per player and item, known to the one who sent it", async () => {
      const w = await world();
      await w.friend.sendMessage(w.leagueId, w.momentKey, "catching_up");
      const [message] = await w.member.list(w.leagueId);
      expect(await w.member.report(message.id)).toBe("done");
      expect(await w.member.report(message.id)).toBe("done");
      expect((await w.member.list(w.leagueId))[0].reported).toBe(true);
      expect((await w.friend.list(w.leagueId))[0].reported).toBe(false);
      expect(await w.member.report(crypto.randomUUID())).toBe("unknown");
    });
  });
}
