import { describe, expect, it } from "vitest";

import { createInMemoryAthleteAdminStore } from "./index";

import {
  linkSafeWikidata,
  listAthletesByQuality,
  proposeSafeWikidataLinks,
  undoSafeWikidataLinks,
  readAthleteQuality,
  proposeDeducedDisciplines,
  reviewDuplicate,
  takeDeducedDisciplines,
  undoDeducedDisciplines,
  proposePrices,
  undoProposedPrices,
} from "@/application/athlete-quality";

const athlete = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  athleteId: id,
  slug: id,
  name,
  countryCode: "FRA",
  gender: "F" as const,
  disciplines: [{ discipline: "100 m", isPrimary: true }],
  records: [],
  managerPrice: 12,
  condition: "fit" as const,
  wikidataStatus: "unknown" as const,
  wikidataId: null,
  worldAthleticsStatus: "unknown" as const,
  worldAthleticsId: null,
  suggestedDisciplines: [],
  ...over,
});

const store = () => {
  const made = createInMemoryAthleteAdminStore([
    athlete("a1", "Zoé Inventée"),
    athlete("a2", "Zoe Inventee", { disciplines: [], managerPrice: null }),
    athlete("a3", "Autre Fictive", { wikidataStatus: "to_review" }),
  ]);
  // Without such a race, no price is proposed (#2520).
  made.addRace("a1", "diamond_league");
  made.addRace("a2", "diamond_league");
  return made;
};

describe("the data quality of the athlete list", () => {
  it("counts each hole and the possible duplicates", async () => {
    const athletes = store().session({ isAdmin: true });
    const { counts, duplicate } = await readAthleteQuality({ athletes }).execute();
    expect(counts).toEqual({
      to_link: 1,
      duplicates: 1,
      no_discipline: 1,
      no_price: 1,
      no_record: 3,
    });
    expect(duplicate?.remaining).toBe(1);
    expect(duplicate?.sameSpelling).toBe(false);
  });

  it("lists the athletes behind a counter", async () => {
    const athletes = store().session({ isAdmin: true });
    const page = await listAthletesByQuality({ athletes }).execute({ kind: "no_price", limit: 10 });
    expect(page.items.map((a) => a.athleteId)).toEqual(["a2"]);
  });

  it("does not offer a pair again once it is marked not a duplicate, and offers it after undo", async () => {
    const athletes = store().session({ isAdmin: true });
    await reviewDuplicate({ athletes }).execute({ aId: "a2", bId: "a1" });
    expect((await readAthleteQuality({ athletes }).execute()).duplicate).toBeNull();
    await reviewDuplicate({ athletes }).execute({ aId: "a1", bId: "a2", undo: true });
    expect((await readAthleteQuality({ athletes }).execute()).counts.duplicates).toBe(1);
  });

  it("refuses a player marking a pair", async () => {
    const athletes = store().session({ isAdmin: false });
    await expect(
      reviewDuplicate({ athletes }).execute({ aId: "a1", bId: "a2" }),
    ).rejects.toMatchObject({
      code: "NOT_ADMIN",
    });
  });
});

