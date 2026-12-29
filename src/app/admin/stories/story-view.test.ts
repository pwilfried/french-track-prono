import { describe, expect, it } from "vitest";

import type { AdminEvenings, EveningBlock } from "@/application/admin-evenings";

import { hasStoryFinal, storiesHref, storyEvenings, storyEveningsByDay } from "./story-view";

/** An evening with one final, the only part of its rows the choice reads. */
const block = (competitionSlug: string, draft: boolean): EveningBlock => ({
  day: "2026-08-10",
  date: "2026-08-10",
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

describe("hasStoryFinal", () => {
  it("needs a final that is not cancelled (#2917)", () => {
    expect(hasStoryFinal([{ round: "series" }, { round: "final", cancelled: true }])).toBe(false);
    expect(hasStoryFinal([{ round: "final", cancelled: false }])).toBe(true);
  });
});

describe("storyEveningsByDay", () => {
  const final = (startsAt: string) => ({ startsAt, round: "final" as const });

  it("links an evening from its own day, a final after midnight included (#3054)", () => {
    const links = storyEveningsByDay([
      final("2026-08-10T18:00:00Z"),
      final("2026-08-10T23:00:00Z"), // 01:00 on the 11th in Paris
      { startsAt: "2026-08-12T18:00:00Z", round: "series" },
    ]);
    expect([...links]).toEqual([["2026-08-10", "2026-08-10"]]);
  });

  it("links an evening without a day of its own from the day of its finals", () => {
    // 03:30 on 20 January in Paris, the first event: the evening of the 19th has no day.
    expect([...storyEveningsByDay([final("2027-01-20T02:30:00Z")])]).toEqual([
      ["2027-01-20", "2027-01-19"],
    ]);
  });
});

describe("storiesHref", () => {
  const evening = { competition: "meeting", day: "2026-08-10" };

  it("keeps the competition page the admin came from (#2917)", () => {
    expect(storiesHref({ ...evening, from: "meeting" }, "bilan")).toBe(
      "/admin/stories?competition=meeting&jour=2026-08-10&depuis=meeting&visuel=bilan",
    );
    expect(storiesHref(evening)).toBe("/admin/stories?competition=meeting&jour=2026-08-10");
  });
});
