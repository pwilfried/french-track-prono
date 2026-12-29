import { describe, expect, it } from "vitest";

import type { ManagerBidRepository } from "@/application/manager-bids";
import type { ManagerDraftRepository } from "@/application/manager-drafts";
import type { ManagerRevealRepository } from "@/application/manager-reveal";

/**
 * A league with a budget of 100 and its mercato open, two participants, an outsider, two athletes
 * of the catalogue priced 10 and 20 (and a third one at 50 nobody bids on), and a league not open
 * yet the first participant is also in. A team of one athlete is compliant.
 */
export type ManagerBidWorld = {
  leagueId: string;
  closedLeagueId: string;
  first: ManagerBidRepository;
  second: ManagerBidRepository;
  outsider: ManagerBidRepository;
  firstId: string;
  secondId: string;
  /** The same three players' view of the closed rounds (#604). */
  reveals: Record<"first" | "second" | "outsider", ManagerRevealRepository>;
  /** The same three players' draft of bids (#1167). */
  drafts: Record<"first" | "second" | "outsider", ManagerDraftRepository>;
  cheap: string;
  dear: string;
  /** Lets the time of the open round pass and runs the close of the rounds (#423). */
  closeRound: () => Promise<void>;
  restore: () => Promise<void>;
};

/** Contract of the ManagerBidRepository port, run against the in-memory fake AND Supabase. */
export function managerBidContract(name: string, world: () => Promise<ManagerBidWorld>) {
  describe(`ManagerBidRepository contract: ${name}`, () => {
    it("keeps each player's bids secret, at the price at least and within the budget", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.leagueId, w.cheap, 30)).toBe("placed");
        expect(await w.first.place(w.leagueId, w.dear, 19)).toBe("below_price");
        expect(await w.first.place(w.leagueId, w.dear, 71)).toBe("over_budget");
        expect(await w.first.place(w.leagueId, w.dear, 70)).toBe("placed");
        expect(await w.second.place(w.leagueId, w.cheap, 50)).toBe("placed");

        const mine = await w.first.mine(w.leagueId);
        if (mine === "not_member") throw new Error("the participant reads their bids");
        expect(mine.budget).toBe(100);
        expect(mine.mercatoOpen).toBe(true);
        expect(mine.bids.map((b) => [b.athleteId, b.amount]).sort()).toEqual(
          [
            [w.cheap, 30],
            [w.dear, 70],
          ].sort(),
        );
        const theirs = await w.second.mine(w.leagueId);
        if (theirs === "not_member") throw new Error("the second participant reads their bids");
        expect(theirs.bids.map((b) => [b.athleteId, b.amount])).toEqual([[w.cheap, 50]]);

        expect(await w.outsider.mine(w.leagueId)).toBe("not_member");
        expect(await w.outsider.place(w.leagueId, w.cheap, 10)).toBe("not_member");
      } finally {
        await w.restore();
      }
    });

    it("keeps the budget when two tabs bid at the same time (#2367)", async () => {
      const w = await world();
      try {
        const both = await Promise.all([
          w.first.place(w.leagueId, w.cheap, 60),
          w.first.place(w.leagueId, w.dear, 60),
        ]);
        expect(both.sort()).toEqual(["over_budget", "placed"]);
        const mine = await w.first.mine(w.leagueId);
        if (mine === "not_member") throw new Error("the participant reads their bids");
        expect(mine.bids.map((b) => b.amount)).toEqual([60]);
      } finally {
        await w.restore();
      }
    });

    it("moves the time of a changed bid and frees the credits of a withdrawn one", async () => {
      const w = await world();
      try {
        await w.first.place(w.leagueId, w.cheap, 30);
        const before = await w.first.mine(w.leagueId);
        await w.first.place(w.leagueId, w.cheap, 35);
        const after = await w.first.mine(w.leagueId);
        if (before === "not_member" || after === "not_member") throw new Error("a participant");
        expect(after.bids).toHaveLength(1);
        expect(Date.parse(after.bids[0]!.bidAt)).toBeGreaterThan(Date.parse(before.bids[0]!.bidAt));

        expect(await w.first.withdraw(w.leagueId, w.cheap)).toBe("withdrawn");
        expect(await w.first.place(w.leagueId, w.dear, 100)).toBe("placed");
      } finally {
        await w.restore();
      }
    });

    it("awards each athlete to the best bid at the close of a round and frees the others", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.leagueId, w.cheap, 30)).toBe("placed");
        expect(await w.second.place(w.leagueId, w.cheap, 30)).toBe("placed");
        expect(await w.second.place(w.leagueId, w.dear, 40)).toBe("placed");
        const before = await w.first.mine(w.leagueId);
        if (before === "not_member") throw new Error("a participant");
        expect(before.team).toEqual([]);

        await w.closeRound();

        const first = await w.first.mine(w.leagueId);
        const second = await w.second.mine(w.leagueId);
        if (first === "not_member" || second === "not_member") throw new Error("participants");
        expect(first.team).toEqual([{ athleteId: w.cheap, amount: 30, round: 1 }]);
        expect(second.team).toEqual([{ athleteId: w.dear, amount: 40, round: 1 }]);
        expect(first.bids).toEqual([]);
        expect(second.bids).toEqual([]);
        expect(Date.parse(first.roundEndsAt!)).toBeGreaterThan(Date.parse(before.roundEndsAt!));
        expect(await w.second.place(w.leagueId, w.cheap, 50)).toBe("taken");
      } finally {
        await w.restore();
      }
    });

    it("reveals every bid of a closed round to every participant, and its reveal once (#604)", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.leagueId, w.cheap, 30)).toBe("placed");
        expect(await w.second.place(w.leagueId, w.cheap, 20)).toBe("placed");
        expect(await w.second.place(w.leagueId, w.dear, 25)).toBe("placed");
        expect(await w.reveals.second.bidRounds(w.leagueId)).toEqual([]);
        expect(await w.reveals.second.roundBids(w.leagueId, 1)).toEqual([]);
        expect(await w.reveals.second.markRevealed(w.leagueId, 1)).toBe("not_closed");

        await w.closeRound();

        const bids = await w.reveals.second.roundBids(w.leagueId, 1);
        if (bids === "not_member") throw new Error("a participant reads the closed round");
        expect(bids.sort((a, b) => b.amount - a.amount)).toEqual([
          { userId: w.firstId, athleteId: w.cheap, amount: 30, won: true },
          { userId: w.secondId, athleteId: w.dear, amount: 25, won: true },
          { userId: w.secondId, athleteId: w.cheap, amount: 20, won: false },
        ]);
        expect(await w.reveals.first.roundBids(w.leagueId, 2)).toEqual([]);
        expect(await w.reveals.outsider.bidRounds(w.leagueId)).toBe("not_member");
        expect(await w.reveals.outsider.roundBids(w.leagueId, 1)).toBe("not_member");
        expect(await w.reveals.outsider.markRevealed(w.leagueId, 1)).toBe("not_member");

        expect(await w.reveals.second.bidRounds(w.leagueId)).toEqual([{ round: 1, seen: false }]);
        expect(await w.reveals.second.markRevealed(w.leagueId, 2)).toBe("not_closed");
        expect(await w.reveals.second.markRevealed(w.leagueId, 1)).toBe("marked");
        expect(await w.reveals.second.bidRounds(w.leagueId)).toEqual([{ round: 1, seen: true }]);
        expect(await w.reveals.first.bidRounds(w.leagueId)).toEqual([{ round: 1, seen: false }]);
      } finally {
        await w.restore();
      }
    });

    it("closes a round at once when every participant has finished it (#1084)", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.leagueId, w.cheap, 30)).toBe("placed");
        const before = await w.first.mine(w.leagueId);
        if (before === "not_member") throw new Error("a participant");
        expect(before.round).toEqual({
          round: 1,
          done: false,
          finished: 0,
          closed: 0,
          members: 2,
          finishedBy: [],
        });
        expect(await w.outsider.finishRound(w.leagueId)).toBe("not_member");
        expect(await w.first.finishRound(w.closedLeagueId)).toBe("mercato_closed");

        expect(await w.first.finishRound(w.leagueId)).toBe("finished");
        expect(await w.first.finishRound(w.leagueId)).toBe("finished");
        expect(await w.first.place(w.leagueId, w.dear, 20)).toBe("round_done");
        expect(await w.first.withdraw(w.leagueId, w.cheap)).toBe("round_done");
        const waiting = await w.first.mine(w.leagueId);
        const theirs = await w.second.mine(w.leagueId);
        if (waiting === "not_member" || theirs === "not_member") throw new Error("participants");
        expect(waiting.round).toEqual({
          round: 1,
          done: true,
          finished: 1,
          closed: 0,
          members: 2,
          finishedBy: [w.firstId],
        });
        expect(waiting.team).toEqual([]);
        // The other participant sees who finished, never their bids (#1168).
        expect(theirs.round).toEqual({
          round: 1,
          done: false,
          finished: 1,
          closed: 0,
          members: 2,
          finishedBy: [w.firstId],
        });
        expect(await w.reveals.first.bidRounds(w.leagueId)).toEqual([]);

        expect(await w.second.finishRound(w.leagueId)).toBe("finished");

        const after = await w.first.mine(w.leagueId);
        if (after === "not_member") throw new Error("a participant");
        expect(after.team).toEqual([{ athleteId: w.cheap, amount: 30, round: 1 }]);
        expect(after.round).toEqual({
          round: 2,
          done: false,
          finished: 0,
          closed: 0,
          members: 2,
          finishedBy: [],
        });
        expect(after.mercatoOpen).toBe(true);
        // Round 2 lasts its 24 hours from the early close, not from the planned end of round 1.
        // Closed at its opening, round 1 (48 h) leaves round 2 ending 24 hours before its planned end.
        const early = Date.parse(before.roundEndsAt!) - 24 * 3_600_000;
        expect(Math.abs(Date.parse(after.roundEndsAt!) - early)).toBeLessThan(3_600_000);
        expect(await w.reveals.first.bidRounds(w.leagueId)).toEqual([{ round: 1, seen: false }]);
        expect(await w.first.place(w.leagueId, w.dear, 20)).toBe("placed");
      } finally {
        await w.restore();
      }
    });

    it("lets a player with a compliant team close their own mercato, the last one ending it (#1166)", async () => {
      const w = await world();
      try {
        expect(await w.first.closeMine(w.leagueId)).toBe("team_not_compliant");
        expect(await w.outsider.closeMine(w.leagueId)).toBe("not_member");
        expect(await w.first.place(w.leagueId, w.dear, 20)).toBe("placed");
        await w.closeRound();

        // One, whose team is compliant, closes their mercato: they bid no more.
        expect(await w.first.closeMine(w.leagueId)).toBe("closed");
        expect(await w.first.closeMine(w.leagueId)).toBe("mercato_done");
        expect(await w.first.place(w.leagueId, w.cheap, 10)).toBe("mercato_done");
        expect(await w.first.finishRound(w.leagueId)).toBe("mercato_done");
        const done = await w.first.mine(w.leagueId);
        const theirs = await w.second.mine(w.leagueId);
        if (done === "not_member" || theirs === "not_member") throw new Error("participants");
        expect(done).toMatchObject({ mercatoOpen: true, mercatoClosed: false, mercatoDone: true });
        expect(theirs.mercatoDone).toBe(false);
        // The one who closed their mercato counts as finished for the others (#1166, #1168).
        expect(theirs.round).toEqual({
          round: 2,
          done: false,
          finished: 0,
          closed: 1,
          members: 2,
          finishedBy: [w.firstId],
        });
        expect(await w.second.closeMine(w.leagueId)).toBe("team_not_compliant");

        // The round no longer waits for one: two finishing it closes it.
        expect(await w.second.place(w.leagueId, w.cheap, 10)).toBe("placed");
        expect(await w.second.finishRound(w.leagueId)).toBe("finished");
        const next = await w.second.mine(w.leagueId);
        if (next === "not_member") throw new Error("a participant");
        expect(next.team).toEqual([{ athleteId: w.cheap, amount: 10, round: 2 }]);
        expect(next.round?.round).toBe(3);

        // Two closes theirs, the last one: the mercato ends.
        expect(await w.second.closeMine(w.leagueId)).toBe("closed");
        const closed = await w.second.mine(w.leagueId);
        if (closed === "not_member") throw new Error("a participant");
        expect(closed).toMatchObject({
          mercatoOpen: false,
          mercatoClosed: true,
          roundEndsAt: null,
          bids: [],
        });
        expect(await w.second.closeMine(w.leagueId)).toBe("mercato_closed");
        expect(await w.second.place(w.leagueId, w.dear, 30)).toBe("mercato_closed");
      } finally {
        await w.restore();
      }
    });

    it("closes by itself the mercato of a player who cannot recruit any more (#1166)", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.leagueId, w.dear, 100)).toBe("placed");
        await w.closeRound();

        const spent = await w.first.mine(w.leagueId);
        const other = await w.second.mine(w.leagueId);
        if (spent === "not_member" || other === "not_member") throw new Error("participants");
        expect(spent).toMatchObject({ mercatoOpen: true, mercatoDone: true });
        expect(other).toMatchObject({ mercatoOpen: true, mercatoDone: false });
        expect(await w.first.place(w.leagueId, w.cheap, 10)).toBe("mercato_done");
      } finally {
        await w.restore();
      }
    });

    it("takes no bid while the mercato of the league is not open", async () => {
      const w = await world();
      try {
        expect(await w.first.place(w.closedLeagueId, w.cheap, 10)).toBe("mercato_closed");
        expect(await w.first.withdraw(w.closedLeagueId, w.cheap)).toBe("mercato_closed");
        const mine = await w.first.mine(w.closedLeagueId);
        expect(mine).toMatchObject({
          mercatoOpen: false,
          mercatoClosed: false,
          mercatoDone: false,
          roundEndsAt: null,
          team: [],
          bids: [],
        });
        expect(await w.first.closeMine(w.closedLeagueId)).toBe("mercato_closed");
      } finally {
        await w.restore();
      }
    });

    it("keeps a draft before the mercato opens, secret and checked as a bid (#1167)", async () => {
      const w = await world();
      try {
        const draft = w.drafts.first;
        expect(await draft.place(w.closedLeagueId, w.cheap, 30)).toBe("placed");
        expect(await draft.place(w.closedLeagueId, w.dear, 19)).toBe("below_price");
        expect(await draft.place(w.closedLeagueId, w.dear, 71)).toBe("over_budget");
        expect(await draft.place(w.closedLeagueId, w.dear, 70)).toBe("placed");
        expect(await draft.withdraw(w.closedLeagueId, w.cheap)).toBe("withdrawn");
        const mine = await draft.mine(w.closedLeagueId);
        if (mine === "not_member") throw new Error("the participant reads their draft");
        expect(mine.map((l) => [l.athleteId, l.amount])).toEqual([[w.dear, 70]]);
        // No bid before the opening, and nothing to validate yet.
        expect(await w.first.mine(w.closedLeagueId)).toMatchObject({ bids: [] });
        expect(await draft.validate(w.closedLeagueId)).toBe("mercato_closed");
        expect(await w.drafts.second.mine(w.closedLeagueId)).toBe("not_member");
        expect(await w.drafts.outsider.place(w.closedLeagueId, w.cheap, 10)).toBe("not_member");
      } finally {
        await w.restore();
      }
    });

    it("turns a draft into bids of round 1 on validation, setting aside a line no longer valid", async () => {
      const w = await world();
      try {
        const draft = w.drafts.first;
        expect(await draft.place(w.leagueId, w.dear, 70)).toBe("placed");
        expect(await draft.place(w.leagueId, w.cheap, 30)).toBe("placed");
        expect(await w.drafts.second.mine(w.leagueId)).toEqual([]);
        // A bid of 40 placed meanwhile leaves no room for the line of 70.
        expect(await w.first.place(w.leagueId, w.cheap, 40)).toBe("placed");

        expect(await draft.validate(w.leagueId)).toEqual([
          { athleteId: w.dear, refusal: "over_budget" },
        ]);
        const mine = await w.first.mine(w.leagueId);
        if (mine === "not_member") throw new Error("the participant reads their bids");
        expect(mine.bids.map((b) => [b.athleteId, b.amount])).toEqual([[w.cheap, 30]]);
        expect(await draft.mine(w.leagueId)).toEqual([]);
      } finally {
        await w.restore();
      }
    });

    it("deletes a draft never validated at the close of round 1, then closes the draft", async () => {
      const w = await world();
      try {
        expect(await w.drafts.second.place(w.leagueId, w.cheap, 10)).toBe("placed");
        await w.closeRound();
        expect(await w.drafts.second.mine(w.leagueId)).toEqual([]);
        expect(await w.drafts.second.place(w.leagueId, w.cheap, 10)).toBe("draft_closed");
        expect(await w.drafts.second.validate(w.leagueId)).toBe("draft_closed");
      } finally {
        await w.restore();
      }
    });
  });
}
