import { describe, expect, it } from "vitest";

import type { AthleteDraft } from "@/domain/athlete-import";
import type { Discipline } from "@/domain/discipline";

import {
  deleteAthlete,
  importAthletes,
  mergeAthlete,
  mergeOrder,
  previewAthleteImport,
  previewAthleteMerge,
} from "./athlete-cleanup";
import type { AthleteAdminRepository, AthleteMergeConflict, AthleteUse } from "./edit-athlete";
import { UseCaseError } from "./errors";

const disciplines: Discipline[] = [
  {
    name: "100 m",
    family: "sprint",
    unit: "time",
    lowerIsBetter: true,
    tolerance: 0.05,
    chronoMargin: 0.1,
    markRange: { min: 9, max: 14 },
  },
];

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fakeAthletes(
  options: {
    isAdmin?: boolean;
    uses?: AthleteUse[];
    conflicts?: AthleteMergeConflict[];
  } = {},
) {
  const imported: AthleteDraft[][] = [];
  const removed: string[] = [];
  const merged: [string, string][] = [];
  const no = async () => {
    throw new Error("not used here");
  };
  const athletes: AthleteAdminRepository = {
    list: async () => [
      {
        athleteId: "1",
        slug: "zelie-inventee",
        name: "Zélie Inventée",
        countryCode: "FRA",
        gender: "F",
        disciplines: ["100 m"],
        mainDiscipline: "100 m",
        managerPrice: null,
      },
    ],
    search: no,
    countries: no,
    qualityCounts: no,
    searchByQuality: no,
    nextDuplicate: no,
    markNotDuplicate: no,
    disciplineEvidence: no,
    applyDeducedDisciplines: no,
    undoDeducedDisciplines: no,
    linkSafeWikidata: no,
    undoSafeWikidata: no,
    find: no,
    pricingFiles: no,
    update: no,
    create: no,
    setDiscipline: no,
    removeDiscipline: no,
    setPrice: no,
    participation: no,
    pricingSeason: no,
    frozen: no,
    priceEligible: no,
    applyPrices: no,
    applyProposedPrices: no,
    undoProposedPrices: no,
    setManagerProfile: no,
    setRecord: no,
    listToReview: no,
    recordGaps: no,
    openRecordGaps: no,
    settleRecordGap: no,
    linkWikidata: no,
    unlinkWikidata: no,
    markAbsentFromWikidata: no,
    listWorldAthleticsToReview: no,
    linkWorldAthletics: no,
    unlinkWorldAthletics: no,
    removeVariant: no,
    markAbsentFromWorldAthletics: no,
    importMany: async (drafts) => {
      if (options.isAdmin === false) return "not_admin";
      imported.push(drafts);
      return drafts.length;
    },
    uses: async () => options.uses ?? [],
    remove: async (id) => {
      if (options.isAdmin === false) return "not_admin";
      if (id === "unknown") return "unknown";
      if ((options.uses ?? []).length > 0) return "in_use";
      removed.push(id);
      return "saved";
    },
    mergeConflicts: async () => options.conflicts ?? [],
    merge: async (fromId, intoId) => {
      if (options.isAdmin === false) return "not_admin";
      if ((options.conflicts ?? []).length > 0) return "conflict";
      merged.push([fromId, intoId]);
      return { slug: "zelie-inventee" };
    },
  };
  return { athletes, imported, removed, merged };
}

const paste = [
  "Nom;Pays;Sexe;Discipline;PB",
  "Zelie Inventee;FRA;F;100 m;11.20",
  "Léa Nouvelle;BEL;F;100 m;11.40",
  "Nina Neuve;FRA;F;100 m;vite",
  "Ana Douteuse;ESP;F;100 m;",
].join("\n");

