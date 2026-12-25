import { describe, expect, it } from "vitest";

import {
  checkNationalTeam,
  frenchShortage,
  NATIONAL_TEAM_DEFAULTS,
  type NationalTeamRules,
} from "./national-team";

const rules = (change: Partial<NationalTeamRules> = {}): NationalTeamRules => ({
  ...NATIONAL_TEAM_DEFAULTS,
  opensOn: "2027-07-01",
  lockAt: "2027-08-01T21:59:00.000Z",
  ...change,
});

describe("checkNationalTeam", () => {
  it("accepts the rules proposed by default", () => {
    expect(checkNationalTeam(rules())).toBeNull();
  });

  it.each([
    ["an empty opening", { opensOn: "" }],
    ["an opening that is not a day", { opensOn: "2027-02-31" }],
    ["an empty lock", { lockAt: "" }],
    ["a lock before the opening", { lockAt: "2027-06-30T10:00:00.000Z" }],
    // Midnight in Paris is 22:00 UTC the day before, in summer.
    ["a lock at the very opening", { lockAt: "2027-06-30T22:00:00.000Z" }],
  ])("refuses %s", (_, change) => {
    expect(checkNationalTeam(rules(change))).toBe("NATIONAL_TEAM_DATES_INVALID");
  });

  it("accepts a lock one minute after the opening, at midnight in Paris", () => {
    expect(checkNationalTeam(rules({ lockAt: "2027-06-30T22:01:00.000Z" }))).toBeNull();
  });

  it.each([0, 51, 7.5, Number.NaN])("refuses a team of %s athletes", (teamSize) => {
    expect(checkNationalTeam(rules({ teamSize, minPerGender: 0 }))).toBe(
      "NATIONAL_TEAM_SIZE_INVALID",
    );
  });

  it("refuses a minimum per gender that both genders cannot reach together", () => {
    expect(checkNationalTeam(rules({ teamSize: 15, minPerGender: 7 }))).toBeNull();
    expect(checkNationalTeam(rules({ teamSize: 15, minPerGender: 8 }))).toBe(
      "NATIONAL_TEAM_GENDER_IMPOSSIBLE",
    );
    expect(checkNationalTeam(rules({ minPerGender: -1 }))).toBe("NATIONAL_TEAM_GENDER_IMPOSSIBLE");
  });

  it.each([
    ["selection points", { selectionPoints: -1 }],
    ["rare bonus", { rareBonus: -2 }],
    ["points of a final", { finalPoints: [8, 7, 6, 5, 4, 3, 2, -1] }],
    ["points of a final left empty", { finalPoints: [8, 7, 6, 5, 4, 3, 2, Number.NaN] }],
    ["selection points above the maximum", { selectionPoints: 1001 }],
    ["seven places only", { finalPoints: [8, 7, 6, 5, 4, 3, 2] }],
  ])("refuses invalid points: %s", (_, change) => {
    expect(checkNationalTeam(rules(change))).toBe("NATIONAL_TEAM_POINTS_INVALID");
  });

  it.each([
    { rareBelowPercent: 0 },
    { rareBelowPercent: 101 },
    { rareMinPlayers: 0 },
    { rareMinPlayers: 100001 },
  ])("refuses a rare pick threshold out of bounds: %o", (change) => {
    expect(checkNationalTeam(rules(change))).toBe("NATIONAL_TEAM_RARE_INVALID");
  });
});

describe("frenchShortage", () => {
  it("is null when the app has enough French athletes", () => {
    expect(frenchShortage(rules(), { women: 5, men: 10 })).toBeNull();
  });

  it("tells when there are fewer French athletes than picks", () => {
    expect(frenchShortage(rules(), { women: 7, men: 7 })).toBe("NATIONAL_TEAM_TOO_FEW_FRENCH");
  });

  it("tells when one gender cannot reach its minimum", () => {
    expect(frenchShortage(rules(), { women: 4, men: 30 })).toBe("NATIONAL_TEAM_GENDER_SHORT");
    expect(frenchShortage(rules(), { women: 30, men: 4 })).toBe("NATIONAL_TEAM_GENDER_SHORT");
  });
});
