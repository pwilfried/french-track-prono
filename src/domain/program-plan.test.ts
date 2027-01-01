import { describe, expect, it } from "vitest";

import { matchProgram } from "./program-match";
import type { PdfFinal } from "./program-pdf";
import {
  absentKey,
  openPoints,
  planDuplicate,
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
  countries: {},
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

  it("asks which one to keep when two finals are the same event, then plans that one", () => {
    const { events, schedule } = setUp([
      final("800m", ["DUPONT Jean"], "18:00"),
      final("800m", ["MARTIN Paul"], "19:00", "F"),
      final("800m B", ["MARTIN Paul"], "20:00"),
    ]);
    const at = schedule("Europe/Paris");
    expect(openPoints(events, at, [], settled())).toEqual([{ kind: "repeated", indexes: [0, 2] }]);
    expect(programPlan("c", events, at, [], settled())).toEqual({ error: "PROGRAM_NOT_SETTLED" });
    const plan = programPlan("c", events, at, [], settled({ ignored: [2] }));
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events.map((e) => e.newSlug)).toEqual(["c-m-800-m", "c-f-800-m"]);
  });

  it("plans no repeated final whatever is left out, a race the admin added included (#2906)", () => {
    const wheelchair = "1500m Wheelchair";
    const finals = [
      final(wheelchair, [], "18:00"),
      final("800m", ["DUPONT Jean"], "19:00"),
      final(wheelchair, [], "20:00"),
      final(wheelchair, [], "21:00"),
    ];
    const added = [...disciplines, { id: wheelchair, name: wheelchair }];
    const events = matchProgram(finals, added, known);
    const at = scheduleProgram(
      finals.map((f) => f.time),
      ["2099-06-28"],
      [],
      "Europe/Paris",
    );
    const plan = (ignored: number[]) => programPlan("c", events, at, [], settled({ ignored }));

    // Leaving out one of three, or an index that does not exist, settles nothing.
    for (const ignored of [[], [0], [99, -1]]) {
      expect(plan(ignored)).toEqual({ error: "PROGRAM_NOT_SETTLED" });
    }
    expect(plan([0, 2])).toMatchObject({
      events: [{ discipline: "800 m" }, { discipline: wheelchair }],
    });
    expect(plan([0, 2, 3])).toMatchObject({ events: [{ discipline: "800 m" }] });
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
    const twice = setUp([final("800m", []), final("800m B", [])]);
    expect(
      openPoints(
        twice.events,
        twice.schedule("Europe/Paris"),
        [saved({ locked: true })],
        settled(),
      ),
    ).toEqual([]);
    const plan = programPlan("c", events, at, [saved({ locked: true })], settled());
    expect(plan).toEqual({ events: [], athletes: [] });
  });
});

