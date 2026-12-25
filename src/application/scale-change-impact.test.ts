import { describe, expect, it } from "vitest";

import type { CompetitionSummary } from "./create-competition";
import { scaleChangeImpact } from "./scale-change-impact";

const competition = (slug: string, startsOn: string, endsOn: string): CompetitionSummary => ({
  slug,
  name: `Nom de ${slug}`,
  scope: "international",
  venue: "outdoor",
  level: null,
  city: null,
  countryCode: null,
  startsOn,
  endsOn,
  events: 0,
  finals: 0,
  entered: 0,
  withResults: 0,
  featured: false,
  finalEvents: [],
  draft: false,
});

describe("scaleChangeImpact", () => {
  it("lists the competitions running today, in running order", async () => {
    const all = [
      competition("last-day", "2027-08-18", "2027-08-20"),
      competition("over", "2027-08-10", "2027-08-19"),
      competition("longer", "2027-08-16", "2027-08-22"),
      competition("coming", "2027-08-21", "2027-08-22"),
    ];

    const lines = await scaleChangeImpact({ competitions: { list: async () => all } }).execute({
      today: "2027-08-20",
    });

    expect(lines).toEqual([
      { slug: "longer", name: "Nom de longer" },
      { slug: "last-day", name: "Nom de last-day" },
    ]);
  });
});
