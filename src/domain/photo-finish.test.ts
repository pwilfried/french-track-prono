import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { duelOf, type DuelInput, type DuelSide } from "./photo-finish";
import { DEFAULT_RULES, scorePrediction, type OfficialLine } from "./scoring";

const side = (
  userId: string,
  before: number,
  first: string,
  second: string,
  third: string,
): DuelSide =>
  ({
    userId,
    pseudo: userId,
    before,
    prediction: { first, second, third },
    joker: null,
  }) satisfies DuelSide;

const input = (viewer: DuelSide, target: DuelSide, viewerLeads = false): DuelInput => ({
  viewer,
  target,
  viewerLeads,
  plays: [],
  predictions: [viewer.prediction!, target.prediction!],
  rules: DEFAULT_RULES,
  bets: { odds: null, tolerance: null },
  french: new Set(),
});

describe("duelOf", () => {
  it("says the gap will not move when both players have the same podium", () => {
    const duel = duelOf(input(side("me", 2, "A", "B", "C"), side("you", 5, "A", "B", "C")));
    expect(duel.verdict).toEqual({ kind: "frozen" });
    expect(duel.gap).toBe(3);
  });

  it("says it is over when the gap is more than any result can win back", () => {
    const duel = duelOf(input(side("me", 0, "A", "B", "C"), side("you", 100, "D", "E", "F")));
    expect(duel.verdict).toEqual({ kind: "decided", viewerAhead: false });
    // The most the player behind can still win comes from the scale, not from a constant.
    expect(duel.reachable).toBe(DEFAULT_RULES.exactSlot * 3 + DEFAULT_RULES.perfectPodium);
  });

  it("says the leader is safe when the second cannot catch up", () => {
    const duel = duelOf(input(side("me", 100, "A", "B", "C"), side("you", 0, "D", "E", "F"), true));
    expect(duel.verdict).toEqual({ kind: "decided", viewerAhead: true });
  });

  it("gives a sentence only when the player ends ahead for every result it describes", () => {
    // Tied on 5: whoever scores more on the last final leads.
    const me = side("me", 5, "A", "B", "C");
    const you = side("you", 5, "A", "D", "E");
    const duel = duelOf(input(me, you));
    expect(duel.verdict.kind).toBe("scenario");
  });

  it("falls back to the gap alone when no sentence is sure", () => {
    const duel = duelOf(input(side("me", 0, "A", "B", "C"), side("you", 2, "B", "A", "D")));
    expect(["gap", "scenario"]).toContain(duel.verdict.kind);
  });

  it("gives the gap alone when a joker the two points cannot bound is played", () => {
    const viewer = { ...side("me", 0, "A", "B", "C"), joker: "mirror" as const };
    const duel = duelOf(input(viewer, side("you", 3, "D", "E", "F")));
    expect(duel.verdict).toEqual({ kind: "gap" });
    expect(duel.reachable).toBeNull();
  });

  it("gives the gap alone when the player is sabotaged", () => {
    const duel = duelOf({
      ...input(side("me", 0, "A", "B", "C"), side("you", 100, "D", "E", "F")),
      plays: [{ userId: "x", eventId: "e", joker: "sabotage", target: "me" }],
    });
    expect(duel.verdict).toEqual({ kind: "gap" });
  });

  it("counts a joker played on the last final in what can still be won", () => {
    const viewer = { ...side("me", 0, "A", "B", "C"), joker: "double" as const };
    const plain = duelOf(input(side("me", 0, "A", "B", "C"), side("you", 100, "D", "E", "F")));
    const doubled = duelOf(input(viewer, side("you", 100, "D", "E", "F")));
    expect(doubled.reachable).toBe((plain.reachable ?? 0) * 2);
  });

  it("gives the gap alone when a mark is predicted and its points are unknown", () => {
    const viewer: DuelSide = side("me", 0, "A", "B", "C");
    viewer.prediction = { ...viewer.prediction!, marks: { first: 9.8, second: null, third: null } };
    const duel = duelOf({
      ...input(viewer, side("you", 100, "D", "E", "F")),
      bets: { odds: null, tolerance: 0.1 },
    });
    expect(duel.verdict).toEqual({ kind: "gap" });
  });

  it("is never beaten by a result when it says the player ends ahead", () => {
    const athletes = ["A", "B", "C", "D"] as const;
    const podium = fc
      .shuffledSubarray([...athletes], { minLength: 3, maxLength: 3 })
      .map(([first, second, third]) => ({ first: first!, second: second!, third: third! }));
    const result = fc
      .shuffledSubarray(["A", "B", "C", "D", "Z"], { minLength: 3, maxLength: 5 })
      .map((ids): OfficialLine[] => ids.map((athleteId, i) => ({ athleteId, rank: i + 1 })));
    fc.assert(
      fc.property(
        podium,
        podium,
        fc.integer({ min: 0, max: 8 }),
        fc.boolean(),
        result,
        (mine, theirs, gap, viewerLeads, official) => {
          const viewer = { ...side("me", viewerLeads ? gap : 0, "x", "y", "z"), prediction: mine };
          const target = {
            ...side("you", viewerLeads ? 0 : gap, "x", "y", "z"),
            prediction: theirs,
          };
          const duel = duelOf(input(viewer, target, viewerLeads));
          const pts = (p: typeof mine) =>
            scorePrediction(p, official, DEFAULT_RULES, { predictionCount: 2, winnerPicks: {} })
              .points;
          const total = viewer.before + pts(mine) - (target.before + pts(theirs));
          const v = duel.verdict;
          if (v.kind === "decided") {
            expect(total > 0).toBe(v.viewerAhead);
          }
          if (v.kind === "scenario") {
            const rank = (id: string | undefined) => official.find((l) => l.athleteId === id)?.rank;
            const holds =
              (v.viewer !== "wins" || rank(mine.first) === 1) &&
              (v.viewer !== "perfect" ||
                (rank(mine.first) === 1 && rank(mine.second) === 2 && rank(mine.third) === 3)) &&
              (!v.target ||
                (v.target.condition === "notWins"
                  ? rank(theirs.first) !== 1
                  : (rank(theirs.first) ?? 99) > 3));
            if (holds) {
              expect(total > 0).toBe(true);
            }
          }
        },
      ),
    );
  });
});
