import { describe, expect, it } from "vitest";

import { matchProgram } from "./program-match";
import type { PdfFinal } from "./program-pdf";
import {
  absentKey,
  openPoints,
  programPlan,
  programUpdates,
  type ExistingFinal,
  type ProgramChoices,
} from "./program-plan";
import { scheduleProgram } from "./program-time";

const final = (
  discipline: string,
  names: string[],
  time: string | null = "19:00",
  gender: PdfFinal["gender"] = "M",
): PdfFinal => ({
  discipline,
  gender,
  time,
  athletes: names.map((name) => ({ name, countryCode: "FRA" })),
  pacers: [],
  relay: /relay/i.test(discipline),
  sameCountryTeams: [],
});

const disciplines = [
  { id: "800 m", name: "800 m" },
  { id: "100 m", name: "100 m" },
];
const known = [
  { athleteId: "a1", name: "Jean Dupont", countryCode: "FRA" },
  { athleteId: "a2", name: "Paul Martin", countryCode: "FRA" },
  { athleteId: "a3", name: "Luc Absent", countryCode: "FRA" },
];
const settled = (over: Partial<ProgramChoices> = {}): ProgramChoices => ({
  zone: "Europe/London",
  cuts: [],
  ignored: [],
  names: {},
  times: {},
  removed: [],
  ...over,
});

function setUp(finals: PdfFinal[]) {
  const events = matchProgram(finals, disciplines, known);
  const schedule = (zone: string) =>
    scheduleProgram(
      finals.map((f) => f.time),
      ["2099-06-28"],
      [],
      zone,
    );
  return { events, schedule };
}

describe("programPlan", () => {
  it("refuses to plan while the stadium's time zone is not chosen", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jean"])]);
    const choices = settled({ zone: "" });
    expect(openPoints(events, schedule("Europe/Paris"), [], choices)).toEqual([{ kind: "zone" }]);
    expect(programPlan("c", events, schedule("Europe/Paris"), [], choices)).toEqual({
      error: "PROGRAM_NOT_SETTLED",
    });
  });

  it("plans each final at the stadium's time, locked five minutes before, with its entries", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jean", "NOUVEAU Zed"], "18:45")]);
    const plan = programPlan("meeting-2099", events, schedule("Europe/London"), [], settled());
    expect(plan).toEqual({
      events: [
        {
          slug: null,
          newSlug: "meeting-2099-m-800-m",
          discipline: "800 m",
          gender: "M",
          startsAt: "2099-06-28T17:45:00.000Z",
          lockAt: "2099-06-28T17:40:00.000Z",
          move: false,
          entries: [{ athleteId: "a1" }, { new: 0 }],
          remove: [],
        },
      ],
      athletes: [
        {
          index: 0,
          name: "NOUVEAU Zed",
          countryCode: "FRA",
          gender: "M",
          slug: "nouveau-zed",
          team: false,
        },
      ],
    });
  });

  it("creates an athlete entered in two finals once", () => {
    const { events, schedule } = setUp([
      final("800m", ["NOUVEAU Zed"], "18:00"),
      final("100m", ["NOUVEAU Zed"], "19:00"),
    ]);
    const plan = programPlan("c", events, schedule("Europe/Paris"), [], settled());
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.athletes).toHaveLength(1);
    expect(plan.events.map((e) => e.entries)).toEqual([[{ new: 0 }], [{ new: 0 }]]);
  });

  it("keeps an unknown discipline open until it is left out, then plans nothing for it", () => {
    const { events, schedule } = setUp([
      final("1500m Wheelchair", ["NOUVEAU Zed"]),
      final("800m", ["DUPONT Jean"]),
    ]);
    expect(openPoints(events, schedule("Europe/Paris"), [], settled())).toEqual([
      { kind: "discipline", index: 0 },
    ]);
    const plan = programPlan("c", events, schedule("Europe/Paris"), [], settled({ ignored: [0] }));
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events.map((e) => e.discipline)).toEqual(["800 m"]);
    expect(plan.athletes).toEqual([]);
  });

  it("never links a near name silently, and never trusts an athlete that was not offered", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jen"])]);
    const at = schedule("Europe/Paris");
    expect(openPoints(events, at, [], settled())).toEqual([{ kind: "name", index: 0, line: 0 }]);
    expect(openPoints(events, at, [], settled({ names: { "0:0": "a2" } }))).toHaveLength(1);
    const plan = programPlan("c", events, at, [], settled({ names: { "0:0": "a1" } }));
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events[0]!.entries).toEqual([{ athleteId: "a1" }]);
  });
});

describe("a new version of the PDF", () => {
  const saved = (over: Partial<ExistingFinal> = {}): ExistingFinal => ({
    slug: "c-m-800-m",
    discipline: "800 m",
    gender: "M",
    startsAt: "2099-06-28T17:00:00.000Z",
    locked: false,
    entrants: [
      { athleteId: "a1", name: "Jean Dupont", countryCode: "FRA", podiums: 0 },
      { athleteId: "a3", name: "Luc Absent", countryCode: "FRA", podiums: 4 },
    ],
    ...over,
  });

  it("finds the newcomers, the absents (kept) and the changed time of a saved final", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jean", "MARTIN Paul"], "19:12")]);
    const [update] = programUpdates(events, schedule("Europe/Paris"), [saved()], settled());
    expect(update!.newcomers).toBe(1);
    expect(update!.absents.map((a) => a.athleteId)).toEqual(["a3"]);
    expect(update!.newStart).toBe("2099-06-28T17:12:00.000Z");
  });

  it("asks to keep or take a changed time, and keeps the absents unless removed", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jean", "MARTIN Paul"], "19:12")]);
    const at = schedule("Europe/Paris");
    expect(openPoints(events, at, [saved()], settled())).toEqual([
      { kind: "moved", index: 0, slug: "c-m-800-m" },
    ]);
    const plan = programPlan(
      "c",
      events,
      at,
      [saved()],
      settled({ times: { "c-m-800-m": "keep" } }),
    );
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events[0]).toMatchObject({
      slug: "c-m-800-m",
      move: false,
      entries: [{ athleteId: "a1" }, { athleteId: "a2" }],
      remove: [],
    });
  });

  it("removes an absent only when asked and when no podium names them", () => {
    const { events, schedule } = setUp([final("800m", ["MARTIN Paul"], "19:00")]);
    const absents = saved({
      entrants: [
        { athleteId: "a1", name: "Jean Dupont", countryCode: "FRA", podiums: 0 },
        { athleteId: "a3", name: "Luc Absent", countryCode: "FRA", podiums: 4 },
      ],
    });
    const removed = [absentKey("c-m-800-m", "a1"), absentKey("c-m-800-m", "a3")];
    const plan = programPlan(
      "c",
      events,
      schedule("Europe/Paris"),
      [absents],
      settled({ removed }),
    );
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events[0]!.remove).toEqual(["a1"]);
  });

  it("leaves a locked final as it is", () => {
    const { events, schedule } = setUp([final("800m", ["NOUVEAU Zed"], "19:12")]);
    const at = schedule("Europe/Paris");
    expect(openPoints(events, at, [saved({ locked: true })], settled())).toEqual([]);
    const plan = programPlan("c", events, at, [saved({ locked: true })], settled());
    expect(plan).toEqual({ events: [], athletes: [] });
  });
});
