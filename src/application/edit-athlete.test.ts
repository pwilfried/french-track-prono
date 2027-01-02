import { describe, expect, it } from "vitest";

import type { Discipline } from "@/domain/discipline";

import {
  createAthlete,
  editAthlete,
  editAthleteDiscipline,
  linkAthleteToWikidata,
  listAthletesToReview,
  markAthleteAbsentFromWikidata,
  linkAthleteToWorldAthletics,
  unlinkAthleteFromWorldAthletics,
  markAthleteAbsentFromWorldAthletics,
  setAthleteManagerProfile,
  setAthletePrice,
  removeAthleteVariant,
  unlinkAthleteFromWikidata,
  type AthleteAdminRepository,
} from "./edit-athlete";
import { UseCaseError } from "./errors";
import {
  applySuggestedPrices,
  athletePriceSuggestion,
  getAthleteFile,
  listAthletes,
  changedPrices,
  listManagerPrices,
  pricesInView,
  type ManagerPriceRow,
} from "./list-athletes";
import { setAthleteRecord } from "./set-athlete-record";

function repository(isAdmin = true) {
  const calls: unknown[][] = [];
  const write = async (...args: unknown[]) => {
    calls.push(args);
    return isAdmin ? ("saved" as const) : ("not_admin" as const);
  };
  const athletes: AthleteAdminRepository = {
    list: async () => [
      {
        athleteId: "2",
        slug: "b",
        name: "Sha'Carri Richardson",
        countryCode: "USA",
        gender: "F",
        disciplines: ["100 m"],
        mainDiscipline: "100 m",
        managerPrice: null,
      },
      {
        athleteId: "1",
        slug: "a",
        name: "Julien Alfred",
        countryCode: "LCA",
        gender: "F",
        disciplines: ["100 m"],
        mainDiscipline: "100 m",
        managerPrice: null,
      },
    ],
    search: async () => ({ items: [], total: 0 }),
    countries: async () => [],
    qualityCounts: async () => {
      throw new Error("not used here");
    },
    searchByQuality: async () => {
      throw new Error("not used here");
    },
    nextDuplicate: async () => null,
    markNotDuplicate: write,
    disciplineEvidence: async () => [],
    applyDeducedDisciplines: async () => "not_admin",
    undoDeducedDisciplines: async () => "not_admin",
    linkSafeWikidata: async () => "not_admin",
    undoSafeWikidata: async () => "not_admin",
    find: async (slug) =>
      slug === "a"
        ? {
            athleteId: "1",
            slug: "a",
            name: "Julien Alfred",
            countryCode: "LCA",
            gender: "F",
            disciplines: [
              { discipline: "200 m", isPrimary: false },
              { discipline: "100 m", isPrimary: true },
            ],
            records: [],
            managerPrice: null,
            condition: "fit",
            wikidataStatus: "unknown" as const,
            wikidataId: null,
            worldAthleticsStatus: "unknown" as const,
            worldAthleticsId: null,
            suggestedDisciplines: [],
          }
        : null,
    pricingFiles: async () => [],
    create: async (fields) => {
      calls.push(["create", fields]);
      return isAdmin ? { athleteId: "9", slug: `${fields.slug}-2` } : "not_admin";
    },
    update: (...args) => write("update", ...args),
    setDiscipline: (...args) => write("setDiscipline", ...args),
    removeDiscipline: (...args) => write("removeDiscipline", ...args),
    setRecord: (...args) => write("setRecord", ...args),
    setPrice: (...args) => write("setPrice", ...args),
    participation: async () => [
      { athleteId: "1", season: 2025, races: 6, scheduled: 16 },
      { athleteId: "2", season: 2025, races: 1, scheduled: 16 },
    ],
    pricingSeason: async () => ({ currentSeason: 2026, gamesPlayed: 0 }),
    frozen: async () => {
      if (!isAdmin) throw new UseCaseError("NOT_ADMIN");
      return [];
    },
    priceEligible: async () => {
      if (!isAdmin) throw new UseCaseError("NOT_ADMIN");
      return ["1", "2"];
    },
    applyProposedPrices: async () => "not_admin",
    undoProposedPrices: async () => "not_admin",
    applyPrices: async (prices) => {
      calls.push(["applyPrices", prices]);
      return isAdmin ? { updated: prices.length, frozen: 0 } : "not_admin";
    },
    setManagerProfile: (...args) => write("setManagerProfile", ...args),
    listToReview: async () => [],
    recordGaps: async () => [],
    openRecordGaps: async () => [],
    settleRecordGap: (...args) => write("settleRecordGap", ...args),
    linkWikidata: async (...args) => {
      calls.push(["linkWikidata", ...args]);
      return isAdmin ? ("saved" as const) : ("not_admin" as const);
    },
    unlinkWikidata: (...args) => write("unlinkWikidata", ...args),
    markAbsentFromWikidata: (...args) => write("markAbsentFromWikidata", ...args),
    listWorldAthleticsToReview: async () => [],
    linkWorldAthletics: async (...args) => {
      calls.push(["linkWorldAthletics", ...args]);
      return isAdmin ? ("saved" as const) : ("not_admin" as const);
    },
    removeVariant: (...args) => write("removeVariant", ...args),
    unlinkWorldAthletics: (...args) => write("unlinkWorldAthletics", ...args),
    markAbsentFromWorldAthletics: (...args) => write("markAbsentFromWorldAthletics", ...args),
    importMany: async () => 0,
    uses: async () => [],
    remove: (...args) => write("remove", ...args),
    mergeConflicts: async () => [],
    merge: async () => ({ slug: "a" }),
  };
  return { athletes, calls };
}