describe("pasting athletes in the back-office", () => {
  it("shows what would happen to each line before creating anyone", async () => {
    const { athletes, imported } = fakeAthletes();

    const report = await previewAthleteImport({ athletes }).execute({ text: paste, disciplines });

    expect(report.map((line) => line.status)).toEqual(["known", "new", "invalid", "new"]);
    expect(imported).toEqual([]);
  });

  it("creates only the lines the admin kept, known and invalid lines never", async () => {
    const { athletes, imported } = fakeAthletes();

    const created = await importAthletes({ athletes }).execute({
      text: paste,
      create: [0, 1, 2],
      disciplines,
    });

    expect(created).toBe(1);
    expect(imported).toEqual([
      [
        {
          name: "Léa Nouvelle",
          countryCode: "BEL",
          gender: "F",
          slug: "lea-nouvelle",
          disciplines: [{ discipline: "100 m", isPrimary: true }],
          records: [{ discipline: "100 m", kind: "pr", mark: "11.40", value: 11.4 }],
        },
      ],
    ]);
  });

  it("refuses an empty paste, a paste with nothing to create, and a player", async () => {
    const { athletes } = fakeAthletes();

    await expect(
      importAthletes({ athletes }).execute({ text: " ", create: [0], disciplines }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_IMPORT_EMPTY"));
    await expect(
      importAthletes({ athletes }).execute({ text: paste, create: [0, 2], disciplines }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_IMPORT_NOTHING"));
    await expect(
      importAthletes(fakeAthletes({ isAdmin: false })).execute({
        text: paste,
        create: [1],
        disciplines,
      }),
    ).rejects.toEqual(new UseCaseError("NOT_ADMIN"));
  });
});

describe("merging two athletes", () => {
  it("merges a duplicate into the athlete kept and gives the slug kept", async () => {
    const { athletes, merged } = fakeAthletes();

    expect(await previewAthleteMerge({ athletes }).execute({ fromId: "2", intoId: "1" })).toEqual(
      [],
    );
    expect(await mergeAthlete({ athletes }).execute({ fromId: "2", intoId: "1" })).toBe(
      "zelie-inventee",
    );
    expect(merged).toEqual([["2", "1"]]);
  });

  it("says where the two athletes meet, and refuses the merge", async () => {
    const conflicts: AthleteMergeConflict[] = [
      { kind: "event", competition: "Meeting Fictif", discipline: "100 m", gender: "F" },
      { kind: "manager", league: "Ligue Test" },
    ];
    const { athletes, merged } = fakeAthletes({ conflicts });

    expect(await previewAthleteMerge({ athletes }).execute({ fromId: "2", intoId: "1" })).toEqual(
      conflicts,
    );
    await expect(mergeAthlete({ athletes }).execute({ fromId: "2", intoId: "1" })).rejects.toEqual(
      new UseCaseError("ATHLETE_MERGE_CONFLICT"),
    );
    expect(merged).toEqual([]);
  });

  it("refuses to merge an athlete into themselves", async () => {
    const { athletes } = fakeAthletes();

    await expect(mergeAthlete({ athletes }).execute({ fromId: "1", intoId: "1" })).rejects.toEqual(
      new UseCaseError("ATHLETE_MERGE_SAME"),
    );
  });
});

describe("deleting an athlete", () => {
  it("deletes an athlete never used", async () => {
    const { athletes, removed } = fakeAthletes();

    await deleteAthlete({ athletes }).execute({ athleteId: "1" });

    expect(removed).toEqual(["1"]);
  });

  it("refuses an athlete entered somewhere, and an unknown one", async () => {
    await expect(
      deleteAthlete(fakeAthletes({ uses: ["entries"] })).execute({ athleteId: "1" }),
    ).rejects.toEqual(new UseCaseError("ATHLETE_IN_USE"));
    await expect(deleteAthlete(fakeAthletes()).execute({ athleteId: "unknown" })).rejects.toEqual(
      new UseCaseError("ATHLETE_NOT_FOUND"),
    );
  });
});

describe("mergeOrder", () => {
  const side = (athleteId: string, entries: number) => ({
    athleteId,
    slug: athleteId,
    name: "Zélie Inventée",
    countryCode: "FRA",
    discipline: null,
    fromWikidata: false,
    entries,
    predictions: 0,
  });

  it("keeps the file on the most start lists, whichever comes first", () => {
    const [used, unused] = [side("used", 2), side("unused", 1)];
    expect(mergeOrder({ a: unused, b: used })).toEqual({ keep: used, drop: unused });
    expect(mergeOrder({ a: used, b: unused })).toEqual({ keep: used, drop: unused });
  });

  it("keeps the first file when both are used as much", () => {
    const [a, b] = [side("a", 1), side("b", 1)];
    expect(mergeOrder({ a, b })).toEqual({ keep: a, drop: b });
  });
});
