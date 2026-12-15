import { describe, expect, it } from "vitest";

import type { EventSummary } from "@/domain/event";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { getCompetitionReadiness, listCompetitionsReadiness } from "./competition-readiness";

const event = (id: string, round: EventSummary["round"], lockAt: string): EventSummary => ({
  id,
  slug: id,
  discipline: "100 m",
  gender: "F",
  startsAt: lockAt,
  lockAt,
  isFeatured: false,
  status: "upcoming",
  round,
});

describe("competition readiness on the dashboard", () => {
  it("counts the finals with a start list and with odds", async () => {
    // given three finals and a series
    const events = {
      listByCompetition: async () => [
        event("f1", "final", "2026-11-20T10:00:00Z"),
        event("f2", "final", "2026-11-21T10:00:00Z"),
        event("f3", "final", "2026-11-01T10:00:00Z"),
        event("h1", "series", "2026-11-19T10:00:00Z"),
      ],
      findBySlug: async () => null,
    };
    const readiness = {
      readiness: async () => ({ withStartList: ["f1", "f2", "h1"], withOdds: ["f1", "h1"] }),
    };
    // when the dashboard reads it
    const ready = await getCompetitionReadiness({ events, readiness }).execute({
      competitionSlug: "uc-2026",
    });
    // then series are left out
    expect(ready).toEqual({ finals: 3, withStartList: 2, withOdds: 1 });
  });
});

describe("listCompetitionsReadiness", () => {
  const cutover = DEFAULT_CUTOVER;
  const final = (id: string) => ({ id, slug: `slug-${id}`, startsAt: "2027-02-12T19:00:00Z" });

  it("is the share of start lists, odds and FrenchTrack picks of the finals", async () => {
    const readiness = await listCompetitionsReadiness({
      readiness: {
        readinessOf: async () => ({ withStartList: ["a", "b"], withOdds: ["a"] }),
      },
      frenchTrack: { challenges: async () => [{ slug: "slug-a" } as never] },
    }).execute({
      competitions: [
        { slug: "full", finalEvents: [final("a")] },
        { slug: "half", finalEvents: [final("a"), final("c")] },
        { slug: "none", finalEvents: [] },
      ],
      cutover,
    });

    expect(readiness.get("full")).toBe(100);
    expect(readiness.get("half")).toBe(50);
    expect(readiness.get("none")).toBeNull();
  });
});
