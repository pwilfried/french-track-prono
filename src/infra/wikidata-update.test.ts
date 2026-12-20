import { describe, expect, it } from "vitest";

import { UseCaseError } from "@/application/errors";
import { updateFromWikidata } from "@/application/wikidata-update";
import type { WikidataEntity, WikidataStatement } from "@/domain/wikidata-match";

import { createInMemoryWikidataAthleteStore, createInMemoryWikidataSource } from "./index";

// #1193: the weekly update, run with both fakes (Wikidata and the athletes' store).

const ENTITY = "http://www.wikidata.org/entity/";
const item = (id: string): WikidataStatement => ({
  rank: "normal",
  mainsnak: { snaktype: "value", datavalue: { type: "wikibase-entityid", value: { id } } },
});
const day = (date: string) => ({
  snaktype: "value",
  datavalue: { type: "time", value: { time: `+${date}T00:00:00Z`, precision: 11 } },
});
const best = (seconds: string, discipline: string, date: string): WikidataStatement => ({
  rank: "normal",
  mainsnak: {
    snaktype: "value",
    datavalue: { type: "quantity", value: { amount: `+${seconds}`, unit: `${ENTITY}Q11574` } },
  },
  qualifiers: {
    P2416: [item(discipline).mainsnak],
    P585: [day(date)],
    P276: [item("Q90").mainsnak],
  },
});

const ONE_HUNDRED = "Q164761";
const FRANCE: WikidataEntity = {
  id: "Q142",
  claims: {
    P984: [
      {
        rank: "normal",
        mainsnak: { snaktype: "value", datavalue: { type: "string", value: "FRA" } },
      },
    ],
  },
};
const PARIS: WikidataEntity = {
  id: "Q90",
  labels: { fr: { value: "Paris" }, en: { value: "Paris" } },
};

/** An invented French sprinter, born on `born`, with a 100 m PB of `pb` seconds. */
function sprinter(id: string, label: string, born: string, pb?: string): WikidataEntity {
  return {
    id,
    labels: { fr: { value: label } },
    descriptions: { fr: { value: `sprinteur né en ${born.slice(0, 4)}` } },
    claims: {
      P31: [item("Q5")],
      P641: [item("Q542")],
      P21: [item("Q6581097")],
      P27: [item("Q142")],
      P569: [{ rank: "normal", mainsnak: day(born) }],
      ...(pb ? { P2415: [best(pb, ONE_HUNDRED, "2025-06-21")] } : {}),
    },
    sitelinks: { frwiki: { title: label } },
  };
}

const athlete = (athleteId: string, name: string) => ({
  athleteId,
  name,
  countryCode: "FRA",
  gender: "M" as const,
});

function run(
  entities: WikidataEntity[],
  seed: Parameters<typeof createInMemoryWikidataAthleteStore>[0],
) {
  const wikidata = createInMemoryWikidataSource([FRANCE, PARIS, ...entities]);
  const athletes = createInMemoryWikidataAthleteStore(seed);
  return { wikidata, athletes, update: updateFromWikidata({ wikidata, athletes }) };
}

