import { describe, expect, it } from "vitest";

import { parisToUtc } from "@/domain/competition";
import type { EventStatus } from "@/domain/event";
import type { Round } from "@/domain/rounds";
import { DEFAULT_CUTOVER } from "@/domain/season";

import { listAdminEvenings, type AdminEveningsPorts } from "./admin-evenings";
import type { ChallengeSummary } from "./frenchtrack";
import type { UpcomingEvent } from "./result-backlog";

/** Monday 10 August 2026, 6 pm in Paris: « Hier soir » is Sunday the 9th. */
const NOW = new Date(parisToUtc("2026-08-10T18:00"));

function event(
  slug: string,
  paris: string,
  competitionSlug: string,
  options: {
    round?: Round;
    status?: EventStatus;
    previousRounds?: string[];
    earlier?: string[];
  } = {},
): UpcomingEvent {
  const at = parisToUtc(paris);
  return {
    id: `id-${slug}`,
    slug,
    discipline: "100 m",
    gender: "F",
    startsAt: at,
    lockAt: at,
    isFeatured: false,
    status: options.status ?? "upcoming",
    round: options.round ?? "final",
    competitionSlug,
    competitionName: `Meeting ${competitionSlug.toUpperCase()}`,
    previousRounds: [
      ...(options.previousRounds ?? []).map((slug) => ({ slug, direct: true })),
      ...(options.earlier ?? []).map((slug) => ({ slug, direct: false })),
    ].map((r) => ({ ...r, status: "upcoming" })),
  };
}

type World = { events: UpcomingEvent[]; startLists?: string[]; odds?: string[]; ft?: string[] };

/** In-memory fakes: the rounds' status is read from the events themselves. */
function ports(world: World): AdminEveningsPorts {
  const ids = (slugs: string[] = []) => slugs.map((s) => `id-${s}`);
  const statusOf = (slug: string) =>
    world.events.find((e) => e.slug === slug)?.status ?? "upcoming";
  return {
    backlog: {
      listWithoutResult: async (now) =>
        world.events.filter(
          (e) => Date.parse(e.lockAt) <= now.getTime() && e.status !== "finished",
        ),
      listLockingBetween: async (from, to) =>
        world.events
          .filter(
            (e) => Date.parse(e.lockAt) > from.getTime() && Date.parse(e.lockAt) <= to.getTime(),
          )
          .map((e) => ({
            ...e,
            previousRounds: e.previousRounds.map((r) => ({ ...r, status: statusOf(r.slug) })),
          })),
    },
    readiness: {
      readinessOf: async (eventIds) => ({
        withStartList: ids(world.startLists).filter((id) => eventIds.includes(id)),
        withOdds: ids(world.odds).filter((id) => eventIds.includes(id)),
      }),
    },
    frenchTrack: {
      challenges: async () => (world.ft ?? []).map((slug) => ({ slug }) as ChallengeSummary),
    },
  };
}

const run = (world: World) =>
  listAdminEvenings(ports(world)).execute({ now: NOW, cutover: DEFAULT_CUTOVER });