describe("planDuplicate", () => {
  const team = (gender: "M" | "F" | "X") => ({
    name: "Grande-Bretagne",
    countryCode: "GBR",
    gender,
    team: true,
  });
  const relayFinal = { discipline: "Relais 4x100 m", gender: "M" as const };
  const planOf = (...genders: ("M" | "F")[]) => ({
    events: [
      {
        slug: null,
        newSlug: "c-m-relais-4x100-m",
        ...relayFinal,
        startsAt: "2099-06-28T18:00:00.000Z",
        lockAt: "2099-06-28T17:55:00.000Z",
        move: false,
        entries: genders.map((_, n) => ({ new: n })),
        remove: [],
      },
    ],
    athletes: genders.map((gender, index) => ({
      index,
      slug: "grande-bretagne",
      ...team(gender),
    })),
  });
  const final = { kind: "final", ...relayFinal };

  it("names the final when the catalogue only has the team of another sex (#2934)", () => {
    expect(planDuplicate(planOf("M"), [relayFinal], [team("X")])).toEqual(final);
  });

  it("names the final when the plan creates the men's and the women's team (#2934)", () => {
    expect(planDuplicate(planOf("M", "F"), [relayFinal], [])).toEqual(final);
  });

  it("names a team of the same sex and country, or of the same sex and name, with its sex", () => {
    const duplicate = { kind: "team", name: "Grande-Bretagne", countryCode: "GBR", gender: "M" };
    const sameCountry = { ...team("M"), name: "Royaume-Uni" };
    const sameName = { ...team("M"), countryCode: "ENG" };
    expect(planDuplicate(planOf("M"), [], [sameCountry])).toEqual(duplicate);
    expect(planDuplicate(planOf("M"), [], [sameName])).toEqual(duplicate);
  });

  it("compares a team with an athlete by name only, and names no team then", () => {
    const athlete = { name: "Grande Bretagne", countryCode: "FRA", gender: "F" as const };
    expect(planDuplicate(planOf("M"), [], [athlete])).toMatchObject({ kind: "athlete" });
    expect(planDuplicate(planOf("M"), [], [{ ...athlete, name: "Autre Nom" }])).toBeNull();
  });

  // Same cases, same causes as the database: supabase/tests/break_check_v0762.test.sql (#2936).
  it("names the team first when the team and the final both exist", () => {
    expect(planDuplicate(planOf("M"), [relayFinal], [team("M")])).toMatchObject({
      kind: "team",
      gender: "M",
    });
  });

  it("names the team that exists behind one of another sex that does not", () => {
    expect(planDuplicate(planOf("M", "F"), [relayFinal], [team("F")])).toMatchObject({
      kind: "team",
      gender: "F",
    });
  });

  it("names a team repeated in the plan, and an athlete with the name of a team", () => {
    expect(planDuplicate(planOf("F", "F"), [], [])).toMatchObject({ kind: "team", gender: "F" });
    const { events, athletes } = planOf("M");
    const plan = { events, athletes: [{ ...athletes[0]!, team: false }] };
    expect(planDuplicate(plan, [relayFinal], [team("X")])).toMatchObject({ kind: "athlete" });
  });

  it("names no final for the relay of another sex, nor for one the plan updates", () => {
    expect(planDuplicate(planOf("M"), [{ ...relayFinal, gender: "F" }], [])).toBeNull();
    const plan = planOf("M");
    const update = { ...plan, events: [{ ...plan.events[0]!, slug: "c-m-relais-4x100-m" }] };
    expect(planDuplicate(update, [relayFinal], [])).toBeNull();
  });
});

