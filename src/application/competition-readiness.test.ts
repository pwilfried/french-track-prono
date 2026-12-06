import { describe, expect, it } from "vitest";

import type { EventSummary } from "@/domain/event";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { getCompetitionReadiness } from "./competition-readiness";
import type { FrenchTrackRepository } from "./frenchtrack";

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
  it("counts the finals with a start list and odds, and those still open without odds", async () => {
    // given three finals and a series, one final already locked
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
    const frenchTrack = { challenges: async () => [] };
    // when the dashboard reads it
    const ready = await getCompetitionReadiness({ events, readiness, frenchTrack }).execute({
      competitionSlug: "uc-2026",
      now: new Date("2026-11-09T12:00:00Z"),
      cutover: DEFAULT_CUTOVER,
    });
    // then series are left out and the locked final needs no more odds
    expect(ready).toMatchObject({ finals: 3, withStartList: 2, withOdds: 1, openWithoutOdds: 1 });
  });

  it("lists the challenges to set: open finals of the next evening with a start list and no FrenchTrack podium", async () => {
    // given two finals tonight with a start list, one already a challenge, and one tomorrow
    const events = {
      listByCompetition: async () => [
        event("tonight-picked", "final", "2026-11-20T19:00:00Z"),
        event("tonight", "final", "2026-11-20T20:00:00Z"),
        event("tomorrow", "final", "2026-11-21T20:00:00Z"),
      ],
      findBySlug: async () => null,
    };
    const readiness = {
      readiness: async () => ({
        withStartList: ["tonight-picked", "tonight", "tomorrow"],
        withOdds: [],
      }),
    };
    const years: number[] = [];
    const frenchTrack = {
      challenges: async (year: number) => {
        years.push(year);
        return [{ slug: "tonight-picked" }] as Awaited<
          ReturnType<FrenchTrackRepository["challenges"]>
        >;
      },
    };
    // when the dashboard reads it
    const ready = await getCompetitionReadiness({ events, readiness, frenchTrack }).execute({
      competitionSlug: "uc-2026",
      now: new Date("2026-11-20T12:00:00Z"),
      cutover: DEFAULT_CUTOVER,
    });
    // then only tonight's final without a podium is left, read from the athletics season
    // (2027: November 2026 is after the 1 October cutover), not the calendar year
    expect(ready.challengesToSet).toEqual(["tonight"]);
    expect(years).toEqual([2027]);
  });
});
