import { describe, expect, it } from "vitest";

import { matchProgram, withCountries } from "./program-match";
import type { PdfFinal } from "./program-pdf";
import {
  absentKey,
  athletesToCreate,
  enteredCount,
  markUpdates,
  newFinals,
  openPoints,
  planDuplicate,
  programLimits,
  programPlan,
  programUpdates,
  readEntries,
  type CatalogueMarks,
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
          name: "Zed Nouveau",
          countryCode: "FRA",
          gender: "M",
          slug: "zed-nouveau",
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
    expect(plan.events[0]!.entries).toEqual([{ athleteId: "a1", variant: "Jen Dupont" }]);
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

  it("keeps the other spelling of an athlete the admin linked, not of one recognised (#2924)", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jeannot-Marie", "MARTIN Paul"])]);
    const plan = (answer: string) =>
      programPlan("c", events, schedule("Europe/Paris"), [], settled({ names: { "0:0": answer } }));
    expect(plan("a1")).toMatchObject({
      athletes: [],
      events: [
        { entries: [{ athleteId: "a1", variant: "Jeannot-Marie Dupont" }, { athleteId: "a2" }] },
      ],
    });
    const linked = plan("a1");
    expect("events" in linked && linked.events[0]!.entries[1]).toEqual({ athleteId: "a2" });
    // A real namesake: created, nothing kept.
    expect(plan("new")).toMatchObject({
      athletes: [{ name: "Jeannot-Marie Dupont" }],
      events: [{ entries: [{ new: 0 }, { athleteId: "a2" }] }],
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

  it("names the finals it would create, never one saved, unknown, without time or left out (#2983)", () => {
    const { events } = setUp([
      final("800m", []),
      final("100m", []),
      final("100m", [], "19:30", "F"),
      final("1500m Wheelchair", []),
      final("800m", [], null, "F"),
    ]);
    expect(newFinals(events, [saved()], settled())).toEqual([1, 2]);
    expect(newFinals(events, [saved()], settled({ ignored: [1] }))).toEqual([2]);
  });

  it("names a new final printed twice only once the admin kept one (#2983)", () => {
    const { events } = setUp([final("800m", []), final("100m", []), final("100m B", [])]);
    expect(newFinals(events, [saved()], settled())).toEqual([]);
    expect(newFinals(events, [saved()], settled({ ignored: [2] }))).toEqual([1]);
  });

  it("creates no new final the admin left out, and still updates the others (#2983)", () => {
    const { events, schedule } = setUp([final("800m", ["DUPONT Jean"]), final("100m", ["X Yann"])]);
    const plan = programPlan(
      "c",
      events,
      schedule("Europe/Paris"),
      [saved()],
      settled({ ignored: [1] }),
    );
    expect(plan).toMatchObject({ events: [{ slug: "c-m-800-m" }], athletes: [] });
  });

  it("counts a newcomer printed twice once (#2995)", () => {
    const { events, schedule } = setUp([
      final("800m", ["DUPONT Jean", "NOUVEAU Zed", "Nouveau Zed", "MARTIN Paul", "MARTIN Paul"]),
    ]);
    const [update] = programUpdates(events, schedule("Europe/Paris"), [saved()], settled());
    expect(update!.newcomers).toBe(2);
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

  it("never says « in the catalogue » for a name the PDF gives twice (#2945)", () => {
    const twice = { kind: "twice", name: "Grande-Bretagne" };
    expect(planDuplicate(planOf("F", "F"), [], [])).toEqual(twice);
    const { events, athletes } = planOf("M", "M");
    const one = { ...athletes[0]!, name: "Ines O'Fictif", team: false };
    const other = { ...one, index: 1, name: "Inès OFictif", countryCode: "BEL" };
    expect(planDuplicate({ events, athletes: [one, other] }, [], [])).toEqual({
      kind: "twice",
      name: "Inès OFictif",
    });
  });

  it("names an athlete with the name of a team", () => {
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

describe("a man and a woman of the same name (#2945)", () => {
  const events = (catalogue: Parameters<typeof matchProgram>[2]) =>
    matchProgram(
      [final("800 m", ["Camille Homonyme"]), final("800 m", ["Camille Homonyme"], "19:10", "F")],
      disciplines,
      catalogue,
    );
  const schedule = scheduleProgram(["19:00", "19:10"], ["2099-06-28"], [], "Europe/London");
  const woman = {
    athleteId: "f",
    name: "Camille Homonyme",
    countryCode: "FRA",
    gender: "F" as const,
  };

  it("are two athletes to create, and no duplicate", () => {
    const plan = programPlan("c", events([]), schedule, [], settled());
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.athletes.map((a) => a.gender)).toEqual(["M", "F"]);
    expect(planDuplicate(plan, [], [])).toBeNull();
  });

  it("asks before the woman of the catalogue enters the men's final", () => {
    const read = events([woman]);
    expect(openPoints(read, schedule, [], settled())).toEqual([
      { kind: "name", index: 0, line: 0 },
    ]);
    const plan = programPlan("c", read, schedule, [], settled({ names: { "0:0": "new" } }));
    expect(plan).toMatchObject({
      athletes: [{ gender: "M" }],
      events: [{ entries: [{ new: 0 }] }, { entries: [{ athleteId: "f" }] }],
    });
  });

  it("links each to their own final once both are in the catalogue", () => {
    const read = events([woman, { ...woman, athleteId: "m", gender: "M" }]);
    expect(programPlan("c", read, schedule, [], settled())).toMatchObject({
      athletes: [],
      events: [{ entries: [{ athleteId: "m" }] }, { entries: [{ athleteId: "f" }] }],
    });
  });
});

describe("a new athlete of a mixed final (#3343)", () => {
  const plan = (...finals: [PdfFinal["gender"], string[]][]) => {
    const read = finals.map(([gender, names], i) =>
      final(i === 0 ? "800 m" : "100 m", names, "19:00", gender),
    );
    const { events, schedule } = setUp(read);
    const result = programPlan("c", events, schedule("Europe/London"), [], settled());
    if ("error" in result) throw new Error(result.error);
    return result;
  };

  it.each([
    ["F", "X"],
    ["X", "F"],
  ] as const)("is the same as in the final of their sex (%s then %s)", (first, second) => {
    const result = plan([first, ["HOMO Camille"]], [second, ["HOMO Camille"]]);
    expect(result.athletes).toMatchObject([{ name: "Camille Homo", gender: "F" }]);
    expect(result.events.map((e) => e.entries)).toEqual([[{ new: 0 }], [{ new: 0 }]]);
    expect(planDuplicate(result, [], [])).toBeNull();
  });

  it("names the cause when a man and a woman of that name are to create too", () => {
    const events = matchProgram(
      [
        final("800 m", ["HOMO Camille"], "19:00", "F"),
        final("800 m", ["HOMO Camille"], "19:10", "M"),
        final("100 m", ["HOMO Camille"], "19:20", "X"),
      ],
      disciplines,
      [],
    );
    const schedule = scheduleProgram(
      ["19:00", "19:10", "19:20"],
      ["2099-06-28"],
      [],
      "Europe/London",
    );
    const result = programPlan("c", events, schedule, [], settled());
    if ("error" in result) throw new Error(result.error);
    expect(planDuplicate(result, [], [])).toEqual({ kind: "mixed", name: "Camille Homo" });
  });
});

describe("two new athletes whose names hold the same words (#3343)", () => {
  it("are two entries: « LI Wei » is not « WEI Li »", () => {
    const { events, schedule } = setUp([
      final("800 m", ["LI Wei", "WEI Li"]),
      final("100 m", ["Wei LI"]),
    ]);
    const plan = programPlan("c", events, schedule("Europe/London"), [], settled());
    expect(plan).toMatchObject({
      athletes: [{ name: "Wei Li" }, { name: "Li Wei" }],
      events: [{ entries: [{ new: 0 }, { new: 1 }] }, { entries: [{ new: 0 }] }],
    });
  });
});

describe("a name printed with and without capitals", () => {
  it.each([
    [["NOUVEAU Zed"], ["Nouveau Zed"]],
    [["Nouveau Zed"], ["NOUVEAU Zed"]],
  ])("is one athlete to create (%s then %s)", (first, second) => {
    const { events, schedule } = setUp([final("800 m", first), final("100 m", second)]);
    const plan = programPlan("c", events, schedule("Europe/London"), [], settled());
    expect(plan).toMatchObject({ athletes: [{ name: "Zed Nouveau" }] });
    expect("athletes" in plan && plan.athletes).toHaveLength(1);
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

  it("knows Hungary and Ireland, by their code or their English name (#3080)", () => {
    const { plan: p } = plan(
      relay([
        ["HUN", "Hongrie"],
        ["", "Ireland"],
      ]),
    );
    expect(p).toMatchObject({
      athletes: [
        { name: "Hongrie", countryCode: "HUN", team: true },
        { name: "Irlande", countryCode: "IRL", team: true },
      ],
    });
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

  it("announces as many teams to create as it creates, two teams of one country included (#2995)", () => {
    const final = relay([
      ["FRA", "France"],
      ["FRA", "France U23"],
      ["JAM", "Jamaica"],
      ["USA", "United States"],
    ]);
    const { events, plan: p } = plan(final);
    const reads = readEntries(events[0]!, 0, settled());
    expect(reads.map((r) => r.status)).toEqual(["new", "repeated", "new", "known"]);
    expect(enteredCount(reads)).toBe(3);
    if ("error" in p) throw new Error(p.error);
    expect(p.athletes.map((a) => a.name)).toEqual(["France", "Jamaïque"]);
    expect(athletesToCreate(events, [0], settled())).toHaveLength(2);
  });

  it("leaves a team put aside out of the counts, and one without a country open (#2995)", () => {
    const { events } = plan(
      relay([
        ["XXX", "Atlantis"],
        ["YYY", "Lemuria"],
      ]),
    );
    const choices = settled({ countries: { "0:0": "skip" } });
    const reads = readEntries(events[0]!, 0, choices);
    expect(reads.map((r) => r.status)).toEqual(["skipped", "open"]);
    expect(enteredCount(reads)).toBe(1);
    expect(athletesToCreate(events, [0], choices)).toEqual([]);
  });

  it("links a team on the preview once its country is chosen, as the server does (#2995)", () => {
    const { events } = plan(
      relay([
        ["XXX", "Atlantis"],
        ["YYY", "Lemuria"],
      ]),
    );
    const countries = { "0:0": "USA", "0:1": "JAM" };
    const chosen = withCountries(events, teams, countries);
    expect(
      athletesToCreate(chosen, [0], settled({ countries })).map((n) => n.athlete.name),
    ).toEqual(["Jamaïque"]);
  });
});

describe("athletesToCreate", () => {
  it("names an athlete of two finals once, at the first, and none of a final not asked (#2995)", () => {
    const { events } = setUp([
      final("800m", ["NOUVEAU Zed", "DUPONT Jean"]),
      final("100m", ["NOUVEAU Zed", "AUTRE Max"]),
    ]);
    const named = (indexes: number[]) =>
      athletesToCreate(events, indexes, settled()).map((n) => [n.athlete.name, n.event]);
    expect(named([0, 1])).toEqual([
      ["Zed Nouveau", 0],
      ["Max Autre", 1],
    ]);
    expect(named([0])).toEqual([["Zed Nouveau", 0]]);
  });

  it("waits for the answer on a near name, then creates or links it", () => {
    const { events } = setUp([final("800m", ["DUPONT Jen"])]);
    const read = (names: Record<string, string>) => readEntries(events[0]!, 0, settled({ names }));
    expect(read({})).toEqual([{ status: "open" }]);
    expect(read({ "0:0": "a1" })).toEqual([{ status: "known", athleteId: "a1" }]);
    expect(read({ "0:0": "new" })).toMatchObject([{ status: "new" }]);
  });
});

describe("the limits of one import (#3081, #3346)", () => {
  // Letters only, all different: « Zabc Nouveau ».
  const letters = (n: number): string =>
    (n >= 26 ? letters(Math.floor(n / 26) - 1) : "") + String.fromCharCode(97 + (n % 26));
  const crowd = (count: number, from = 0) =>
    Array.from({ length: count }, (_, i) => `NOUVEAU Z${letters(from + i)}`);
  /** As many finals as sizes, each of its own discipline, all entrants new and different. */
  const program = (sizes: number[]) => {
    const names = sizes.map((_, i) => `Épreuve ${letters(i)}`);
    const finals = sizes.map((size, i) => final(names[i]!, crowd(size, i * 1000)));
    const events = matchProgram(
      finals,
      names.map((name) => ({ id: name, name })),
      known,
    );
    const schedule = scheduleProgram(
      finals.map((f) => f.time),
      ["2099-06-28"],
      [],
      "Europe/London",
    );
    const plan = (choices = settled(), existing: ExistingFinal[] = []) =>
      programPlan("c", events, schedule, existing, choices);
    return { events, plan };
  };

  it("takes a final of 200 entrants, and names the one that has more", () => {
    const most = program([200]);
    expect(programLimits(most.events, [], settled())).toEqual([]);
    expect(most.plan()).not.toHaveProperty("error");
    const over = program([2, 201]);
    expect(programLimits(over.events, [], settled())).toEqual([
      { kind: "entrants", index: 1, count: 201 },
    ]);
    expect(over.plan()).toEqual({ error: "PROGRAM_TOO_MANY_ENTRANTS" });
  });

  it("takes 100 finals, and counts them when there are more", () => {
    const most = program(Array(100).fill(1));
    expect(programLimits(most.events, [], settled())).toEqual([]);
    expect(most.plan()).not.toHaveProperty("error");
    const over = program(Array(101).fill(1));
    expect(programLimits(over.events, [], settled())).toEqual([{ kind: "finals", count: 101 }]);
    expect(over.plan()).toEqual({ error: "PROGRAM_TOO_MANY_FINALS" });
  });

  it("takes 1,000 new athletes, and counts them when there are more", () => {
    const most = program(Array(5).fill(200));
    expect(programLimits(most.events, [], settled())).toEqual([]);
    expect(most.plan()).not.toHaveProperty("error");
    const over = program([...Array(5).fill(200), 1]);
    expect(programLimits(over.events, [], settled())).toEqual([{ kind: "athletes", count: 1001 }]);
    expect(over.plan()).toEqual({ error: "PROGRAM_TOO_MANY_ATHLETES" });
  });

  it("counts neither a final left out, nor a locked one, nor an athlete printed twice", () => {
    const { events, plan } = program([2, 201]);
    expect(programLimits(events, [], settled({ ignored: [1] }))).toEqual([]);
    expect(plan(settled({ ignored: [1] }))).not.toHaveProperty("error");
    const locked: ExistingFinal = {
      slug: "c-big",
      discipline: events[1]!.discipline!.name,
      gender: "M",
      startsAt: "2099-06-28T18:00:00.000Z",
      locked: true,
      entrants: [],
    };
    expect(programLimits(events, [locked], settled())).toEqual([]);
    expect(plan(settled(), [locked])).not.toHaveProperty("error");
    const twice = setUp([final("800m", [...crowd(200), ...crowd(1)])]);
    expect(programLimits(twice.events, [], settled())).toEqual([]);
  });
});

describe("the marks of the PDF (#2921)", () => {
  const rules = {
    unit: "time",
    lowerIsBetter: true,
    markRange: { min: 9, max: 14 },
  } as const;
  const line = (name: string, personalBest?: string, seasonBest?: string) => ({
    name,
    countryCode: "FRA",
    personalBest,
    seasonBest,
  });
  const world = (...athletes: ReturnType<typeof line>[]) => {
    const finals = [{ ...final("100m", []), athletes }];
    const events = matchProgram(finals, [{ id: "100 m", name: "100 m", marks: rules }], known);
    const schedule = scheduleProgram(["19:00"], ["2099-06-28"], [], "Europe/London");
    return { events, schedule };
  };
  const onFile = (pr: string | null, sb: string | null): CatalogueMarks[] => [
    { athleteId: "a1", discipline: "100 m", pr, sb },
  ];
  const updates = (catalogue: CatalogueMarks[], ...marks: [string?, string?]) =>
    markUpdates(world(line("DUPONT Jean", ...marks)).events, [], settled(), catalogue).map((u) => [
      u.kind,
      u.from,
      u.to,
    ]);

  it("writes the PB and SB of an athlete the import creates, without a question", () => {
    const { events, schedule } = world(line("NOUVEAU Zed", "10.40", "10.72"));
    const plan = programPlan("c", events, schedule, [], settled());
    if ("error" in plan) throw new Error(plan.error);
    expect(plan.events[0]!.entries).toEqual([
      {
        new: 0,
        marks: [
          { kind: "pr", mark: "10.40" },
          { kind: "sb", mark: "10.72" },
        ],
      },
    ]);
  });

  it("proposes the marks a known athlete does not have, and a better SB", () => {
    expect(updates([], "10.40", "10.72")).toEqual([
      ["pr", null, "10.40"],
      ["sb", null, "10.72"],
    ]);
    expect(updates(onFile("10.40", "10.80"), "10.40", "10.72")).toEqual([["sb", "10.80", "10.72"]]);
  });

  it("never proposes a mark that is not better than the one on file", () => {
    expect(updates(onFile("10.45", "10.60"), "10.40", "10.72")).toEqual([]);
    expect(updates(onFile("10.45", "10.72"), "10.40", "10.72")).toEqual([]);
    // No PB on file, but an SB that beats the PB of the PDF.
    expect(updates(onFile(null, "10.30"), "10.40")).toEqual([]);
  });

  it("proposes the marks of an athlete printed twice once", () => {
    const twice = line("DUPONT Jean", undefined, "10.72");
    expect(markUpdates(world(twice, twice).events, [], settled(), [])).toHaveLength(1);
  });

  it("moves the PB on file with an SB that beats it", () => {
    expect(updates(onFile("10.50", "10.80"), undefined, "10.45")).toEqual([
      ["pr", "10.50", "10.45"],
      ["sb", "10.80", "10.45"],
    ]);
  });

  it("asks nothing for a locked final, nor for an event left out", () => {
    const { events } = world(line("DUPONT Jean", "10.40", "10.72"));
    const locked: ExistingFinal = {
      slug: "f",
      discipline: "100 m",
      gender: "M",
      startsAt: "2026-01-01T00:00:00.000Z",
      locked: true,
      entrants: [],
    };
    expect(markUpdates(events, [locked], settled(), [])).toEqual([]);
    expect(markUpdates(events, [], settled({ ignored: [0] }), [])).toEqual([]);
  });

  it("waits for one answer, then writes them all or none", () => {
    const { events, schedule } = world(line("DUPONT Jean", "10.40", "10.72"));
    expect(openPoints(events, schedule, [], settled())).toEqual([{ kind: "marks" }]);
    const entries = (marks: "take" | "keep") => {
      const plan = programPlan("c", events, schedule, [], settled({ marks }));
      if ("error" in plan) throw new Error(plan.error);
      return plan.events[0]!.entries;
    };
    expect(entries("keep")).toEqual([{ athleteId: "a1" }]);
    expect(entries("take")).toEqual([
      {
        athleteId: "a1",
        marks: [
          { kind: "pr", mark: "10.40" },
          { kind: "sb", mark: "10.72" },
        ],
      },
    ]);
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
