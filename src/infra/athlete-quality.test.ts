import { describe, expect, it } from "vitest";

import { createInMemoryAthleteAdminStore } from "./index";

import {
  listAthletesByQuality,
  readAthleteQuality,
  reviewDuplicate,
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
  suggestedDisciplines: [],
  ...over,
});

const store = () =>
  createInMemoryAthleteAdminStore([
    athlete("a1", "Zoé Inventée"),
    athlete("a2", "Zoe Inventee", { disciplines: [], managerPrice: null }),
    athlete("a3", "Autre Fictive", { wikidataStatus: "to_review" }),
  ]);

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
