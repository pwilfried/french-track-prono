import { describe, expect, it } from "vitest";

import { REACTIONS, isReaction, reactionCounts, withTappedReaction } from "./reveal";

describe("isReaction", () => {
  it("knows the six athletics moments of the stand, in their order, nothing else", () => {
    expect(REACTIONS).toEqual([
      "clap",
      "false_start",
      "photo_finish",
      "record",
      "hurdle_down",
      "on_the_line",
    ]);
    for (const reaction of REACTIONS) expect(isReaction(reaction)).toBe(true);
  });

  it.each([["🔥"], ["fire"], ["lol"], [""], ["record "]])("refuses %j", (value) => {
    expect(isReaction(value)).toBe(false);
  });
});

describe("reactionCounts", () => {
  it("counts each reaction in the order of the list and leaves out the absent ones", () => {
    expect(reactionCounts(["hurdle_down", "record", "hurdle_down"])).toEqual([
      { reaction: "record", count: 1 },
      { reaction: "hurdle_down", count: 2 },
    ]);
  });
});

describe("withTappedReaction", () => {
  it("adds the tapped reaction and marks it mine", () => {
    expect(withTappedReaction({ clap: 1 }, null, "record")).toEqual({
      counts: { clap: 1, record: 1 },
      mine: "record",
    });
  });
  it("moves my reaction to the tapped one", () => {
    expect(withTappedReaction({ clap: 2, record: 1 }, "clap", "record")).toEqual({
      counts: { clap: 1, record: 2 },
      mine: "record",
    });
  });
  it("removes mine when tapped again", () => {
    expect(withTappedReaction({ clap: 1 }, "clap", "clap")).toEqual({
      counts: { clap: 0 },
      mine: null,
    });
  });
});
