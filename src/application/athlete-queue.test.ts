import { describe, expect, it } from "vitest";

import { readAthleteQueue } from "./athlete-queue";
import type { AthleteAdminRepository, AthleteListItem, WikidataReview } from "./edit-athlete";

const item = (id: string, name: string): AthleteListItem => ({
  athleteId: id,
  slug: id,
  name,
  countryCode: "FRA",
  gender: "F",
  disciplines: [],
  mainDiscipline: null,
  managerPrice: null,
});

function queueOf(options: {
  toLink?: WikidataReview[];
  noDiscipline?: AthleteListItem[];
  noPrice?: AthleteListItem[];
  evidence?: { athleteId: string; event: string; races: number }[];
}) {
  const by = {
    no_discipline: options.noDiscipline ?? [],
    no_price: options.noPrice ?? [],
    no_record: [],
    to_link: [],
    duplicates: [],
  };
  const athletes = {
    qualityCounts: async () => ({
      to_link: options.toLink?.length ?? 0,
      duplicates: 0,
      no_discipline: by.no_discipline.length,
      no_price: by.no_price.length,
      no_record: 0,
    }),
    listToReview: async () => options.toLink ?? [],
    nextDuplicate: async () => null,
    openRecordGaps: async () => [],
    disciplineEvidence: async () => options.evidence ?? [],
    searchByQuality: async (kind: keyof typeof by, limit: number) => ({
      items: by[kind].slice(0, limit),
      total: by[kind].length,
    }),
  } as unknown as AthleteAdminRepository;
  return readAthleteQueue({ athletes, disciplines: { list: async () => [{ name: "400 m" }] } });
}

const review = (id: string, name: string): WikidataReview => ({
  ...item(id, name),
  candidates: [],
});

describe("the athlete work queue", () => {
  it("puts what blocks the game before the prices", async () => {
    const queue = queueOf({
      toLink: [review("l", "Zelie Link")],
      noDiscipline: [item("d", "Alice Disc")],
      noPrice: [item("p", "Aaron Prix")],
    });
    const first = await queue.execute({ passed: [] });
    expect(first.card?.kind).toBe("to_link");
    expect(first.remaining).toBe(3);
    const second = await queue.execute({ passed: ["to_link:l"] });
    expect(second.card?.kind).toBe("no_discipline");
  });

  it("proposes the discipline deduced from the races", async () => {
    const queue = queueOf({
      noDiscipline: [item("d", "Alice Disc")],
      evidence: [{ athleteId: "d", event: "400 m", races: 3 }],
    });
    const { card } = await queue.execute({ passed: [] });
    expect(card).toMatchObject({ kind: "no_discipline", deduced: ["400 m"] });
  });

  it("brings a passed card back at the end, in the order it was passed", async () => {
    const queue = queueOf({ noPrice: [item("a", "A"), item("b", "B")] });
    expect((await queue.execute({ passed: ["no_price:a"] })).card?.key).toBe("no_price:b");
    const all = await queue.execute({ passed: ["no_price:b", "no_price:a"] });
    expect(all).toMatchObject({ onlyPassed: true, card: { key: "no_price:b" } });
  });

  it("says the queue is empty when nothing is left", async () => {
    expect(await queueOf({}).execute({ passed: [] })).toEqual({
      card: null,
      remaining: 0,
      onlyPassed: false,
    });
  });
});
