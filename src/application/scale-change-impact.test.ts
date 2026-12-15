import { describe, expect, it } from "vitest";

import { DEFAULT_CUTOVER } from "@/domain/season";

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

function impact(all: CompetitionSummary[], scored: Record<string, number>) {
  return scaleChangeImpact({
    competitions: { list: async () => all },
    points: {
      progress: async (slug) => ({
        withResult: [],
        scored: Array.from({ length: scored[slug] ?? 0 }, (_, i) => `${slug}-${i}`),
      }),
    },
  });
}

describe("scaleChangeImpact", () => {
  it("lists the competitions of the athletics season with finals already scored, and the running one", async () => {
    const all = [
      competition("europe", "2027-08-10", "2027-08-16"),
      competition("indoor", "2027-03-01", "2027-03-03"),
      competition("cross", "2026-10-18", "2026-10-18"),
      competition("running", "2027-08-18", "2027-08-22"),
      competition("coming", "2027-09-10", "2027-09-12"),
      competition("last-season", "2026-08-10", "2026-08-16"),
      competition("untouched", "2027-06-01", "2027-06-01"),
    ];

    const lines = await impact(all, { europe: 9, indoor: 1, cross: 2, "last-season": 14 }).execute({
      today: "2027-08-20",
      cutover: DEFAULT_CUTOVER,
    });

    expect(lines).toEqual([
      { slug: "cross", name: "Nom de cross", scored: 2, running: false },
      { slug: "indoor", name: "Nom de indoor", scored: 1, running: false },
      { slug: "europe", name: "Nom de europe", scored: 9, running: false },
      { slug: "running", name: "Nom de running", scored: 0, running: true },
    ]);
  });

  it("says nothing when no final was scored and no competition is running", async () => {
    const lines = await impact([competition("coming", "2026-12-10", "2026-12-12")], {}).execute({
      today: "2026-11-30",
      cutover: DEFAULT_CUTOVER,
    });

    expect(lines).toEqual([]);
  });
});
