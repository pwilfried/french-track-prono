import { describe, expect, it } from "vitest";

// The use cases of the record gaps (#1319), outside-in from the criterion of the issue, run on the
// in-memory fake of this layer (the application layer cannot import it).

import { createInMemoryAthleteAdminStore } from "./index";

import { listRecordGaps, settleRecordGap, type RecordGap } from "@/application/edit-athlete";
import { UseCaseError } from "@/application/errors";

const wikidataSays = (discipline: string, mark: string): RecordGap => ({
  discipline,
  kind: "pr",
  source: "wikidata",
  mark,
  date: "2026-07-01",
  meeting: null,
  readAt: "2026-12-14T03:00:00.000Z",
  settled: null,
});

function world() {
  const store = createInMemoryAthleteAdminStore(
    [
      {
        athleteId: "a1",
        slug: "ines-fictive",
        name: "Inès Fictive",
        countryCode: "FRA",
        gender: "F",
        disciplines: [
          { discipline: "400 m haies", isPrimary: true },
          { discipline: "400 m", isPrimary: false },
        ],
        records: [
          {
            discipline: "400 m haies",
            kind: "pr",
            mark: "55.12",
            date: "2026-06-04",
            meeting: null,
            source: "admin",
            verified: true,
          },
          {
            discipline: "400 m",
            kind: "pr",
            mark: "52.90",
            date: "2025-07-18",
            meeting: null,
            source: "admin",
            verified: true,
          },
        ],
        managerPrice: null,
        condition: "fit",
        wikidataStatus: "linked",
        wikidataId: "Q300",
        worldAthleticsStatus: "unknown",
        worldAthleticsId: null,
        suggestedDisciplines: [],
      },
    ],
    {},
    {},
    {},
    { a1: [wikidataSays("400 m haies", "55.40"), wikidataSays("400 m", "52.80")] },
  );
  return {
    admin: store.session({ isAdmin: true }),
    player: store.session({ isAdmin: false }),
  };
}

const settle = (athletes: ReturnType<typeof world>["admin"], choice: string, discipline: string) =>
  settleRecordGap({ athletes }).execute({ athleteId: "a1", discipline, kind: "pr", choice });

describe("record gaps between a manual PR and Wikidata (#1319)", () => {
  it("shows every gap of the athlete, by discipline, and lists them for the dashboard", async () => {
    // given two manual PRs Wikidata reads differently
    const { admin } = world();

    // when the admin opens the file
    const gaps = await listRecordGaps({ athletes: admin }).execute({ athleteId: "a1" });

    // then
    expect(gaps.map((g) => [g.discipline, g.mark])).toEqual([
      ["400 m", "52.80"],
      ["400 m haies", "55.40"],
    ]);
    expect((await admin.openRecordGaps()).map((g) => g.slug)).toEqual([
      "ines-fictive",
      "ines-fictive",
    ]);
  });

  it("keeps the manual PR in one tap, and the gap leaves the dashboard", async () => {
    const { admin } = world();

    await settle(admin, "keep", "400 m haies");

    const file = await admin.find("ines-fictive");
    expect(file?.records.find((r) => r.discipline === "400 m haies")?.mark).toBe("55.12");
    expect((await admin.openRecordGaps()).map((g) => g.discipline)).toEqual(["400 m"]);
  });

  it("takes the value read, then « Annuler » puts the manual PR back", async () => {
    const { admin } = world();

    await settle(admin, "take", "400 m haies");
    const taken = (await admin.find("ines-fictive"))?.records.find(
      (r) => r.discipline === "400 m haies",
    );
    expect(taken).toMatchObject({ mark: "55.40", source: "wikidata", verified: false });

    await settle(admin, "reopen", "400 m haies");
    const back = (await admin.find("ines-fictive"))?.records.find(
      (r) => r.discipline === "400 m haies",
    );
    expect(back).toMatchObject({ mark: "55.12", source: "admin", verified: true });
    expect(await admin.openRecordGaps()).toHaveLength(2);
  });

  it("refuses a gap already settled, an unknown choice and a player", async () => {
    const { admin, player } = world();
    await settle(admin, "keep", "400 m");

    await expect(settle(admin, "take", "400 m")).rejects.toEqual(
      new UseCaseError("RECORD_GAP_NOT_FOUND"),
    );
    await expect(settle(admin, "drop", "400 m haies")).rejects.toEqual(
      new UseCaseError("RECORD_GAP_NOT_FOUND"),
    );
    await expect(settle(player, "keep", "400 m haies")).rejects.toEqual(
      new UseCaseError("NOT_ADMIN"),
    );
  });
});
