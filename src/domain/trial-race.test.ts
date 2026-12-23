import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DEFAULT_RULES, type ScoringRules } from "./scoring";
import { TRIAL_LANES, scoreTrial, shuffledFinish, togglePick, trialVerdict } from "./trial-race";

/** Lane i finishes at place inOrder[i]: lane 0 wins, lane 1 is 2nd, and so on. */
const inOrder = [1, 2, 3, 4, 5];
const { exactSlot, wrongPlace, perfectPodium } = DEFAULT_RULES;

describe("togglePick", () => {
  it("gives the 1st, then the 2nd, then the 3rd place", () => {
    expect(togglePick(togglePick(togglePick([], 3), 0), 4)).toEqual([3, 0, 4]);
  });

  it("removes a lane tapped again, and the next ones move up", () => {
    expect(togglePick([3, 0, 4], 0)).toEqual([3, 4]);
  });

  it("picks no fourth lane once the podium is full", () => {
    expect(togglePick([3, 0, 4], 1)).toEqual([3, 0, 4]);
  });
});

describe("shuffledFinish", () => {
  it("gives every lane a distinct place from 1 to 5", () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0, max: 0.999999, noNaN: true }), { minLength: 1 }),
        (draws) => {
          let n = 0;
          const finish = shuffledFinish(() => draws[n++ % draws.length]);
          expect(finish).toHaveLength(TRIAL_LANES);
          expect([...finish].sort()).toEqual(inOrder);
        },
      ),
    );
  });
});

describe("scoreTrial", () => {
  // Five lanes, three picks: one of them at least is always on the podium.
  it("gives only the podium points with no athlete at the right place", () => {
    const score = scoreTrial([3, 4, 0], [5, 1, 2, 4, 3], DEFAULT_RULES);
    expect(score).toMatchObject({ points: wrongPlace, exact: 0, onPodium: 1, perfect: false });
    expect(score.lanes).toEqual({ 3: "off_podium", 4: "on_podium", 0: "off_podium" });
  });

  it("gives the exact points for one athlete at the right place", () => {
    const score = scoreTrial([0, 3, 4], inOrder, DEFAULT_RULES);
    expect(score).toMatchObject({ points: exactSlot, exact: 1, onPodium: 0 });
    expect(score.lanes[0]).toBe("exact");
  });

  it("adds up two athletes at the right place", () => {
    const score = scoreTrial([0, 1, 4], inOrder, DEFAULT_RULES);
    expect(score).toMatchObject({ points: 2 * exactSlot, exact: 2, onPodium: 0 });
  });

  it("counts three podium athletes at the wrong places", () => {
    const score = scoreTrial([1, 2, 0], inOrder, DEFAULT_RULES);
    expect(score).toMatchObject({ points: 3 * wrongPlace, exact: 0, onPodium: 3 });
    expect(score.lanes[1]).toBe("on_podium");
  });

  it("adds the perfect podium bonus for three athletes at the right place", () => {
    const score = scoreTrial([0, 1, 2], inOrder, DEFAULT_RULES);
    expect(score).toMatchObject({
      points: 3 * exactSlot + perfectPodium,
      exact: 3,
      onPodium: 0,
      perfect: true,
    });
  });

  it("follows the scale in force, never fixed figures", () => {
    const rules: ScoringRules = {
      ...DEFAULT_RULES,
      exactSlot: 5,
      wrongPlace: 2,
      perfectPodium: 10,
    };
    expect(scoreTrial([0, 1, 2], inOrder, rules).points).toBe(25);
    expect(scoreTrial([0, 2, 4], inOrder, rules).points).toBe(5 + 2);
  });

  it("never gives a flair bonus, whatever the scale", () => {
    const rules: ScoringRules = { ...DEFAULT_RULES, flairMinPlayers: 0, flairThreshold: 2 };
    expect(scoreTrial([0, 3, 4], inOrder, rules).points).toBe(exactSlot);
  });
});

describe("trialVerdict", () => {
  const verdict = (picks: number[]) =>
    trialVerdict(scoreTrial(picks, inOrder, DEFAULT_RULES), DEFAULT_RULES);

  it("names a perfect podium", () => expect(verdict([0, 1, 2])).toBe("perfect"));

  it("cheers half the perfect points or more", () => expect(verdict([0, 1, 4])).toBe("great"));

  it("says well seen from the points of one athlete at the right place", () =>
    expect(verdict([0, 3, 4])).toBe("good"));

  it("says almost below that", () => {
    expect(verdict([1, 3, 4])).toBe("close");
    expect(trialVerdict(scoreTrial([3, 4, 0], [5, 1, 2, 4, 3], DEFAULT_RULES), DEFAULT_RULES)).toBe(
      "close",
    );
  });
});
