import { describe, expect, it } from "vitest";

import type { EventSummary } from "./event";
import {
  eveningNews,
  firstFinalToPredict,
  mainLeague,
  nextAction,
  openFinals,
  sameDayWhen,
} from "./home";
import type { EveningRecap } from "./ranking";

const recap = (over: Partial<EveningRecap> = {}): EveningRecap => ({
  day: "2026-11-23",
  rank: 1,
  points: 0,
  players: 4,
  rankBefore: 1,
  passedBy: [],
  above: [],
  gap: null,
  ...over,
});

const event = (
  id: string,
  lockAt: string,
  round: EventSummary["round"] = "final",
): EventSummary => ({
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

describe("openFinals", () => {
  it("leaves out a final cancelled before its lock (#2302)", () => {
    const now = new Date("2026-09-11T10:00:00Z");
    const open = event("open", "2026-09-11T18:00:00Z");
    const cancelled = {
      ...event("cancelled", "2026-09-11T17:00:00Z"),
      cancellation: { reason: "withdrawn", note: null } as const,
    };
    expect(openFinals([cancelled, open], new Set(), now).map((e) => e.slug)).toEqual(["open"]);
  });

  const now = new Date("2026-11-23T12:00:00Z");

  it("keeps the finals still open, in start order, marked predicted or not", () => {
    const finals = openFinals(
      [
        event("late", "2026-11-25T19:00:00Z"),
        event("locked", "2026-11-23T11:00:00Z"),
        event("heat", "2026-11-23T18:00:00Z", "series"),
        event("soon", "2026-11-23T20:40:00Z"),
      ],
      new Set(["late"]),
      now,
    );
    expect(finals.map((f) => [f.id, f.predicted])).toEqual([
      ["soon", false],
      ["late", true],
    ]);
  });

  it("leaves out a final still waiting for a round, until its last result (#3145)", () => {
    const waiting = { ...event("waiting", "2026-11-23T18:00:00Z"), awaitsRounds: true };
    const open = event("open", "2026-11-23T20:00:00Z");
    expect(openFinals([waiting, open], new Set(), now).map((e) => e.id)).toEqual(["open"]);
    expect(
      openFinals([{ ...waiting, awaitsRounds: false }, open], new Set(), now).map((e) => e.id),
    ).toEqual(["waiting", "open"]);
  });

  it("is empty once every final is locked", () => {
    expect(openFinals([event("a", "2026-11-23T12:00:00Z")], new Set(), now)).toEqual([]);
  });
});

describe("firstFinalToPredict", () => {
  const now = new Date("2026-11-23T12:00:00Z");

  it("leads a visitor to the first final still open", () => {
    expect(
      firstFinalToPredict(
        [
          event("late", "2026-11-25T19:00:00Z"),
          event("locked", "2026-11-23T11:00:00Z"),
          event("heat", "2026-11-23T18:00:00Z", "series"),
          event("soon", "2026-11-23T20:40:00Z"),
        ],
        now,
      ),
    ).toBe("soon");
  });

  it("is null when no final is open", () => {
    expect(firstFinalToPredict([event("a", "2026-11-23T11:00:00Z")], now)).toBeNull();
  });
});

describe("nextAction", () => {
  const now = new Date("2026-11-23T12:00:00Z");
  const competition = (slug: string, startsOn: string) => ({ slug, startsOn });

  it("asks for the open final the player has not predicted, the closest to its lock first", () => {
    const action = nextAction({
      events: [
        event("late", "2026-11-25T19:00:00Z"),
        event("predicted", "2026-11-23T18:00:00Z"),
        { ...event("soon", "2026-11-23T20:40:00Z"), lockAt: "2026-11-23T19:00:00Z" },
        { ...event("first-start", "2026-11-23T20:00:00Z"), lockAt: "2026-11-23T19:30:00Z" },
      ],
      predicted: new Set(["predicted"]),
      competitions: [competition("next", "2026-12-10")],
      now,
    });
    expect(action).toMatchObject({ kind: "predict", final: { id: "soon" } });
  });

  it("counts the other finals left to predict the same Paris day", () => {
    const action = nextAction({
      events: [
        event("a", "2026-11-23T18:00:00Z"),
        event("b", "2026-11-23T20:40:00Z"),
        // 23:30 UTC is already the 24th in Paris.
        event("c", "2026-11-23T23:30:00Z"),
        event("d", "2026-11-23T19:00:00Z"),
      ],
      predicted: new Set(["d"]),
      competitions: [],
      now,
    });
    expect(action).toMatchObject({ kind: "predict", final: { id: "a" }, sameDay: 1 });
  });

  it("falls back on a final outside the player's leagues when their competitions have none open", () => {
    const action = nextAction({
      events: [],
      otherEvents: [event("today", "2026-11-23T18:00:00Z")],
      predicted: new Set(),
      competitions: [competition("28-nov", "2026-11-28")],
      now,
    });
    expect(action).toMatchObject({ kind: "predict", final: { id: "today" } });
  });

  it("prefers a final of the player's leagues over one outside them that locks earlier", () => {
    const action = nextAction({
      events: [event("mine", "2026-11-25T18:00:00Z")],
      otherEvents: [event("other", "2026-11-23T18:00:00Z")],
      predicted: new Set(),
      competitions: [],
      now,
    });
    expect(action).toMatchObject({ kind: "predict", final: { id: "mine" } });
  });

  it("shows the next competition once everything is predicted, leagues or not", () => {
    const action = nextAction({
      events: [event("a", "2026-11-23T18:00:00Z")],
      otherEvents: [event("b", "2026-11-23T19:00:00Z")],
      predicted: new Set(["a", "b"]),
      competitions: [competition("next", "2026-12-10")],
      now,
    });
    expect(action).toMatchObject({ kind: "competition", competition: { slug: "next" } });
  });

  it("counts the other finals of the shown final's competition only", () => {
    const action = nextAction({
      events: [],
      otherEvents: [
        event("a", "2026-11-23T18:00:00Z"),
        event("b", "2026-11-23T19:00:00Z"),
        event("c", "2026-11-23T20:00:00Z"),
      ],
      competitionOf: (id) => (id === "c" ? "elsewhere" : "here"),
      predicted: new Set(),
      competitions: [],
      now,
    });
    expect(action).toMatchObject({ kind: "predict", final: { id: "a" }, sameDay: 1 });
  });

  it("leaves heats and locked finals out", () => {
    const action = nextAction({
      events: [
        event("heat", "2026-11-23T18:00:00Z", "series"),
        event("gone", "2026-11-23T11:00:00Z"),
      ],
      predicted: new Set(),
      competitions: [competition("next", "2026-12-10")],
      now,
    });
    expect(action).toMatchObject({ kind: "competition", competition: { slug: "next" } });
  });

  it("shows the next competition to start once every open final is predicted", () => {
    const action = nextAction({
      events: [event("done", "2026-11-23T18:00:00Z")],
      predicted: new Set(["done"]),
      competitions: [
        competition("under-way", "2026-11-22"),
        competition("later", "2027-01-20"),
        competition("next", "2026-12-10"),
      ],
      now,
    });
    expect(action).toEqual({
      kind: "competition",
      competition: competition("next", "2026-12-10"),
      daysLeft: 17,
    });
  });

  describe("with finals waiting for their rounds (#3145)", () => {
    const waiting = (id: string, startsAt: string) => ({
      ...event(id, startsAt),
      awaitsRounds: true,
    });
    const ask = (over: Partial<Parameters<typeof nextAction>[0]>) =>
      nextAction({ events: [], predicted: new Set(), competitions: [], now, ...over });

    it("neither asks for one nor counts it the same day", () => {
      const action = ask({
        events: [waiting("closed", "2026-11-23T18:00:00Z"), event("open", "2026-11-23T20:00:00Z")],
      });
      expect(action).toMatchObject({ kind: "predict", final: { id: "open" }, sameDay: 0 });
    });

    it("prefers an open final outside the player's leagues to a closed one of theirs", () => {
      const action = ask({
        events: [waiting("mine", "2026-11-23T18:00:00Z")],
        otherEvents: [event("other", "2026-11-25T18:00:00Z")],
      });
      expect(action).toMatchObject({ kind: "predict", final: { id: "other" } });
    });

    it("announces the first one to start when only closed finals are left", () => {
      const action = ask({
        events: [
          event("done", "2026-11-23T17:00:00Z"),
          waiting("second", "2026-11-24T19:00:00Z"),
          waiting("first", "2026-11-24T18:00:00Z"),
          waiting("locked", "2026-11-23T11:00:00Z"),
          waiting("predicted", "2026-11-23T18:00:00Z"),
        ],
        predicted: new Set(["done", "predicted"]),
        competitions: [competition("next", "2026-12-10")],
      });
      expect(action).toMatchObject({ kind: "waiting", final: { id: "first" } });
    });

    it("shows the next competition when it starts before the closed final", () => {
      const action = ask({
        otherEvents: [waiting("closed", "2026-12-12T18:00:00Z")],
        competitions: [competition("next", "2026-12-10")],
      });
      expect(action).toMatchObject({ kind: "competition", competition: { slug: "next" } });
    });
  });

  it("is null without any competition to come and nothing to predict", () => {
    expect(
      nextAction({
        events: [],
        predicted: new Set(),
        competitions: [competition("under-way", "2026-11-22")],
        now,
      }),
    ).toBeNull();
  });
});

describe("mainLeague", () => {
  it("picks the league where the player ranks best, the first one on a tie", () => {
    expect(
      mainLeague([
        { id: "low", recap: recap({ rank: 3 }) },
        { id: "high", recap: recap({ rank: 2 }) },
        { id: "same", recap: recap({ rank: 2 }) },
      ]),
    ).toBe("high");
  });

  it("is null without a league", () => {
    expect(mainLeague([])).toBeNull();
  });
});

describe("eveningNews", () => {
  const TODAY = "2026-11-24";

  it("tells who passed the player last night and the points to take back", () => {
    expect(
      eveningNews(
        recap({
          day: "2026-11-23",
          rank: 7,
          rankBefore: 6,
          passedBy: [{ pseudo: "Foulée", rank: 6 }],
          gap: 5,
        }),
        TODAY,
      ),
    ).toEqual({ kind: "passed", pseudo: "Foulée", others: 0, gap: 5, when: "yesterday" });
  });

  it("counts the other players who passed too, and says tonight or an older evening", () => {
    const passed = recap({
      rank: 5,
      rankBefore: 3,
      passedBy: [
        { pseudo: "A", rank: 3 },
        { pseudo: "B", rank: 4 },
      ],
      gap: 0,
    });
    expect(eveningNews({ ...passed, day: TODAY }, TODAY)).toMatchObject({
      pseudo: "A",
      others: 1,
      gap: 0,
      when: "tonight",
    });
    expect(eveningNews({ ...passed, day: "2026-11-20" }, TODAY)).toMatchObject({
      when: "earlier",
    });
  });

  it("tells the places won when nobody passed the player", () => {
    expect(eveningNews(recap({ day: TODAY, rank: 2, rankBefore: 5 }), TODAY)).toEqual({
      kind: "gained",
      places: 3,
      when: "tonight",
    });
  });

  it("tells the player kept their place", () => {
    expect(eveningNews(recap({ day: "2026-11-23", rank: 4, rankBefore: 4 }), TODAY)).toEqual({
      kind: "held",
      when: "yesterday",
    });
  });

  it("says the player is alone in the league", () => {
    expect(eveningNews(recap({ players: 1 }), TODAY)).toEqual({ kind: "alone" });
  });

  it("says nothing before any evening, or when the player was not ranked before it", () => {
    expect(eveningNews(recap({ day: null }), TODAY)).toBeNull();
    expect(eveningNews(recap({ day: TODAY, rankBefore: null }), TODAY)).toBeNull();
  });
});

describe("sameDayWhen", () => {
  const now = new Date("2026-11-23T12:00:00Z");

  it("says tonight for a start from 18:00 Paris time today", () => {
    expect(sameDayWhen("2026-11-23T18:00:00Z", now)).toEqual({ when: "evening" });
  });

  it("says today for a start before 18:00 Paris time", () => {
    expect(sameDayWhen("2026-11-23T14:00:00Z", now)).toEqual({ when: "today" });
  });

  it("says tomorrow for the next competition day", () => {
    expect(sameDayWhen("2026-11-24T14:00:00Z", now)).toEqual({ when: "tomorrow" });
  });

  it("dates a night final by its true Paris day (#3054)", () => {
    // 05:00 on Wednesday 25 in Paris: tomorrow's night, but the day after tomorrow.
    expect(sameDayWhen("2026-11-25T04:00:00Z", now)).toEqual({ when: "later", day: "2026-11-25" });
    expect(sameDayWhen("2026-11-24T04:00:00Z", now)).toEqual({ when: "evening" });
  });

  it("gives the day for a later one", () => {
    expect(sameDayWhen("2026-11-28T14:00:00Z", now)).toEqual({ when: "later", day: "2026-11-28" });
  });
});