describe("listAdminEvenings", () => {
  it("files an evening whose events left are cancelled under « Terminées » (#2302)", async () => {
    const cancelled = (slug: string, paris: string): UpcomingEvent => ({
      ...event(slug, paris, "a", { status: "finished" }),
      cancellation: { reason: "weather", note: null },
    });
    const evenings = await run({
      events: [
        cancelled("locked", "2026-08-10T17:00"),
        cancelled("before-lock", "2026-08-10T19:00"),
      ],
    });
    expect(evenings.enter).toBeNull();
    expect(evenings.tabs.todo).toEqual([]);
    expect(evenings.tabs.upcoming).toEqual([]);
    expect(evenings.tabs.done[0]).toMatchObject({ toEnter: 0, toPrepare: 0 });
    expect(evenings.tabs.done[0]!.rows.map((r) => r.urgent)).toEqual([false, false]);
  });

  it("says which evening belongs to a draft competition (#2901)", async () => {
    const evenings = await run({
      events: [
        { ...event("a1", "2026-08-10T20:00", "a"), competitionDraft: true },
        event("b1", "2026-08-10T20:00", "b"),
      ],
    });
    const drafts = Object.values(evenings.tabs)
      .flat()
      .map((b) => [b.competitionSlug, b.draft]);
    expect(drafts).toEqual([
      ["a", true],
      ["b", false],
    ]);
  });

  it("offers to cancel the rest of a competition begun, on its first evening with a final left (#2383)", async () => {
    const evenings = await run({
      events: [
        // « a »: yesterday all in, tonight a heat only, tomorrow and after two finals left.
        event("a1", "2026-08-09T20:00", "a", { status: "finished" }),
        event("a2", "2026-08-10T20:00", "a", { round: "series" }),
        event("a3", "2026-08-11T20:00", "a"),
        event("a4", "2026-08-12T20:00", "a"),
        // « b »: not begun.
        event("b1", "2026-08-11T20:00", "b"),
        // « c »: over.
        event("c1", "2026-08-10T12:00", "c", { status: "finished" }),
      ],
    });
    const offered = Object.values(evenings.tabs)
      .flat()
      .filter((b) => b.cancelRest)
      .map((b) => `${b.competitionSlug} ${b.day}`);
    expect(offered).toEqual(["a 2026-08-11"]);
  });

  it("shows two competitions of the same evening as two blocks, and chains the evening's results across them", async () => {
    // Given two meetings last night, each with a final locked without a result
    const world: World = {
      events: [
        event("a-100", "2026-08-09T20:00", "a"),
        event("a-200", "2026-08-09T20:30", "a", { status: "finished" }),
        event("b-400", "2026-08-09T21:00", "b"),
        event("b-night", "2026-08-10T01:00", "b"),
      ],
      startLists: ["a-100", "a-200", "b-400", "b-night"],
    };

    // When the admin opens the evenings page
    const evenings = await run(world);

    // Then each meeting has its block of « Hier soir », the night until 6 am included
    const blocks = evenings.tabs.todo.map((b) => [b.day, b.when, b.competitionSlug, b.toEnter]);
    expect(blocks).toEqual([
      ["2026-08-09", "yesterday", "a", 1],
      ["2026-08-09", "yesterday", "b", 2],
    ]);
    expect(evenings.tabs.todo[0]!.competitionName).toBe("Meeting A");
    expect(evenings.tabs.todo[0]!.rows.map((r) => [r.event.slug, r.steps.result])).toEqual([
      ["a-100", "missing"],
      ["a-200", "done"],
    ]);
    // And « Saisir la soirée d'hier » starts with the oldest of the three across the meetings
    expect(evenings.enter).toEqual({
      date: "2026-08-09",
      when: "yesterday",
      slug: "a-100",
      count: 3,
    });
  });

  it("dates an evening by the true day of its first event (#3054)", async () => {
    // Given a final on Thursday 13 at 5 am, seen on Monday 10
    const evenings = await run({ events: [event("night", "2026-08-13T05:00", "a")] });

    // Then its evening is that of Wednesday, but the date to write is Thursday
    expect(Object.values(evenings.tabs).flat()).toMatchObject([
      { day: "2026-08-12", date: "2026-08-13", when: "other" },
    ]);
  });

  it("counts an open final without odds as to prepare, with its lock urgent under 3 hours", async () => {
    // Given a final tonight at 8 pm with its start list but no odds
    const world: World = {
      events: [event("a-final", "2026-08-10T20:00", "a")],
      startLists: ["a-final"],
      ft: ["a-final"],
    };

    const evenings = await run(world);

    // Then tonight's block waits in « À traiter » with the odds missing
    const [block] = evenings.tabs.todo;
    expect(block).toMatchObject({ when: "tonight", toEnter: 0, toPrepare: 1 });
    expect(block!.rows[0]).toMatchObject({
      urgent: true,
      steps: { startList: "done", odds: "missing", frenchTrack: "done", result: "later" },
    });
    expect(evenings.enter).toBeNull();
  });

  it("asks to qualify the final from heats whose results are in", async () => {
    // Given heats run this morning, entered, and their final tomorrow without a start list
    const world: World = {
      events: [
        event("b-heat-1", "2026-08-10T11:00", "b", { round: "series", status: "finished" }),
        event("b-heat-2", "2026-08-10T11:10", "b", { round: "series", status: "finished" }),
        event("b-final", "2026-08-11T20:00", "b", { previousRounds: ["b-heat-1", "b-heat-2"] }),
      ],
      startLists: ["b-heat-1", "b-heat-2"],
    };

    const evenings = await run(world);

    // Then the heats show « Qualifiés pour la finale » and their evening waits in « À traiter »
    const tonight = evenings.tabs.todo.find((b) => b.day === "2026-08-10")!;
    expect(tonight.rows.map((r) => [r.event.slug, r.qualify])).toEqual([
      ["b-heat-1", "final"],
      ["b-heat-2", "final"],
    ]);
    expect(tonight.toPrepare).toBe(2);
    expect(tonight.rows[0]!.steps).toMatchObject({ odds: "none", result: "done" });
    // And the final misses its start list, its odds not possible yet
    const final = evenings.tabs.todo.find((b) => b.day === "2026-08-11")!.rows[0]!;
    expect(final.steps).toMatchObject({ startList: "missing", odds: "later" });
  });

  it("never asks to qualify a heat for the final it only reaches through a semi-final", async () => {
    const world: World = {
      events: [
        event("b-heat", "2026-08-10T10:00", "b", { round: "series", status: "finished" }),
        event("b-semi", "2026-08-10T11:00", "b", { round: "semi", status: "finished" }),
        event("b-final", "2026-08-11T20:00", "b", {
          previousRounds: ["b-semi"],
          earlier: ["b-heat"],
        }),
      ],
      startLists: ["b-heat", "b-semi"],
    };

    const evenings = await run(world);

    const tonight = evenings.tabs.todo.find((b) => b.day === "2026-08-10")!;
    expect(tonight.rows.map((r) => [r.event.slug, r.qualify])).toEqual([
      ["b-heat", null],
      ["b-semi", "final"],
    ]);
  });

  it("leaves a final's start list grey while its heats are not run", async () => {
    const world: World = {
      events: [
        event("b-heat", "2026-08-11T11:00", "b", { round: "series" }),
        event("b-final", "2026-08-11T20:00", "b", { previousRounds: ["b-heat"] }),
      ],
      startLists: ["b-heat"],
    };

    const evenings = await run(world);

    expect(evenings.tabs.todo).toEqual([]);
    const [block] = evenings.tabs.upcoming;
    expect(block!.rows.map((r) => r.steps.startList)).toEqual(["done", "later"]);
  });

  it("does not count as to prepare an event further than 48 hours", async () => {
    const world: World = { events: [event("a-later", "2026-08-14T20:00", "a")] };

    const evenings = await run(world);

    expect(evenings.tabs.todo).toEqual([]);
    expect(evenings.tabs.upcoming[0]).toMatchObject({ when: "other", toPrepare: 0 });
    expect(evenings.tabs.upcoming[0]!.rows[0]!.steps.startList).toBe("missing");
  });

  it("sorts the coming evenings nearest first and the finished ones latest first", async () => {
    const ready = ["a-1", "a-2", "a-3", "a-4"];
    const world: World = {
      events: [
        event("a-1", "2026-08-05T20:00", "a", { status: "finished" }),
        event("a-2", "2026-08-07T20:00", "a", { status: "finished" }),
        event("a-3", "2026-08-15T20:00", "a"),
        event("a-4", "2026-08-13T20:00", "a"),
        // Out of both windows: not read.
        event("a-old", "2026-07-20T20:00", "a", { status: "finished" }),
        event("a-far", "2026-08-30T20:00", "a"),
      ],
      startLists: ready,
      odds: ready,
      ft: ready,
    };

    const evenings = await run(world);

    expect(evenings.tabs.done.map((b) => b.day)).toEqual(["2026-08-07", "2026-08-05"]);
    expect(evenings.tabs.upcoming.map((b) => b.day)).toEqual(["2026-08-13", "2026-08-15"]);
  });

  it("keeps a result left to enter older than the window", async () => {
    const world: World = {
      events: [event("a-old", "2026-07-20T20:00", "a")],
      startLists: ["a-old"],
    };

    const evenings = await run(world);

    expect(evenings.tabs.todo.map((b) => [b.day, b.when, b.toEnter])).toEqual([
      ["2026-07-20", "other", 1],
    ]);
    expect(evenings.enter).toMatchObject({ slug: "a-old", when: "other", count: 1 });
  });
});