const sprint: Discipline = {
  name: "200 m",
  family: "sprint",
  unit: "time",
  lowerIsBetter: true,
  tolerance: 0.05,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};

describe("athletes in the back-office", () => {
  it("lists athletes by name, and shows the main discipline first", async () => {
    const { athletes } = repository();

    expect((await listAthletes({ athletes }).execute()).map((a) => a.name)).toEqual([
      "Julien Alfred",
      "Sha'Carri Richardson",
    ]);
    expect(
      (await getAthleteFile({ athletes }).execute({ slug: "a" })).disciplines[0]?.discipline,
    ).toBe("100 m");
    await expect(getAthleteFile({ athletes }).execute({ slug: "z" })).rejects.toEqual(
      new UseCaseError("ATHLETE_NOT_FOUND"),
    );
  });

  it("corrects an athlete, with the country in capitals, and refuses a bad country", async () => {
    const { athletes, calls } = repository();

    await editAthlete({ athletes }).execute({
      athleteId: "1",
      name: " Julien Alfred ",
      countryCode: "lca",
      gender: "F",
    });

    expect(calls).toEqual([
      ["update", "1", { name: "Julien Alfred", countryCode: "LCA", gender: "F" }],
    ]);
    await expect(
      editAthlete({ athletes }).execute({
        athleteId: "1",
        name: "X",
        countryCode: "LC",
        gender: "F",
      }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_INVALID"));
  });

  it("adds the 200 m to a 100 m runner, then makes it the main one, then removes it", async () => {
    const { athletes, calls } = repository();
    const useCase = editAthleteDiscipline({ athletes });

    await useCase.execute({ athleteId: "1", discipline: "200 m", action: "add" });
    await useCase.execute({ athleteId: "1", discipline: "200 m", action: "main" });
    await useCase.execute({ athleteId: "1", discipline: "200 m", action: "remove" });

    expect(calls).toEqual([
      ["setDiscipline", "1", "200 m", false],
      ["setDiscipline", "1", "200 m", true],
      ["removeDiscipline", "1", "200 m"],
    ]);
  });

  it("enters a PR read in the discipline's format, and a blank mark removes it", async () => {
    const { athletes, calls } = repository();
    const useCase = setAthleteRecord({ athletes });

    await useCase.execute({
      athleteId: "1",
      discipline: sprint,
      kind: "pr",
      mark: "21.92",
      date: "2023-08-25",
    });
    await useCase.execute({
      athleteId: "1",
      discipline: sprint,
      kind: "sb",
      mark: " ",
      date: "2026-01-01",
    });

    expect(calls).toEqual([
      [
        "setRecord",
        "1",
        { discipline: "200 m", kind: "pr", mark: "21.92", value: 21.92, date: "2023-08-25" },
      ],
      ["setRecord", "1", { discipline: "200 m", kind: "sb", mark: null, value: null, date: null }],
    ]);
  });

  it("refuses a mark that is not a time, a bad date, and a player", async () => {
    await expect(
      setAthleteRecord(repository()).execute({
        athleteId: "1",
        discipline: sprint,
        kind: "pr",
        mark: "2m10",
        date: "",
      }),
    ).rejects.toEqual(new UseCaseError("MARK_INVALID"));
    await expect(
      setAthleteRecord(repository()).execute({
        athleteId: "1",
        discipline: sprint,
        kind: "pr",
        mark: "21.92",
        date: "25/08/2023",
      }),
    ).rejects.toEqual(new UseCaseError("DATE_INVALID"));
    await expect(
      setAthleteRecord(repository(false)).execute({
        athleteId: "1",
        discipline: sprint,
        kind: "pr",
        mark: "21.92",
        date: "",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("creates Gémima Joseph with her main discipline and returns her slug", async () => {
    const { athletes, calls } = repository();

    const slug = await createAthlete({ athletes }).execute({
      name: "Gémima Joseph",
      countryCode: "fra",
      gender: "F",
      discipline: "200 m",
    });

    expect(slug).toBe("gemima-joseph-2");
    expect(calls).toEqual([
      ["create", { name: "Gémima Joseph", countryCode: "FRA", gender: "F", slug: "gemima-joseph" }],
      ["setDiscipline", "9", "200 m", true],
    ]);
    await expect(
      createAthlete({ athletes }).execute({
        name: "X",
        countryCode: "FRA",
        gender: "F",
        discipline: "",
      }),
    ).rejects.toEqual(new UseCaseError("DISCIPLINE_NOT_FOUND"));
    await expect(
      createAthlete(repository(false)).execute({
        name: "X",
        countryCode: "FRA",
        gender: "F",
        discipline: "100 m",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("setAthletePrice", () => {
  it("sets a price in whole credits and removes it when left empty", async () => {
    const { athletes, calls } = repository();

    await setAthletePrice({ athletes }).execute({ athleteId: "1", price: " 15 " });
    await setAthletePrice({ athletes }).execute({ athleteId: "1", price: "" });

    expect(calls).toEqual([
      ["setPrice", "1", 15],
      ["setPrice", "1", null],
    ]);
  });

  it.each(["0", "-3", "2.5", "douze"])("refuses %s with ATHLETE_PRICE_INVALID", async (price) => {
    const { athletes, calls } = repository();

    await expect(setAthletePrice({ athletes }).execute({ athleteId: "1", price })).rejects.toEqual(
      new UseCaseError("ATHLETE_PRICE_INVALID"),
    );
    expect(calls).toEqual([]);
  });
});

describe("setAthleteManagerProfile", () => {
  it("sets the condition picked in the list", async () => {
    const { athletes, calls } = repository();

    await setAthleteManagerProfile({ athletes }).execute({ athleteId: "1", condition: "doubtful" });

    expect(calls).toEqual([["setManagerProfile", "1", { condition: "doubtful" }]]);
  });

  it.each([["tired"], [""]])("refuses %j with ATHLETE_PROFILE_INVALID", async (condition) => {
    const { athletes, calls } = repository();

    await expect(
      setAthleteManagerProfile({ athletes }).execute({ athleteId: "1", condition }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_PROFILE_INVALID"));
    expect(calls).toEqual([]);
  });

  it("refuses a player with NOT_ADMIN", async () => {
    const { athletes } = repository(false);

    await expect(
      setAthleteManagerProfile({ athletes }).execute({ athleteId: "1", condition: "out" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("athletePriceSuggestion", () => {
  const file = {
    athleteId: "1",
    slug: "a",
    name: "Sprinteuse Fictive",
    countryCode: "FRA",
    gender: "F" as const,
    disciplines: [
      { discipline: "200 m", isPrimary: true },
      { discipline: "100 m", isPrimary: false },
    ],
    records: [
      {
        discipline: "100 m",
        kind: "pr" as const,
        mark: "10.70",
        date: "2026-07-01",
        meeting: null,
      },
      {
        discipline: "200 m",
        kind: "pr" as const,
        mark: "21.80",
        date: "2026-07-01",
        meeting: null,
      },
    ],
    managerPrice: 3,
    condition: "fit" as const,
    wikidataStatus: "unknown" as const,
    wikidataId: null,
    worldAthleticsStatus: "unknown" as const,
    worldAthleticsId: null,
    suggestedDisciplines: [],
  };
  const pricing = {
    curve: { a: 2, b: 111.6, cap: 45 },
    participation: {
      minFactor: 0.4,
      maxFactor: 1.2,
      fullRate: 0.5,
      unknownFactor: 0.8,
    },
    oldMarkPenalty: 0.05,
    unfitFactor: 0.5,
  };
  // 6 of 16 classed competitions: a factor of 1, the price of the level alone.
  const participation = {
    seasons: [{ season: 2025, races: 6, scheduled: 16 }],
    currentSeason: 2026,
    gamesPlayed: 0,
  };

  it("prices an athlete on their main discipline, whatever price the admin typed", () => {
    expect(
      athletePriceSuggestion({
        file,
        disciplines: [sprint],
        pricing,
        participation,
        today: "2026-11-16",
      }),
    ).toMatchObject({ price: 20, mark: "21.80", basis: "recent" });
  });

  it("suggests nothing when the main discipline is unknown", () => {
    expect(
      athletePriceSuggestion({
        file,
        disciplines: [],
        pricing,
        participation,
        today: "2026-11-16",
      }),
    ).toBeNull();
  });
});

describe("applySuggestedPrices", () => {
  const pricing = {
    curve: { a: 2, b: 111.6, cap: 45 },
    participation: {
      minFactor: 0.4,
      maxFactor: 1.2,
      fullRate: 0.5,
      unknownFactor: 0.8,
    },
    oldMarkPenalty: 0.05,
    unfitFactor: 0.5,
  };
  const hundred: Discipline = { ...sprint, name: "100 m" };

  function catalogue(isAdmin = true) {
    const { athletes, calls } = repository(isAdmin);
    const withRecord = {
      athleteId: "1",
      slug: "a",
      name: "Julien Alfred",
      countryCode: "LCA",
      gender: "F" as const,
      disciplines: [{ discipline: "100 m", isPrimary: true }],
      records: [
        {
          discipline: "100 m",
          kind: "pr" as const,
          mark: "10.70",
          date: "2026-07-01",
          meeting: null,
        },
      ],
      managerPrice: 3,
      condition: "fit" as const,
      wikidataStatus: "unknown" as const,
      wikidataId: null,
      worldAthleticsStatus: "unknown" as const,
      worldAthleticsId: null,
      suggestedDisciplines: [],
    };
    athletes.pricingFiles = async () => [
      { ...withRecord, athleteId: "2", slug: "b", name: "Sha'Carri Richardson", records: [] },
      withRecord,
    ];
    return { athletes, calls };
  }

  it("applies every suggested price at once and names the athletes without one", async () => {
    const { athletes, calls } = catalogue();

    const result = await applySuggestedPrices({ athletes }).execute({
      disciplines: [hundred],
      pricing,
      today: "2026-11-16",
    });

    expect(result).toEqual({ updated: 1, frozen: 0, skipped: ["Sha'Carri Richardson"] });
    expect(calls).toEqual([["applyPrices", [{ athleteId: "1", price: expect.any(Number) }]]]);
  });

  it("prices each athlete on their own participation", async () => {
    const { athletes, calls } = catalogue();
    const files = await athletes.pricingFiles();
    const { records } = files.find((f) => f.athleteId === "1")!;
    athletes.pricingFiles = async () => files.map((f) => ({ ...f, records }));

    await applySuggestedPrices({ athletes }).execute({
      disciplines: [hundred],
      pricing,
      today: "2026-11-16",
    });

    const [[, prices]] = calls as [[string, { athleteId: string; price: number }[]]];
    const priceOf = (id: string) => prices.find((p) => p.athleteId === id)!.price;
    expect(priceOf("2")).toBeLessThan(priceOf("1"));
  });

  it("sends no price for an athlete without a race that makes them eligible (#2520)", async () => {
    const { athletes, calls } = catalogue();
    athletes.priceEligible = async () => ["2"];

    const result = await applySuggestedPrices({ athletes }).execute({
      disciplines: [hundred],
      pricing,
      today: "2026-11-16",
    });

    expect(result.updated).toBe(0);
    expect(calls).toEqual([["applyPrices", []]]);
  });

  it("refuses a non-admin", async () => {
    const { athletes } = catalogue(false);

    await expect(
      applySuggestedPrices({ athletes }).execute({
        disciplines: [hundred],
        pricing,
        today: "2026-11-16",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("listManagerPrices", () => {
  const pricing = {
    curve: { a: 2, b: 111.6, cap: 45 },
    participation: {
      minFactor: 0.4,
      maxFactor: 1.2,
      fullRate: 0.5,
      unknownFactor: 0.8,
    },
    oldMarkPenalty: 0.05,
    unfitFactor: 0.5,
  };
  const hundred: Discipline = { ...sprint, name: "100 m" };

  function catalogue(isAdmin = true) {
    const { athletes, calls } = repository(isAdmin);
    const file = {
      athleteId: "1",
      slug: "a",
      name: "Julien Alfred",
      countryCode: "LCA",
      gender: "F" as const,
      disciplines: [{ discipline: "100 m", isPrimary: true }],
      records: [
        {
          discipline: "100 m",
          kind: "pr" as const,
          mark: "10.70",
          date: "2026-07-01",
          meeting: null,
        },
      ],
      managerPrice: 3,
      condition: "fit" as const,
      wikidataStatus: "unknown" as const,
      wikidataId: null,
      worldAthleticsStatus: "unknown" as const,
      worldAthleticsId: null,
      suggestedDisciplines: [],
    };
    const other = { athleteId: "2", slug: "b", name: "Sha'Carri Richardson", managerPrice: 7 };
    athletes.pricingFiles = async () => [{ ...file, ...other, records: [] }, file];
    return { athletes, calls };
  }

  it("reads 1,600 athletes in a few calls, never one per athlete, to list and to apply (#2653)", async () => {
    const { athletes } = catalogue();
    const [, file] = await athletes.pricingFiles();
    const many = Array.from({ length: 1600 }, (_, i) => ({
      ...file!,
      athleteId: `${i}`,
      slug: `s${i}`,
    }));
    athletes.pricingFiles = async () => many;
    let calls = 0;
    const counted = new Proxy(athletes, {
      get(target, key, receiver) {
        calls += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    const input = { disciplines: [hundred], pricing, today: "2026-11-16" };

    expect(await listManagerPrices({ athletes: counted }).execute(input)).toHaveLength(1600);
    expect(calls).toBeLessThanOrEqual(5);

    calls = 0;
    await applySuggestedPrices({ athletes: counted }).execute(input);
    expect(calls).toBeLessThanOrEqual(5);
  });

  it("lists each athlete with their current price, the suggested one and whether it is kept", async () => {
    const { athletes, calls } = catalogue();
    athletes.frozen = async () => ["1"];

    const rows = await listManagerPrices({ athletes }).execute({
      disciplines: [hundred],
      pricing,
      today: "2026-11-16",
    });

    expect(rows.map((r) => [r.name, r.current, r.suggestion !== null, r.frozen])).toEqual([
      ["Julien Alfred", 3, true, true],
      ["Sha'Carri Richardson", 7, false, false],
    ]);
    expect(rows[0]).toMatchObject({ slug: "a", discipline: "100 m", gender: "F" });
    expect(calls).toEqual([]);
  });

  it("suggests no price to an athlete who is not eligible, and keeps the one typed by hand (#2520)", async () => {
    const { athletes } = catalogue();
    athletes.priceEligible = async () => ["2"];

    const rows = await listManagerPrices({ athletes }).execute({
      disciplines: [hundred],
      pricing,
      today: "2026-11-16",
    });

    expect(rows.map((r) => [r.athleteId, r.eligible, r.suggestion, r.current])).toEqual([
      ["1", false, null, 3],
      ["2", true, null, 7],
    ]);
  });

  it("prices the list as the bulk apply does", async () => {
    const { athletes, calls } = catalogue();
    const input = { disciplines: [hundred], pricing, today: "2026-11-16" };

    const rows = await listManagerPrices({ athletes }).execute(input);
    await applySuggestedPrices({ athletes }).execute(input);

    const [[, prices]] = calls as [[string, { athleteId: string; price: number }[]]];
    expect(prices).toEqual([{ athleteId: "1", price: rows[0].suggestion!.price }]);
  });

  it("refuses a non-admin", async () => {
    const { athletes } = catalogue(false);

    await expect(
      listManagerPrices({ athletes }).execute({
        disciplines: [hundred],
        pricing,
        today: "2026-11-16",
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("changedPrices", () => {
  const row = (over: Partial<ManagerPriceRow>): ManagerPriceRow => ({
    athleteId: "1",
    slug: "a",
    name: "A",
    discipline: "100 m",
    gender: "F",
    current: 10,
    suggestion: null,
    frozen: false,
    eligible: true,
    ...over,
  });
  const suggestion = (price: number) =>
    ({ price }) as unknown as NonNullable<ManagerPriceRow["suggestion"]>;

  it("keeps the athletes whose price would change and who are not kept", () => {
    const rows = [
      row({ athleteId: "same", suggestion: suggestion(10) }),
      row({ athleteId: "up", suggestion: suggestion(12) }),
      row({ athleteId: "new", current: null, suggestion: suggestion(4) }),
      row({ athleteId: "kept", suggestion: suggestion(30), frozen: true }),
      row({ athleteId: "none" }),
    ];

    expect(changedPrices(rows).map((r) => r.athleteId)).toEqual(["up", "new"]);
  });

  it("shows the athletes who are not eligible in their own view only (#2520)", () => {
    const rows = [
      row({ athleteId: "same", suggestion: suggestion(10) }),
      row({ athleteId: "up", suggestion: suggestion(12) }),
      row({ athleteId: "kept", suggestion: suggestion(30), frozen: true }),
      row({ athleteId: "no-mark" }),
      row({ athleteId: "no-race", eligible: false }),
      row({ athleteId: "no-race-bought", eligible: false, frozen: true }),
    ];
    const ids = (view: Parameters<typeof pricesInView>[1]) =>
      pricesInView(rows, view).map((r) => r.athleteId);

    expect(ids("all")).toEqual(["same", "up", "kept", "no-mark"]);
    expect(ids("changing")).toEqual(["up"]);
    expect(ids("frozen")).toEqual(["kept"]);
    expect(ids("missing")).toEqual(["no-mark"]);
    expect(ids("ineligible")).toEqual(["no-race", "no-race-bought"]);
  });
});

describe("removeAthleteVariant", () => {
  const variant = { athleteId: "1", name: "Julienne Alfred" };

  it("removes a spelling linked to the wrong athlete", async () => {
    const { athletes, calls } = repository();
    await removeAthleteVariant({ athletes }).execute(variant);
    expect(calls).toEqual([["removeVariant", "1", "Julienne Alfred"]]);
  });

  it("is refused to a player", async () => {
    const { athletes } = repository(false);
    await expect(removeAthleteVariant({ athletes }).execute(variant)).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});

describe("linking athletes to Wikidata", () => {
  it("links an athlete to the item chosen, undoes it and marks them absent", async () => {
    const { athletes, calls } = repository();

    await linkAthleteToWikidata({ athletes }).execute({ athleteId: "1", wikidataId: "Q42" });
    await unlinkAthleteFromWikidata({ athletes }).execute({ athleteId: "1" });
    await markAthleteAbsentFromWikidata({ athletes }).execute({ athleteId: "1" });

    expect(calls).toEqual([
      ["linkWikidata", "1", "Q42"],
      ["unlinkWikidata", "1"],
      ["markAbsentFromWikidata", "1"],
    ]);
  });

  it("refuses an item that is not a Wikidata identifier", async () => {
    const { athletes, calls } = repository();

    await expect(
      linkAthleteToWikidata({ athletes }).execute({ athleteId: "1", wikidataId: "42" }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_INVALID"));
    expect(calls).toEqual([]);
  });

  it("refuses every change from a player", async () => {
    const { athletes } = repository(false);

    await expect(
      linkAthleteToWikidata({ athletes }).execute({ athleteId: "1", wikidataId: "Q42" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      unlinkAthleteFromWikidata({ athletes }).execute({ athleteId: "1" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("says when the item is already linked to another athlete", async () => {
    const { athletes } = repository();
    athletes.linkWikidata = async () => "taken";

    await expect(
      linkAthleteToWikidata({ athletes }).execute({ athleteId: "1", wikidataId: "Q42" }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_WIKIDATA_TAKEN"));
  });

  it("lists the athletes to link by name", async () => {
    const { athletes } = repository();
    const candidates: never[] = [];
    athletes.listToReview = async () => [
      { athleteId: "2", slug: "b", name: "Zoé", countryCode: "FRA", gender: "F", candidates },
      { athleteId: "1", slug: "a", name: "Anne", countryCode: "FRA", gender: "F", candidates },
    ];

    expect((await listAthletesToReview({ athletes }).execute()).map((a) => a.name)).toEqual([
      "Anne",
      "Zoé",
    ]);
  });
});

describe("linking athletes to World Athletics", () => {
  it("links an athlete to the page typed, as a number or as its address, undoes it and marks them absent", async () => {
    const { athletes, calls } = repository();

    await linkAthleteToWorldAthletics({ athletes }).execute({
      athleteId: "1",
      worldAthleticsId: "14000001",
    });
    await linkAthleteToWorldAthletics({ athletes }).execute({
      athleteId: "1",
      worldAthleticsId: "https://worldathletics.org/athletes/france/ines-fictive-14000002",
    });
    await unlinkAthleteFromWorldAthletics({ athletes }).execute({ athleteId: "1" });
    await markAthleteAbsentFromWorldAthletics({ athletes }).execute({ athleteId: "1" });

    expect(calls).toEqual([
      ["linkWorldAthletics", "1", "14000001"],
      ["linkWorldAthletics", "1", "14000002"],
      ["unlinkWorldAthletics", "1"],
      ["markAbsentFromWorldAthletics", "1"],
    ]);
  });

  it("refuses what is neither a page number nor the address of a page", async () => {
    const { athletes, calls } = repository();

    await expect(
      linkAthleteToWorldAthletics({ athletes }).execute({
        athleteId: "1",
        worldAthleticsId: "Q42",
      }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_WORLD_ATHLETICS_ID_INVALID"));
    expect(calls).toEqual([]);
  });

  it("refuses every change from a player", async () => {
    const { athletes } = repository(false);

    await expect(
      linkAthleteToWorldAthletics({ athletes }).execute({ athleteId: "1", worldAthleticsId: "1" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
    await expect(
      markAthleteAbsentFromWorldAthletics({ athletes }).execute({ athleteId: "1" }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });

  it("says when the page is already linked to another athlete", async () => {
    const { athletes } = repository();
    athletes.linkWorldAthletics = async () => "taken";

    await expect(
      linkAthleteToWorldAthletics({ athletes }).execute({ athleteId: "1", worldAthleticsId: "1" }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_WORLD_ATHLETICS_TAKEN"));
  });
});