describe("relay teams written in English", () => {
  const teams = [
    { athleteId: "t1", name: "États-Unis", countryCode: "USA", gender: "M" as const, team: true },
    { athleteId: "t2", name: "États-Unis", countryCode: "USA", gender: "F" as const, team: true },
    { athleteId: "a9", name: "Zed Usa", countryCode: "USA", gender: "M" as const },
  ];
  const relay = (names: [string, string][], gender: PdfFinal["gender"] = "M"): PdfFinal => ({
    discipline: "4x100m Relay",
    gender,
    time: "19:00",
    athletes: names.map(([countryCode, name]) => ({ name, countryCode })),
    pacers: [],
    relay: true,
    sameCountryTeams: [],
  });
  const plan = (final: PdfFinal) => {
    const events = matchProgram([final], [{ id: "Relais 4x100 m", name: "Relais 4x100 m" }], teams);
    const schedule = scheduleProgram([final.time], ["2099-06-28"], [], "Europe/London");
    return { events, schedule, plan: programPlan("c", events, schedule, [], settled()) };
  };

  it("links a team written in English to the team of the base by country and sex", () => {
    const { plan: p } = plan(relay([["USA", "United States"]]));
    expect(p).toMatchObject({ events: [{ entries: [{ athleteId: "t1" }] }], athletes: [] });
    const women = plan(relay([["USA", "United States"]], "F")).plan;
    expect(women).toMatchObject({ events: [{ entries: [{ athleteId: "t2" }] }], athletes: [] });
  });

  it("creates a team really absent under its French name", () => {
    const { plan: p } = plan(relay([["JAM", "Jamaica"]]));
    expect(p).toMatchObject({ athletes: [{ name: "Jamaïque", countryCode: "JAM", team: true }] });
  });

  it("raises a point for an unknown country instead of creating a team", () => {
    const { events, schedule, plan: p } = plan(relay([["XXX", "Atlantis"]]));
    expect(p).toEqual({ error: "PROGRAM_NOT_SETTLED" });
    expect(openPoints(events, schedule, [], settled())).toEqual([
      { kind: "country", index: 0, line: 0 },
    ]);
  });

  it("recognises the English name when the code is missing", () => {
    const { plan: p } = plan(relay([["", "United States"]]));
    expect(p).toMatchObject({ events: [{ entries: [{ athleteId: "t1" }] }], athletes: [] });
  });

  it("settles an unknown country by a chosen country or by leaving the team out", () => {
    const { events, schedule } = plan(relay([["XXX", "Atlantis"]]));
    const answer = (countries: Record<string, string>) =>
      openPoints(events, schedule, [], settled({ countries }));
    expect(answer({ "0:0": "skip" })).toEqual([]);
    expect(answer({ "0:0": "USA" })).toEqual([]);
    expect(answer({ "0:0": "ZZZ" })).toHaveLength(1);
    const skipped = programPlan(
      "c",
      events,
      schedule,
      [],
      settled({ countries: { "0:0": "skip" } }),
    );
    expect(skipped).toMatchObject({ events: [{ entries: [] }], athletes: [] });
  });

  it("links a team to the base once its country is chosen", () => {
    const final = relay([["XXX", "Atlantis"]]);
    const events = matchProgram(
      [final],
      [{ id: "Relais 4x100 m", name: "Relais 4x100 m" }],
      teams,
      { "0:0": "USA" },
    );
    const schedule = scheduleProgram([final.time], ["2099-06-28"], [], "Europe/London");
    const p = programPlan("c", events, schedule, [], settled({ countries: { "0:0": "USA" } }));
    expect(p).toMatchObject({ events: [{ entries: [{ athleteId: "t1" }] }], athletes: [] });
  });
});

describe("an athlete whose country is unknown (#3082)", () => {
  const unknown = (name: string) => {
    const { events, schedule } = setUp([
      { ...final("800m", []), athletes: [{ name, countryCode: "QQQ" }] },
    ]);
    const run = (over: Partial<ProgramChoices> = {}) => ({
      points: openPoints(events, schedule("Europe/London"), [], settled(over)),
      plan: programPlan("c", events, schedule("Europe/London"), [], settled(over)),
    });
    return run;
  };
  const point = { kind: "country", index: 0, line: 0 };

  it("is a point to settle, never created in silence", () => {
    const { points, plan } = unknown("Zed Nouveau")();
    expect(points).toEqual([point]);
    expect(plan).toEqual({ error: "PROGRAM_NOT_SETTLED" });
  });

  it("is created with the country the admin chose, any nation of athletics", () => {
    const { points, plan } = unknown("Zed Nouveau")({ countries: { "0:0": "VAN" } });
    expect(points).toEqual([]);
    expect(plan).toMatchObject({ athletes: [{ name: "Zed Nouveau", countryCode: "VAN" }] });
  });

  it("is left out when the admin says so, and stays open on a made-up country", () => {
    const run = unknown("Zed Nouveau");
    expect(run({ countries: { "0:0": "skip" } }).plan).toMatchObject({
      events: [{ entries: [] }],
      athletes: [],
    });
    expect(run({ countries: { "0:0": "ZZZ" } }).points).toEqual([point]);
  });

  it("raises no point for an athlete of the catalogue, whatever was answered before", () => {
    const { points, plan } = unknown("Jean Dupont")({ countries: { "0:0": "skip" } });
    expect(points).toEqual([]);
    expect(plan).toMatchObject({ events: [{ entries: [{ athleteId: "a1" }] }], athletes: [] });
  });

  it("asks the country of a near name once the admin creates it", () => {
    const run = unknown("Jean Duponte");
    expect(run().points).toEqual([{ kind: "name", index: 0, line: 0 }]);
    expect(run({ names: { "0:0": "new" } }).points).toEqual([point]);
    expect(run({ names: { "0:0": "a1" } }).points).toEqual([]);
  });
});
