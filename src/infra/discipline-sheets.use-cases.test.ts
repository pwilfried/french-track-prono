import { describe, expect, it } from "vitest";

import {
  getDisciplineSheet,
  setDisciplineRecord,
  setDisciplineTexts,
  type DisciplineSheetData,
} from "@/application/discipline-sheets";
import type { Entry } from "@/domain/event";

import { createInMemoryDisciplineSheetStore } from "./index";

const hundred: DisciplineSheetData = {
  name: "100 m",
  unit: "time",
  lowerIsBetter: true,
  description: "Une ligne droite.",
  tip: "Vise le podium.",
  records: [
    {
      gender: "F",
      scope: "france",
      mark: 10.73,
      holder: "Une Française",
      year: 1998,
      updatedOn: "2026-12-01",
    },
    {
      gender: "F",
      scope: "world",
      mark: 10.49,
      holder: "Une Américaine (USA)",
      year: 1988,
      updatedOn: "2026-12-01",
    },
    {
      gender: "M",
      scope: "world",
      mark: 9.58,
      holder: "Un Jamaïcain (JAM)",
      year: 2009,
      updatedOn: "2026-12-01",
    },
  ],
};

const world = (isAdmin = true) => {
  const store = createInMemoryDisciplineSheetStore([hundred], () => "2026-12-23");
  return { sheets: store.session({ isAdmin }), reader: store.session({ isAdmin: false }) };
};

const entry = (id: string, seasonBest: string | null): Entry => ({
  athleteId: id,
  slug: id,
  name: id,
  countryCode: "FRA",
  seasonBest,
});

describe("getDisciplineSheet", () => {
  it("gives a beginner the texts, the records of the sex of the event, world first, and the three favourites", async () => {
    // Given a 100 m with its texts and records, and a final of four women
    const { reader } = world();

    // When the player opens the sheet of the women's final
    const sheet = await getDisciplineSheet({ sheets: reader }).execute({
      event: {
        discipline: "100 m",
        gender: "F",
        status: "upcoming",
        entries: [
          entry("a", "11.02"),
          entry("b", "10.96"),
          entry("c", "10.99"),
          entry("d", "11.30"),
        ],
      },
      odds: null,
    });

    // Then
    expect(sheet).toMatchObject({ description: "Une ligne droite.", tip: "Vise le podium." });
    expect(sheet?.records.map((r) => [r.scope, r.mark])).toEqual([
      ["world", "10.49"],
      ["france", "10.73"],
    ]);
    expect(sheet?.favourites.map((f) => f.athleteId)).toEqual(["b", "c", "a"]);
  });

  it("shows no favourites once the event is finished", async () => {
    const { reader } = world();
    const sheet = await getDisciplineSheet({ sheets: reader }).execute({
      event: {
        discipline: "100 m",
        gender: "F",
        status: "finished",
        entries: [entry("a", "11.02")],
      },
      odds: null,
    });
    expect(sheet?.favourites).toEqual([]);
  });

  it("has no sheet for an unknown discipline", async () => {
    const { reader } = world();
    const sheet = await getDisciplineSheet({ sheets: reader }).execute({
      event: { discipline: "Course en sac", gender: "F", status: "upcoming", entries: [] },
      odds: null,
    });
    expect(sheet).toBeNull();
  });
});

describe("setDisciplineTexts", () => {
  it("lets an admin write the texts on one line, and clear one", async () => {
    const { sheets, reader } = world();
    await setDisciplineTexts({ sheets }).execute({
      name: "100 m",
      description: "  Cent   mètres\nsans virage. ",
      tip: " ",
    });
    expect(await reader.get("100 m")).toMatchObject({
      description: "Cent mètres sans virage.",
      tip: null,
    });
  });

  it("refuses a text over its bound, a player and an unknown discipline", async () => {
    const { sheets } = world();
    await expect(
      setDisciplineTexts({ sheets }).execute({
        name: "100 m",
        description: "a".repeat(401),
        tip: "",
      }),
    ).rejects.toMatchObject({ code: "DISCIPLINE_TEXT_TOO_LONG" });
    await expect(
      setDisciplineTexts({ sheets }).execute({
        name: "100 m",
        description: "",
        tip: "a".repeat(301),
      }),
    ).rejects.toMatchObject({ code: "DISCIPLINE_TEXT_TOO_LONG" });
    await expect(
      setDisciplineTexts({ sheets: world(false).sheets }).execute({
        name: "100 m",
        description: "x",
        tip: "",
      }),
    ).rejects.toMatchObject({ code: "NOT_ADMIN" });
    await expect(
      setDisciplineTexts({ sheets }).execute({ name: "Course en sac", description: "x", tip: "" }),
    ).rejects.toMatchObject({ code: "DISCIPLINE_NOT_FOUND" });
  });
});

describe("setDisciplineRecord", () => {
  it("lets an admin set a record as typed, dated today, and remove it with an empty mark", async () => {
    const { sheets, reader } = world();
    const record = {
      name: "100 m",
      gender: "M",
      scope: "france",
      holder: " Un  Français ",
      year: "2026",
    };

    await setDisciplineRecord({ sheets }).execute({ ...record, mark: "9,86" });
    expect((await reader.get("100 m"))?.records).toContainEqual({
      gender: "M",
      scope: "france",
      mark: 9.86,
      holder: "Un Français",
      year: 2026,
      updatedOn: "2026-12-23",
    });

    await setDisciplineRecord({ sheets }).execute({ ...record, mark: "" });
    expect(
      (await reader.get("100 m"))?.records.some((r) => r.scope === "france" && r.gender === "M"),
    ).toBe(false);
  });

  it("refuses an unreadable mark, a missing holder, a bad year or a sex the discipline has not", async () => {
    const { sheets } = world();
    const record = {
      name: "100 m",
      gender: "F",
      scope: "world",
      mark: "10.49",
      holder: "Une Athlète",
      year: "1988",
    };
    for (const wrong of [
      { mark: "vite" },
      { holder: " " },
      { year: "88" },
      { gender: "X" },
      { scope: "europe" },
    ]) {
      await expect(
        setDisciplineRecord({ sheets }).execute({ ...record, ...wrong }),
      ).rejects.toMatchObject({
        code: "RECORD_INVALID",
      });
    }
  });
});
