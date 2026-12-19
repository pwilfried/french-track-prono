import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  isPresetMessage,
  momentReactions,
  NO_REACTIONS,
  withMomentReaction,
  PRESET_MESSAGES,
  type MomentResponse,
} from "./moment-reactions";
import { REACTIONS } from "./reveal";

const response = (over: Partial<MomentResponse>): MomentResponse => ({
  id: "r1",
  momentKey: "m1",
  kind: "emoji",
  code: "record",
  pseudo: "Ana",
  mine: false,
  reported: false,
  ...over,
});

describe("moment reactions: the fixed lists", () => {
  it("knows the five preset messages, nothing else", () => {
    expect(PRESET_MESSAGES).toEqual([
      "well_played",
      "what_flair",
      "rematch",
      "bad_luck",
      "catching_up",
    ]);
    expect(isPresetMessage("rematch")).toBe(true);
    expect(isPresetMessage("hello")).toBe(false);
  });
});

describe("moment reactions: what a moment shows", () => {
  it("shows the six reactions with their counts and whether I gave each, in the fixed order", () => {
    const shown = momentReactions([
      response({ id: "a", code: "hurdle_down" }),
      response({ id: "b", code: "record", mine: true }),
      response({ id: "c", code: "record" }),
    ]);
    expect(shown.m1.counts).toEqual([
      { code: "clap", count: 0, mine: false },
      { code: "false_start", count: 0, mine: false },
      { code: "photo_finish", count: 0, mine: false },
      { code: "record", count: 2, mine: true },
      { code: "hurdle_down", count: 1, mine: false },
      { code: "on_the_line", count: 0, mine: false },
    ]);
  });

  it("lists the preset messages under the moment, oldest first, with the pseudo", () => {
    const shown = momentReactions([
      response({ id: "a", kind: "message", code: "rematch", pseudo: "Bob" }),
      response({ id: "b", kind: "message", code: "well_played", pseudo: "Ana", mine: true }),
    ]);
    expect(shown.m1.messages).toEqual([
      { id: "a", code: "rematch", pseudo: "Bob", mine: false, reported: false },
      { id: "b", code: "well_played", pseudo: "Ana", mine: true, reported: false },
    ]);
    expect(shown.m1.myMessage).toBe("well_played");
  });

  it("keeps each moment apart, and leaves out codes out of the lists", () => {
    const shown = momentReactions([
      response({ id: "a", momentKey: "m1", code: "clap" }),
      response({ id: "b", momentKey: "m2", code: "fire" }),
      response({ id: "c", momentKey: "m2", kind: "message", code: "hello" }),
    ]);
    expect(shown.m1.counts[0].count).toBe(1);
    expect(shown.m2.counts.every((e) => e.count === 0)).toBe(true);
    expect(shown.m2.messages).toEqual([]);
    expect(shown.m2.myMessage).toBeNull();
  });

  it("counts the same whatever the order the reactions come in", () => {
    const arbitrary = fc.array(
      fc.record({
        id: fc.uuid(),
        momentKey: fc.constantFrom("m1", "m2"),
        code: fc.constantFrom(...REACTIONS),
        mine: fc.boolean(),
      }),
    );
    fc.assert(
      fc.property(arbitrary, (items) => {
        const responses = items.map((i) => response(i));
        const counts = (r: MomentResponse[]) =>
          Object.fromEntries(Object.entries(momentReactions(r)).map(([k, v]) => [k, v.counts]));
        expect(counts([...responses].reverse())).toEqual(counts(responses));
      }),
    );
  });
});

describe("withMomentReaction", () => {
  const counts = NO_REACTIONS.counts.map((c) =>
    c.code === "clap" ? { ...c, count: 2, mine: true } : c,
  );
  it("adds mine to the tapped reaction", () => {
    const next = withMomentReaction(counts, "record", true);
    expect(next.find((c) => c.code === "record")).toEqual({ code: "record", count: 1, mine: true });
  });
  it("removes mine and never goes below zero", () => {
    const next = withMomentReaction(counts, "clap", false);
    expect(next.find((c) => c.code === "clap")).toEqual({ code: "clap", count: 1, mine: false });
    expect(withMomentReaction(NO_REACTIONS.counts, "clap", false)).toEqual(NO_REACTIONS.counts);
  });
});
