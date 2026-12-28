import { describe, expect, it } from "vitest";

import type { AdminEvenings, EveningBlock } from "@/application/admin-evenings";

import { storyEvenings } from "./story-view";

/** An evening with one final, the only part of its rows the choice reads. */
const block = (competitionSlug: string, draft: boolean): EveningBlock => ({
  day: "2026-08-10",
  when: "tonight",
  competitionSlug,
  competitionName: `Meeting ${competitionSlug}`,
  draft,
  toEnter: 0,
  toPrepare: 0,
  rows: [{ event: { round: "final" } } as EveningBlock["rows"][number]],
  cancelRest: false,
});

describe("storyEvenings", () => {
  it("never offers an evening of a draft competition (#2901)", () => {
    const evenings: AdminEvenings = {
      tabs: { todo: [block("draft", true)], upcoming: [block("open", false)], done: [] },
      enter: null,
    };
    expect(storyEvenings(evenings).map((e) => e.competition)).toEqual(["open"]);
  });
});
