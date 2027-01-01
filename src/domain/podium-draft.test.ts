import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  emptyDraft,
  isComplete,
  nextEmptyStep,
  isValidPodium,
  keepListed,
  OTHER_ATHLETE,
  parseKeptPodium,
  placeAthlete,
  removeStep,
  samePrediction,
  stepOf,
  toPodium,
  type PodiumDraft,
  type Step,
  unlisted,
} from "./podium-draft";

const draft = (first: string | null, second: string | null, third: string | null): PodiumDraft => ({
  first,
  second,
  third,
});

describe("placeAthlete", () => {
  it("puts an athlete on an empty step", () => {
    expect(placeAthlete(emptyDraft(), 1, "a")).toEqual(draft("a", null, null));
  });

  it("moves an athlete who is already on another step", () => {
    expect(placeAthlete(draft("a", null, null), 3, "a")).toEqual(draft(null, null, "a"));
  });

  it("replaces whoever was on the step when the new athlete comes from outside", () => {
    expect(placeAthlete(draft("a", "b", null), 1, "c")).toEqual(draft("c", "b", null));
  });

  it("swaps the two athletes when the new one comes from another step and the target is taken", () => {
    expect(placeAthlete(draft("a", "b", null), 1, "b")).toEqual(draft("b", "a", null));
  });

  it("changes nothing when the athlete is placed where he already is", () => {
    const current = draft("a", "b", "c");
    expect(placeAthlete(current, 2, "b")).toEqual(current);
  });

  it("does not change the draft it was given", () => {
    const current = draft("a", null, null);
    placeAthlete(current, 2, "b");
    expect(current).toEqual(draft("a", null, null));
  });
});

describe("removeStep", () => {
  it("empties a step", () => {
    expect(removeStep(draft("a", "b", "c"), 2)).toEqual(draft("a", null, "c"));
  });
});

describe("isComplete and toPodium", () => {
  it("is not complete with a step missing, and gives no podium", () => {
    const partial = draft("a", null, "c");
    expect(isComplete(partial)).toBe(false);
    expect(toPodium(partial)).toBeNull();
  });

  it("is complete with three athletes and gives them in order", () => {
    const full = draft("a", "b", "c");
    expect(isComplete(full)).toBe(true);
    expect(toPodium(full)).toEqual({ first: "a", second: "b", third: "c" });
  });
});

describe("any sequence of actions", () => {
  const step = fc.constantFrom<Step>(1, 2, 3);
  const action = fc.oneof(
    fc.record({
      kind: fc.constant("place" as const),
      step,
      athlete: fc.constantFrom("a", "b", "c", "d"),
    }),
    fc.record({ kind: fc.constant("remove" as const), step }),
  );

  it("never puts the same athlete on two steps, and a complete draft is always a valid podium", () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 30 }), (actions) => {
        let current = emptyDraft();
        for (const a of actions) {
          current =
            a.kind === "place"
              ? placeAthlete(current, a.step, a.athlete)
              : removeStep(current, a.step);
          const placed = [current.first, current.second, current.third].filter((x) => x !== null);
          expect(new Set(placed).size).toBe(placed.length);
        }
        const podium = toPodium(current);
        if (podium) expect(new Set([podium.first, podium.second, podium.third]).size).toBe(3);
      }),
    );
  });
});

describe("nextEmptyStep", () => {
  it("starts with the winner", () => {
    expect(nextEmptyStep(emptyDraft())).toBe(1);
  });

  it("fills a step left empty above before the next ones", () => {
    expect(nextEmptyStep(draft("a", null, "c"))).toBe(2);
  });

  it("is null when the podium is complete", () => {
    expect(nextEmptyStep(draft("a", "b", "c"))).toBeNull();
  });
});

describe("keepListed", () => {
  it("empties the step of an athlete who can no longer be picked, the others stay", () => {
    expect(keepListed(draft("gone", "b", "c"), ["b", "c", "d"])).toEqual(draft(null, "b", "c"));
  });

  it("leaves a podium whose athletes can all be picked as it is", () => {
    expect(keepListed(draft("a", null, "c"), ["a", "b", "c"])).toEqual(draft("a", null, "c"));
  });
});

describe("unlisted", () => {
  it("gives the athletes who can no longer be picked, never an empty step", () => {
    expect(unlisted(draft("gone", null, "c"), ["b", "c"])).toEqual(["gone"]);
  });
});

describe("stepOf", () => {
  it("finds the step of a placed athlete", () => {
    expect(stepOf(draft("a", "b", "c"), "c")).toBe(3);
  });

  it("is null for an athlete not on the podium", () => {
    expect(stepOf(draft("a", null, null), "z")).toBeNull();
  });
});

describe("isValidPodium", () => {
  it("accepts three different athletes", () => {
    expect(isValidPodium({ first: "a", second: "b", third: "c" })).toBe(true);
  });

  it("refuses a duplicate or an empty step", () => {
    expect(isValidPodium({ first: "a", second: "a", third: "c" })).toBe(false);
    expect(isValidPodium({ first: "a", second: "b", third: "" })).toBe(false);
  });

  it("accepts « autre athlète » on one place only", () => {
    expect(isValidPodium({ first: "a", second: OTHER_ATHLETE, third: "c" })).toBe(true);
    expect(isValidPodium({ first: OTHER_ATHLETE, second: OTHER_ATHLETE, third: "c" })).toBe(false);
  });
});

describe("samePrediction", () => {
  const onFile = {
    draft: draft("a", "b", "c"),
    marks: { first: "10.95", second: "", third: "" },
  };

  it("recognises the podium on file, spaces around a mark aside", () => {
    expect(
      samePrediction(
        { draft: draft("a", "b", "c"), marks: { first: " 10.95 ", second: "", third: "" } },
        onFile,
      ),
    ).toBe(true);
  });

  it.each([
    ["another athlete on a step", draft("a", "b", "d")],
    ["two athletes swapped", draft("b", "a", "c")],
    ["an empty step", draft("a", "b", null)],
  ])("tells %s from the podium on file", (_, shown) => {
    expect(samePrediction({ ...onFile, draft: shown }, onFile)).toBe(false);
  });

  it.each([
    ["changed", { first: "10.90", second: "", third: "" }],
    ["added", { first: "10.95", second: "", third: "11.20" }],
    ["removed", { first: "", second: "", third: "" }],
  ])("tells a mark %s from the one on file", (_, marks) => {
    expect(samePrediction({ ...onFile, marks }, onFile)).toBe(false);
  });
});

describe("parseKeptPodium", () => {
  const known = ["a", "b", "c"];

  it("reads back a podium being built and where the player went", () => {
    const kept = { draft: draft("a", null, "c"), openedAthlete: true };
    expect(parseKeptPodium(JSON.stringify(kept), known)).toEqual(kept);
  });

  it("drops an athlete who is no longer in the event", () => {
    const kept = { draft: draft("a", "x", null), openedAthlete: false };
    expect(parseKeptPodium(JSON.stringify(kept), known)).toBeNull();
  });

  it.each([null, "", "not json", "null", "42", '{"draft":null}', '{"draft":{"first":1}}'])(
    "ignores %j",
    (raw) => {
      expect(parseKeptPodium(raw, known)).toBeNull();
    },
  );

  it("never throws, whatever is stored", () => {
    fc.assert(fc.property(fc.string(), (raw) => void parseKeptPodium(raw, known)));
    fc.assert(
      fc.property(fc.jsonValue(), (value) => void parseKeptPodium(JSON.stringify(value), known)),
    );
  });
});