describe("taking the disciplines deduced from the race history", () => {
  const names = ["100 m", "400 m haies"].map((name) => ({ name }));
  const bare = (id: string) => athlete(id, `Sans ${id}`, { disciplines: [], managerPrice: null });
  const deducing = (
    events: Record<string, { event: string; races: number }[]>,
    ids = ["b1", "b2"],
  ) => {
    const store = createInMemoryAthleteAdminStore(
      ids.map(bare),
      {},
      {},
      {},
      {},
      { events, disciplines: names.map((d) => d.name) },
    );
    return (isAdmin: boolean) => {
      const athletes = store.session({ isAdmin });
      return { athletes, disciplines: { list: async () => names } as never };
    };
  };

  it("proposes only exact matches, writes them, and Annuler takes them back once", async () => {
    const ports = deducing({
      b1: [{ event: "100 M", races: 2 }],
      b2: [{ event: "100m", races: 2 }],
    })(true);
    expect(await proposeDeducedDisciplines(ports).execute()).toEqual([
      { athleteId: "b1", discipline: "100 m", isPrimary: true },
    ]);
    const { batch, applied } = await takeDeducedDisciplines(ports).execute();
    expect(applied).toBe(1);
    expect((await ports.athletes.find("b1"))?.disciplines).toEqual([
      { discipline: "100 m", isPrimary: true },
    ]);
    expect((await ports.athletes.qualityCounts()).no_discipline).toBe(1);
    expect(await undoDeducedDisciplines(ports).execute({ batch: batch! })).toBe(1);
    expect(await undoDeducedDisciplines(ports).execute({ batch: batch! })).toBe(0);
    expect((await ports.athletes.qualityCounts()).no_discipline).toBe(2);
  });

  it("touches nobody on a double send", async () => {
    const ports = deducing({ b1: [{ event: "100 m", races: 1 }] })(true);
    expect((await takeDeducedDisciplines(ports).execute()).applied).toBe(1);
    expect(await takeDeducedDisciplines(ports).execute()).toEqual({ batch: null, applied: 0 });
  });

  it("refuses a caller who is not an admin and writes nothing", async () => {
    const make = deducing({ b1: [{ event: "100 m", races: 1 }] });
    await expect(takeDeducedDisciplines(make(false)).execute()).rejects.toMatchObject({
      code: "NOT_ADMIN",
    });
    expect((await make(true).athletes.find("b1"))?.disciplines).toEqual([]);
    await expect(
      undoDeducedDisciplines(make(false)).execute({ batch: "batch-1" }),
    ).rejects.toMatchObject({ code: "NOT_ADMIN" });
  });

  it("refuses forged proposals and an oversized batch at the port", async () => {
    const { athletes } = deducing({ b1: [{ event: "100 m", races: 1 }] })(true);
    expect(
      await athletes.applyDeducedDisciplines([
        { athleteId: "b1", discipline: "400 m haies", isPrimary: true },
      ]),
    ).toEqual({ batch: null, applied: 0 });
    const many = Array.from({ length: 201 }, (_, i) => ({
      athleteId: `x${i}`,
      discipline: "100 m",
      isPrimary: true,
    }));
    expect(await athletes.applyDeducedDisciplines(many)).toBe("too_many");
  });
});

describe("applying the proposed prices", () => {
  it("refuses a player and an oversized batch at the port", async () => {
    const player = store().session({ isAdmin: false });
    expect(await player.applyProposedPrices([{ athleteId: "a2", price: 5 }])).toBe("not_admin");
    expect(await player.undoProposedPrices("price-batch-1")).toBe("not_admin");
    const admin = store().session({ isAdmin: true });
    const many = Array.from({ length: 201 }, (_, i) => ({ athleteId: `x${i}`, price: 5 }));
    expect(await admin.applyProposedPrices(many)).toBe("too_many");
  });

  it("never overwrites a price, refuses a bad one, and takes a batch back once", async () => {
    const athletes = store().session({ isAdmin: true });
    const outcome = await athletes.applyProposedPrices([
      { athleteId: "a1", price: 99 },
      { athleteId: "a2", price: 0 },
    ]);
    expect(outcome).toEqual({ batch: null, applied: 0 });
    const done = await athletes.applyProposedPrices([{ athleteId: "a2", price: 7 }]);
    expect(done).toMatchObject({ applied: 1 });
    const { batch } = done as { batch: string };
    expect(await undoProposedPrices({ athletes }).execute({ batch })).toBe(1);
    expect(await undoProposedPrices({ athletes }).execute({ batch })).toBe(0);
  });

  it("proposes a price to the athletes who ran a big race, however many others have none (#2520)", async () => {
    const priced = {
      managerPrice: null,
      records: [
        {
          discipline: "100 m",
          kind: "pr" as const,
          mark: "10.95",
          date: null,
          meeting: null,
          source: "admin" as const,
          verified: true,
        },
      ],
    };
    const others = Array.from({ length: 201 }, (_, i) => athlete(`b${i}`, `Aa ${i}`, priced));
    const filled = createInMemoryAthleteAdminStore([
      ...others,
      athlete("z1", "Zoé Diamant", priced),
      athlete("z2", "Zoé Sans Marque", { managerPrice: null }),
      athlete("z3", "Zoé Déjà", { ...priced, managerPrice: 12 }),
    ]);
    filled.addRace("b0", "france_elite");
    for (const id of ["z1", "z2", "z3"]) filled.addRace(id, "diamond_league");

    const proposed = await proposePrices({
      athletes: filled.session({ isAdmin: true }),
    }).execute({
      disciplines: [
        {
          name: "100 m",
          family: "sprint",
          unit: "time",
          lowerIsBetter: true,
          tolerance: 0.05,
          chronoMargin: 0.1,
          markRange: { min: 9, max: 14 },
        },
      ],
      pricing: {
        curve: { a: 2, b: 111.6, cap: 45 },
        participation: { minFactor: 0.4, maxFactor: 1.2, fullRate: 0.5, unknownFactor: 0.8 },
        oldMarkPenalty: 0.05,
        unfitFactor: 0.5,
      },
      today: "2026-12-26",
    });

    expect(proposed.prices.map((p) => p.athleteId)).toEqual(["z1"]);
    expect(proposed.withoutMark).toBe(1);
  });

  it("refuses the use case to a player", async () => {
    const athletes = store().session({ isAdmin: false });
    await expect(undoProposedPrices({ athletes }).execute({ batch: "b" })).rejects.toMatchObject({
      code: "NOT_ADMIN",
    });
  });
});

