import { describe, expect, it } from "vitest";

import type { ManagerReplacementRepository } from "@/application/manager-replacement";

import { TEST_OUTFIT } from "./test-player";

/**
 * A Manager league whose mercato is open, with three participants (the creator, the player who
 * goes, another one), and two players outside it: the invitee and a stranger. No matchday is
 * played and nobody bid: every participant is inactive until `activate` (#2263).
 */
export type ReplacementWorld = {
  leagueId: string;
  leavingId: string;
  leavingPseudo: string;
  creatorId: string;
  creatorPseudo: string;
  inviteePseudo: string;
  inviteeId: string;
  participantId: string;
  /** Makes a participant active: a bid won at the mercato. */
  activate(userId: string): Promise<void>;
  leaving: ManagerReplacementRepository;
  creator: ManagerReplacementRepository;
  participant: ManagerReplacementRepository;
  invitee: ManagerReplacementRepository;
  stranger: ManagerReplacementRepository;
};

/** The contract of the ManagerReplacementRepository port (#1984), for the fake and Supabase. */
export function managerReplacementContract(name: string, world: () => Promise<ReplacementWorld>) {
  describe(`ManagerReplacementRepository (${name})`, () => {
    it("hands a team over to an invitee who accepts, and only to them", async () => {
      const w = await world();

      // Only the player who goes, the creator or the admin reads and hands over the place.
      expect(await w.invitee.place(w.leagueId, w.leavingId)).toBe("not_allowed");
      expect(await w.participant.search(w.leagueId, w.leavingId, w.inviteePseudo)).toBe(
        "not_allowed",
      );
      expect(await w.participant.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe(
        "not_allowed",
      );

      // The search: by pseudo, pseudo and outfit only, participants shown as such.
      const found = await w.leaving.search(w.leagueId, w.leavingId, w.inviteePseudo);
      expect(found).toEqual([
        expect.objectContaining({ pseudo: w.inviteePseudo, member: false, outfit: TEST_OUTFIT }),
      ]);
      expect(Object.keys((found as object[])[0]).sort()).toEqual(["member", "outfit", "pseudo"]);
      expect(await w.leaving.search(w.leagueId, w.leavingId, w.creatorPseudo)).toEqual([
        expect.objectContaining({ pseudo: w.creatorPseudo, member: true }),
      ]);
      expect(await w.leaving.search(w.leagueId, w.leavingId, w.leavingPseudo)).toEqual([]);
      expect(await w.leaving.invite(w.leagueId, w.leavingId, w.creatorPseudo)).toBe("member");

      // One invitation at a time; the player who goes sees it waiting.
      expect(await w.leaving.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("invited");
      expect(await w.leaving.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("pending");
      const place = await w.leaving.place(w.leagueId, w.leavingId);
      if (place === "not_allowed") throw new Error("the player who goes reads their place");
      expect(place.leaving).toEqual({ pseudo: w.leavingPseudo, outfit: TEST_OUTFIT });
      expect(place.pending?.invitee).toEqual({ pseudo: w.inviteePseudo, outfit: TEST_OUTFIT });

      // The invitee reads the numbers, not the athletes.
      const [received] = await w.invitee.received();
      expect(received).toMatchObject({
        leagueId: w.leagueId,
        leaving: { pseudo: w.leavingPseudo, outfit: TEST_OUTFIT },
        leavingIsOwner: false,
        numbers: { members: 3 },
        takesOverAt: null,
      });
      // The player asked to go: no notice to show them.
      expect(await w.leaving.notices()).toEqual([]);
      expect(await w.stranger.received()).toEqual([]);

      // Nobody else accepts it; the invitee accepts once.
      expect(await w.stranger.answer(received.id, true)).toBe("not_allowed");
      expect(await w.invitee.answer(received.id, true)).toEqual({ leagueId: w.leagueId });
      expect(await w.invitee.answer(received.id, true)).toBe("expired");
      expect(await w.invitee.received()).toEqual([]);

      // The participants read who took over the team.
      expect(await w.creator.takeovers(w.leagueId)).toEqual([
        expect.objectContaining({ userId: w.inviteeId, fromPseudo: w.leavingPseudo }),
      ]);
      expect(await w.leaving.takeovers(w.leagueId)).toEqual([]);
    });

    it("lets the creator withdraw an invitation, which then cannot be accepted", async () => {
      const w = await world();
      expect(await w.creator.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("invited");
      const [received] = await w.invitee.received();
      expect(await w.participant.cancel(received.id)).toBe("not_allowed");
      expect(await w.creator.cancel(received.id)).toBe("cancelled");
      expect(await w.creator.cancel(received.id)).toBe("cancelled");
      expect(await w.invitee.answer(received.id, true)).toBe("expired");
      const place = await w.leaving.place(w.leagueId, w.leavingId);
      expect(place !== "not_allowed" && place.pending).toBeNull();
      // A withdrawal is no refusal: the creator may invite again (#2286).
      expect(await w.creator.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("invited");
    });

    it("makes the replacement of the creator the creator", async () => {
      const w = await world();
      expect(await w.creator.invite(w.leagueId, w.creatorId, w.inviteePseudo)).toBe("invited");
      const [received] = await w.invitee.received();
      expect(received.leavingIsOwner).toBe(true);
      expect(await w.invitee.answer(received.id, true)).toEqual({ leagueId: w.leagueId });

      // The new creator may hand over any place now; the former one has none.
      const place = await w.invitee.place(w.leagueId, w.leavingId);
      expect(place !== "not_allowed" && place.leaving.pseudo).toBe(w.leavingPseudo);
      const own = await w.invitee.place(w.leagueId, w.inviteeId);
      expect(own !== "not_allowed" && own.leavingIsOwner).toBe(true);
      expect(await w.creator.place(w.leagueId, w.creatorId)).toBe("not_allowed");
    });

    it("lets the invitee decline: the player who goes stays", async () => {
      const w = await world();
      expect(await w.leaving.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("invited");
      const [received] = await w.invitee.received();
      expect(await w.invitee.answer(received.id, false)).toEqual({ leagueId: w.leagueId });
      const place = await w.leaving.place(w.leagueId, w.leavingId);
      expect(place !== "not_allowed" && place.pending).toBeNull();
      expect(await w.creator.takeovers(w.leagueId)).toEqual([]);
    });

    it("lets the creator replace an inactive player only, after a notice they may refuse", async () => {
      const w = await world();
      const everyone = [w.creatorId, w.leavingId, w.participantId].sort();
      expect((await w.creator.replaceable(w.leagueId)).sort()).toEqual(everyone);
      expect(await w.participant.replaceable(w.leagueId)).toEqual([w.participantId]);
      expect(await w.stranger.replaceable(w.leagueId)).toEqual([]);

      // An active player keeps their team.
      await w.activate(w.participantId);
      expect((await w.creator.replaceable(w.leagueId)).sort()).toEqual(
        [w.creatorId, w.leavingId].sort(),
      );
      expect(await w.creator.invite(w.leagueId, w.participantId, w.inviteePseudo)).toBe("active");

      // The inactive player is told; the invitee waits for the end of the notice.
      expect(await w.creator.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("invited");
      const [received] = await w.invitee.received();
      expect(received.takesOverAt).not.toBeNull();
      expect(await w.invitee.answer(received.id, true)).toBe("notice");
      const place = await w.creator.place(w.leagueId, w.leavingId);
      expect(place !== "not_allowed" && place.pending?.takesOverAt).toBe(received.takesOverAt);
      expect(await w.leaving.notices()).toEqual([
        expect.objectContaining({
          id: received.id,
          leagueId: w.leagueId,
          invitee: { pseudo: w.inviteePseudo, outfit: TEST_OUTFIT },
          noticeUntil: received.takesOverAt,
        }),
      ]);
      expect(await w.stranger.notices()).toEqual([]);

      // Only the player refuses; then nobody takes the team.
      expect(await w.invitee.cancel(received.id)).toBe("not_allowed");
      expect(await w.leaving.cancel(received.id)).toBe("cancelled");
      expect(await w.leaving.notices()).toEqual([]);
      expect(await w.invitee.answer(received.id, true)).toBe("expired");

      // The refusal protects the player until the next matchday locks (#2286): no link, no
      // new invitation from the creator.
      expect(await w.creator.replaceable(w.leagueId)).toEqual([w.creatorId]);
      expect(await w.creator.invite(w.leagueId, w.leavingId, w.inviteePseudo)).toBe("refused");
      expect(await w.creator.place(w.leagueId, w.leavingId)).toBe("not_allowed");
    });
  });
}
