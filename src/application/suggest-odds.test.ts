import { describe, expect, it } from "vitest";

import type { Discipline } from "@/domain/discipline";
import type { EventDetail } from "@/domain/event";
import type { EventOdds } from "@/domain/odds";

import type { ReadinessReader } from "./competition-readiness";
import type { EventReader } from "./list-events";
import type { AthleteMarks, OddsRepository } from "./set-event-odds";
import { applySuggestedOdds, eventOddsSuggestion } from "./suggest-odds";

// Application tests do not import the infra layer: a few lines of fake are enough here.

const sprint: Discipline = {
  name: "100 m",
  family: "sprint",
  unit: "time",
  lowerIsBetter: true,
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};

const NOW = new Date("2026-11-29T12:00:00Z");
const LATER = "2026-12-05T10:00:00Z";
const EARLIER = "2026-11-20T10:00:00Z";

const entry = (athleteId: string, seasonBest: string | null = null) => ({
  athleteId,
  slug: athleteId,
  name: athleteId,
  countryCode: "FR",
  seasonBest,
});

const event = (
  id: string,
  options: Partial<EventDetail> & { entries?: EventDetail["entries"] } = {},
): EventDetail => ({
  id,
  slug: id,
  discipline: "100 m",
  gender: "M",
  startsAt: LATER,
  lockAt: LATER,
  isFeatured: false,
  status: "upcoming",
  round: "final",
  entries: [entry("a"), entry("b")],
  results: [],
  subDisciplines: [],
  previousRounds: [],
  ...options,
});

function world(events: EventDetail[], marks: Record<string, AthleteMarks[]>, odds: string[]) {
  const saved = new Map<string, EventOdds>();
  const reader: EventReader = {
    listByCompetition: async () => events,
    findBySlug: async (_, slug) => events.find((e) => e.slug === slug) ?? null,
  };
  const readiness: Pick<ReadinessReader, "readiness"> = {
    readiness: async () => ({
      withStartList: events.filter((e) => e.entries.length > 0).map((e) => e.id),
      withOdds: odds,
    }),
  };
  const repository = (isAdmin: boolean): OddsRepository => ({
    find: async (id) => saved.get(id) ?? null,
    marks: async (id) => marks[id] ?? [],
    save: async (id, value) => {
      if (!isAdmin) return "not_admin";
      if (Date.parse(events.find((e) => e.id === id)!.lockAt) <= NOW.getTime()) return "locked";
      saved.set(id, value);
      return "saved";
    },
  });
  return { reader, readiness, repository, saved };
}

const marked = (athleteId: string, sb: string): AthleteMarks => ({ athleteId, pr: null, sb });

describe("applying the suggested odds to a competition", () => {
  it("prices the open finals without odds, and leaves the ones with odds or locked alone", async () => {
    // given an open final to price, one already priced, one locked, a heat and one without marks
    const { reader, readiness, repository, saved } = world(
      [
        event("open"),
        event("priced"),
        event("locked", { lockAt: EARLIER }),
        event("heat", { round: "series" }),
        event("no-mark"),
        event("empty", { entries: [] }),
      ],
      {
        open: [marked("a", "9.80"), marked("b", "10.00")],
        priced: [marked("a", "9.80"), marked("b", "10.00")],
        locked: [marked("a", "9.80"), marked("b", "10.00")],
        heat: [marked("a", "9.80"), marked("b", "10.00")],
      },
      ["priced"],
    );
    // when the admin applies the suggestions
    const report = await applySuggestedOdds({
      events: reader,
      readiness,
      odds: repository(true),
    }).execute({ competitionSlug: "uc-2026", disciplines: [sprint], now: NOW });
    // then only the open final is priced, and the final without marks is to complete
    expect(report).toEqual({ priced: 1, withoutMark: 1 });
    expect([...saved.keys()]).toEqual(["open"]);
    expect(saved.get("open")!.proposed[0]).toEqual({ athleteId: "a", odds: 1.3 });
  });

  it("refuses a player who is not an admin", async () => {
    const { reader, readiness, repository } = world(
      [event("open")],
      { open: [marked("a", "9.80")] },
      [],
    );
    await expect(
      applySuggestedOdds({ events: reader, readiness, odds: repository(false) }).execute({
        competitionSlug: "uc-2026",
        disciplines: [sprint],
        now: NOW,
      }),
    ).rejects.toMatchObject({ code: "NOT_ADMIN" });
  });
});

describe("the odds suggested on the odds page", () => {
  it("uses the entry's season best when the athlete page has none", () => {
    const { odds, withoutMark } = eventOddsSuggestion({
      event: event("open", { entries: [entry("a", "9.80"), entry("b"), entry("c")] }),
      marks: new Map([["c", marked("c", "10.00")]]),
      disciplines: [sprint],
    });
    expect(odds!.proposed.map((p) => p.athleteId)).toEqual(["a", "c"]);
    expect(withoutMark).toEqual(["b"]);
  });

  it("suggests nothing for a discipline the back-office does not know", () => {
    const { odds } = eventOddsSuggestion({
      event: event("open", { entries: [entry("a", "9.80")] }),
      marks: new Map(),
      disciplines: [],
    });
    expect(odds).toBeNull();
  });
});

describe("eventOddsSuggestion", () => {
  it("never suggests an athlete who withdrew, even with an entry kept (#3049)", () => {
    const { odds, withoutMark } = eventOddsSuggestion({
      event: event("e1", {
        entries: ["a", "b", "c", "d"].map((id, i) => entry(id, `10.0${i}`)),
        withdrawn: [{ athleteId: "a", name: "a" }],
      }),
      marks: new Map(),
      disciplines: [sprint],
    });

    expect(odds!.proposed.map((p) => p.athleteId).sort()).toEqual(["b", "c", "d"]);
    expect(withoutMark).not.toContain("a");
  });
});