describe("the safe Wikidata links", () => {
  const sure = {
    wikidataId: "Q42",
    label: "Zoe Inventee",
    description: null,
    birthDate: null,
    countryCode: "FRA",
  };
  const linking = (isAdmin: boolean, candidates: Record<string, (typeof sure)[]>) =>
    createInMemoryAthleteAdminStore(
      [
        athlete("c1", "Zoé Inventée", { wikidataStatus: "to_review" }),
        athlete("c2", "Autre Fictive", { wikidataStatus: "to_review" }),
      ],
      candidates,
    ).session({ isAdmin });

  it("links the sure ones, leaves the doubtful in the queue, and Annuler takes them back once", async () => {
    const athletes = linking(true, {
      c1: [sure],
      c2: [sure, { ...sure, wikidataId: "Q43" }],
    });
    expect(await proposeSafeWikidataLinks({ athletes }).execute()).toEqual([
      { athleteId: "c1", wikidataId: "Q42" },
    ]);
    const { batch, applied } = await linkSafeWikidata({ athletes }).execute();
    expect(applied).toBe(1);
    expect((await athletes.qualityCounts()).to_link).toBe(1);
    expect(await undoSafeWikidataLinks({ athletes }).execute({ batch: batch! })).toBe(1);
    expect(await undoSafeWikidataLinks({ athletes }).execute({ batch: batch! })).toBe(0);
    expect((await athletes.find("c1"))?.wikidataStatus).toBe("unknown");
  });

  it("touches nobody on a double send", async () => {
    const athletes = linking(true, { c1: [sure] });
    expect((await linkSafeWikidata({ athletes }).execute()).applied).toBe(1);
    expect(await linkSafeWikidata({ athletes }).execute()).toEqual({ batch: null, applied: 0 });
  });

  it("refuses forged links at the port and a caller who is not an admin", async () => {
    const athletes = linking(true, { c1: [sure], c2: [{ ...sure, label: "Someone Else" }] });
    expect(
      await athletes.linkSafeWikidata([
        { athleteId: "c2", wikidataId: "Q42" },
        { athleteId: "c1", wikidataId: "Q99" },
      ]),
    ).toEqual({ batch: null, applied: 0 });
    await expect(
      linkSafeWikidata({ athletes: linking(false, { c1: [sure] }) }).execute(),
    ).rejects.toMatchObject({
      code: "NOT_ADMIN",
    });
  });
});
