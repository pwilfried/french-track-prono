import { describe, expect, it } from "vitest";

import type { AnnouncementPoints, FrenchAthlete } from "@/domain/national-selection";
import { NATIONAL_TEAM_DEFAULTS } from "@/domain/national-team";

import { UseCaseError } from "./errors";
import {
  createSelectedAthletes,
  getNationalSelection,
  publishNationalSelection,
  type NationalSelectionRepository,
  type NationalSelectionSheet,
  type SelectionDates,
} from "./national-selection";

const lockAt = "2027-08-01T21:59:00.000Z";
const now = new Date("2027-08-02T10:00:00.000Z");
const competitionSlug = "mondiaux-2027";

const athlete = (athleteId: string, name: string): FrenchAthlete => ({
  athleteId,
  name,
  gender: "F",
  disciplines: [],
  variants: [],
});

// Application tests do not import the infra layer: a few lines of fake are enough here.
function fake(change: Partial<NationalSelectionSheet> = {}) {
  const published: (SelectionDates & AnnouncementPoints)[] = [];
  const created: unknown[] = [];
  const kept: unknown[] = [];
  const sheet: NationalSelectionSheet = {
    lockAt,
    rules: NATIONAL_TEAM_DEFAULTS,
    players: 100,
    counts: [
      { athleteId: "ines", name: "Inès Moreau", picks: 60 },
      { athleteId: "elsa", name: "Elsa Garnier", picks: 9 },
      { athleteId: "anna", name: "Anna Vidal", picks: 64 },
    ],
    french: [
      athlete("ines", "Inès Moreau"),
      athlete("elsa", "Elsa Garnier"),
      athlete("anna", "Anna Vidal"),
    ],
    published: null,
    ...change,
  };
  const selections: NationalSelectionRepository = {
    find: async () => sheet,
    publish: async (_, selection) => void published.push(selection),
    keepNames: async (names) => void kept.push(...names),
    createAthletes: async (athletes) => void created.push(...athletes),
  };
  return { selections, published, created, kept };
}

const input = {
  competitionSlug,
  text: "Inès Moreau\nElsa Garnié\nLina Caron",
  answers: [{ name: "Elsa Garnié", athleteId: "elsa", same: true }],
  announcedOn: "2027-08-02",
  nextOn: "2027-08-23",
  now,
};

describe("publishNationalSelection", () => {
  it("gives each selected athlete their points, and names the great absent", async () => {
    // given 100 players, 9 of whom picked Elsa
    const ports = fake();
    // when the admin publishes the names, one of them confirmed, one the app does not know
    await publishNationalSelection(ports).execute(input);
    // then the rare pick has its bonus, and the most picked of the others is the great absent
    expect(ports.published).toEqual([
      {
        announcedOn: "2027-08-02",
        nextOn: "2027-08-23",
        selected: [
          { athleteId: "ines", points: 1, rare: false },
          { athleteId: "elsa", points: 3, rare: true },
        ],
        greatAbsent: { athleteId: "anna", percent: 64 },
      },
    ]);
  });

  it.each([
    ["a name is to check", { answers: [] }, "NATIONAL_SELECTION_TO_CHECK"],
    ["a line is not a name", { text: "Inès Moreau\n<b>" }, "NATIONAL_SELECTION_TO_CHECK"],
    ["nobody is recognised", { text: "Lina Caron" }, "NATIONAL_SELECTION_SIZE_INVALID"],
    ["the paste is too long", { text: "a".repeat(10_001) }, "NATIONAL_SELECTION_SIZE_INVALID"],
    ["the day is ahead", { announcedOn: "2027-08-03" }, "NATIONAL_SELECTION_DATES_INVALID"],
    [
      "the day is before the lock",
      { announcedOn: "2027-07-31" },
      "NATIONAL_SELECTION_DATES_INVALID",
    ],
    ["the next one is not after", { nextOn: "2027-08-02" }, "NATIONAL_SELECTION_DATES_INVALID"],
  ])("publishes nothing while %s", async (_, change, code) => {
    const ports = fake();
    await expect(
      publishNationalSelection(ports).execute({ ...input, ...change }),
    ).rejects.toMatchObject({ code });
    expect(ports.published).toEqual([]);
  });

  it("keeps the other spelling the admin confirmed, recognised next time (#2924)", async () => {
    const { selections, kept } = fake();
    await publishNationalSelection({ selections }).execute(input);
    expect(kept).toEqual([{ athleteId: "elsa", name: "Elsa Garnié" }]);
  });

  it("stays published when the other spellings cannot be kept (#3344)", async () => {
    const { selections, published } = fake();
    selections.keepNames = async () => {
      throw new UseCaseError("NATIONAL_SELECTION_UNAVAILABLE");
    };
    await publishNationalSelection({ selections }).execute(input);
    expect(published).toHaveLength(1);
  });

  it("publishes nothing while the players can still pick", async () => {
    const ports = fake({ counts: null, lockAt: "2027-08-02T21:59:00.000Z" });
    await expect(publishNationalSelection(ports).execute(input)).rejects.toMatchObject({
      code: "NATIONAL_SELECTION_TOO_EARLY",
    });
  });
});

describe("getNationalSelection", () => {
  const published = {
    announcedOn: "2027-08-02",
    nextOn: "2027-08-23",
    publishedAt: "2027-08-02T10:00:00.000Z",
    athletes: [],
  };
  const datesOn = async (day: string, change = {}) =>
    (await getNationalSelection(fake(change)).execute({ competitionSlug, now: new Date(day) }))
      ?.dates;

  it("proposes today, then keeps the dates published, then proposes the next announcement", async () => {
    expect(await datesOn("2027-08-02T10:00:00Z")).toEqual({
      announcedOn: "2027-08-02",
      nextOn: null,
    });
    expect(await datesOn("2027-08-10T10:00:00Z", { published })).toEqual({
      announcedOn: "2027-08-02",
      nextOn: "2027-08-23",
    });
    expect(await datesOn("2027-08-23T10:00:00Z", { published })).toEqual({
      announcedOn: "2027-08-23",
      nextOn: null,
    });
  });
});

describe("createSelectedAthletes", () => {
  it("creates the athletes the app does not know", async () => {
    const ports = fake();
    await createSelectedAthletes(ports).execute({
      athletes: [{ name: "Gaël Morin", gender: "M" }],
    });
    expect(ports.created).toEqual([{ name: "Gaël Morin", gender: "M", slug: "gael-morin" }]);
  });

  it.each([
    [[]],
    [[{ name: "<b>Gaël</b>", gender: "M" as const }]],
    [[{ name: "Gaël Morin, 100 m", gender: "M" as const }]],
    [[{ name: "Gaël Morin", gender: "X" as "M" }]],
  ])("creates nothing from %o", async (athletes) => {
    const ports = fake();
    await expect(createSelectedAthletes(ports).execute({ athletes })).rejects.toMatchObject({
      code: "NATIONAL_SELECTION_ATHLETE_INVALID",
    });
    expect(ports.created).toEqual([]);
  });
});