describe("updateFromWikidata", () => {
  it("links a sure athlete on its own, with birth date, Wikipedia link and PB", async () => {
    // Given an unknown athlete found once, under our name
    const { athletes, update } = run([sprinter("Q11", "Léo Inventé", "2001-03-04", "9.98")], {
      athletes: [athlete("a1", "Leo Invente")],
    });

    // When the weekly update runs
    const summary = await update.execute();

    // Then the link, the identity and the PB are saved, source Wikidata
    expect(athletes.athlete("a1")).toMatchObject({
      status: "linked",
      wikidataId: "Q11",
      birthDate: "2001-03-04",
      wikipediaUrl: "https://fr.wikipedia.org/wiki/L%C3%A9o_Invent%C3%A9",
    });
    expect(athletes.records()).toEqual([
      {
        athleteId: "a1",
        discipline: "100 m",
        kind: "pr",
        mark: "9.98",
        value: 9.98,
        date: "2025-06-21",
        meeting: "Paris",
        verified: false,
        source: "wikidata",
      },
    ]);
    expect(summary).toMatchObject({ linked: 1, toReview: 0, recordsUpdated: 1 });
  });

  it("sends two namesakes to the admin with their candidates, never choosing one", async () => {
    // Given two French sprinters of our athlete's name
    const { athletes, update } = run(
      [sprinter("Q21", "Max Pareil", "1994-01-01"), sprinter("Q22", "Max Pareil", "2002-05-06")],
      { athletes: [athlete("a1", "Max Pareil")] },
    );

    // When the weekly update runs
    const summary = await update.execute();

    // Then the athlete waits for the admin, with both candidates
    expect(athletes.athlete("a1")).toMatchObject({ status: "to_review", wikidataId: null });
    expect(athletes.athlete("a1").candidates).toEqual([
      {
        wikidataId: "Q21",
        label: "Max Pareil",
        description: "sprinteur né en 1994",
        birthDate: "1994-01-01",
        countryCode: "FRA",
      },
      {
        wikidataId: "Q22",
        label: "Max Pareil",
        description: "sprinteur né en 2002",
        birthDate: "2002-05-06",
        countryCode: "FRA",
      },
    ]);
    expect(athletes.records()).toEqual([]);
    expect(summary).toMatchObject({ linked: 0, toReview: 1 });
  });

  it("never searches an athlete marked absent, nor one waiting for the admin", async () => {
    const { wikidata, athletes, update } = run([sprinter("Q31", "Paul Absent", "2000-01-01")], {
      athletes: [
        { ...athlete("a1", "Paul Absent"), status: "absent" },
        { ...athlete("a2", "Paul Absent"), status: "to_review" },
      ],
    });

    const summary = await update.execute();

    expect(wikidata.searches).toEqual([]);
    expect(athletes.athlete("a1")).toMatchObject({ status: "absent", wikidataId: null });
    expect(athletes.athlete("a2")).toMatchObject({ status: "to_review", wikidataId: null });
    expect(summary).toMatchObject({ absent: 1, linked: 0, toReview: 0 });
  });

  it("reads linked athletes again by batches of 50, without searching them", async () => {
    // Given 120 linked athletes
    const entities = Array.from({ length: 120 }, (_, i) =>
      sprinter(`Q${1000 + i}`, `Coureur ${i}`, "1999-09-09"),
    );
    const { wikidata, athletes, update } = run(entities, {
      athletes: entities.map((e, i) => ({
        ...athlete(`a${i}`, `Coureur ${i}`),
        status: "linked" as const,
        wikidataId: e.id,
      })),
    });

    // When the weekly update runs
    const summary = await update.execute();

    // Then three reads (50, 50, 20), no search, and every birth date written
    expect(wikidata.searches).toEqual([]);
    expect(wikidata.reads.map((ids) => ids.length)).toEqual([50, 50, 20]);
    expect(athletes.athlete("a119").birthDate).toBe("1999-09-09");
    expect(summary).toMatchObject({ refreshed: 120, linked: 0 });
  });

  it("replaces an unverified PR with the mark of Wikidata, marked as its source", async () => {
    // Given a linked athlete with an unverified 100 m PR of unknown origin (the prod rows)
    const { athletes, update } = run([sprinter("Q41", "Hugo Relu", "1998-02-02", "10.05")], {
      athletes: [{ ...athlete("a1", "Hugo Relu"), status: "linked", wikidataId: "Q41" }],
      records: [
        {
          athleteId: "a1",
          discipline: "100 m",
          kind: "pr",
          mark: "10.20",
          value: 10.2,
          date: null,
          meeting: null,
          verified: false,
          source: null,
        },
      ],
    });

    const summary = await update.execute();

    expect(athletes.records()).toEqual([
      expect.objectContaining({ mark: "10.05", value: 10.05, verified: false, source: "wikidata" }),
    ]);
    expect(summary.recordsUpdated).toBe(1);
  });

  it("leaves a verified PR intact, and an unverified one Wikidata has no mark for", async () => {
    // Given a verified 100 m PR and an unverified 200 m one Wikidata does not know
    const verified = {
      athleteId: "a1",
      discipline: "100 m",
      kind: "pr" as const,
      mark: "10.30",
      value: 10.3,
      date: "2026-07-01",
      meeting: null,
      verified: true,
      source: "admin" as const,
    };
    const other = {
      ...verified,
      discipline: "200 m",
      mark: "20.90",
      value: 20.9,
      verified: false,
      source: null,
    };
    const { athletes, update } = run([sprinter("Q51", "Noé Vérifié", "1997-07-07", "10.01")], {
      athletes: [{ ...athlete("a1", "Noé Vérifié"), status: "linked", wikidataId: "Q51" }],
      records: [verified, other],
    });

    const summary = await update.execute();

    expect(athletes.records()).toEqual([verified, other]);
    expect(summary.recordsUpdated).toBe(0);
  });

  it("keeps the gap between a manual PR and the value Wikidata reads (#1319)", async () => {
    // Given a PR typed by the admin, and one already kept against another value
    const manual = (discipline: string, mark: string, value: number) => ({
      athleteId: "a1",
      discipline,
      kind: "pr" as const,
      mark,
      value,
      date: "2026-07-01",
      meeting: null,
      verified: true,
      source: "admin" as const,
    });
    const { athletes, update } = run([sprinter("Q52", "Léa Protégée", "1997-07-07", "10.01")], {
      athletes: [{ ...athlete("a1", "Léa Protégée"), status: "linked", wikidataId: "Q52" }],
      records: [manual("100 m", "10.30", 10.3)],
      gaps: [{ athleteId: "a1", discipline: "100 m", mark: "10.20", value: 10.2, settled: "kept" }],
    });

    // When Wikidata reads 10.01
    await update.execute();

    // Then the manual PR stays, and the gap opens again with the new value read
    expect(athletes.records()).toEqual([manual("100 m", "10.30", 10.3)]);
    expect(athletes.gaps()).toEqual([
      { athleteId: "a1", discipline: "100 m", mark: "10.01", value: 10.01, settled: null },
    ]);

    // And a second run reading the same value changes nothing
    await update.execute();
    expect(athletes.gaps()).toHaveLength(1);
  });

  it("stops with an error and erases nothing when Wikidata fails", async () => {
    // Given a linked athlete with a birth date and a PR, and Wikidata down
    const record = {
      athleteId: "a1",
      discipline: "100 m",
      kind: "pr" as const,
      mark: "10.10",
      value: 10.1,
      date: null,
      meeting: null,
      verified: false,
      source: "wikidata" as const,
    };
    const { wikidata, athletes, update } = run([], {
      athletes: [
        {
          ...athlete("a1", "Eli Gardé"),
          status: "linked",
          wikidataId: "Q61",
          birthDate: "2000-10-10",
          wikipediaUrl: "https://fr.wikipedia.org/wiki/Eli",
        },
      ],
      records: [record],
    });
    wikidata.getEntities = async () => {
      throw new UseCaseError("WIKIDATA_UNAVAILABLE");
    };
    const before = athletes.athlete("a1");

    // When the weekly update runs, then it fails, and every value stays
    await expect(update.execute()).rejects.toThrow(UseCaseError);
    expect(athletes.athlete("a1")).toEqual(before);
    expect(athletes.records()).toEqual([record]);
  });
});
