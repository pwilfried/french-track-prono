import { describe, expect, it } from "vitest";

import { importReport } from "@/domain/start-list-import";

import { listImportCandidates, type ImportCandidate } from "./import-start-list";

const athlete = (over: Partial<ImportCandidate>): ImportCandidate => ({
  athleteId: "w",
  name: "Camille Homo",
  countryCode: "FRA",
  gender: "F",
  ...over,
});
const list = (gender: "F" | "M" | "X", athletes: ImportCandidate[]) =>
  listImportCandidates({ athletes: { list: async () => athletes } }).execute({ gender });
const row = (name: string) => ({
  name,
  countryCode: "FRA",
  seasonBest: null,
  personalBest: null,
});

describe("listImportCandidates", () => {
  it("lets the import ask about an athlete filed under the other sex (#3343)", async () => {
    // Given a woman of the catalogue, when her name is pasted in the start list of a men's event
    const candidates = await list("M", [athlete({})]);
    const [line] = importReport([row("HOMO Camille")], candidates, "M");

    // Then the admin is asked, no second file is made in silence
    expect(line).toMatchObject({ status: "ambiguous", choices: [{ athleteId: "w" }] });
  });

  it("links the namesake of the sex of the event without asking", async () => {
    const both = [athlete({}), athlete({ athleteId: "m", gender: "M" })];
    const [line] = importReport([row("HOMO Camille")], await list("M", both), "M");

    expect(line).toMatchObject({ status: "matched", athlete: { athleteId: "m" } });
  });

  it("only gives the relay teams of the sex of the event", async () => {
    const teams = (["F", "M", "X"] as const).map((gender) =>
      athlete({ athleteId: gender, name: "France", gender, team: true }),
    );

    expect((await list("X", teams)).map((a) => a.athleteId)).toEqual(["X"]);
  });
});
