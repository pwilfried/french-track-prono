import { describe, expect, it } from "vitest";

import { isSameAthlete, sexToTell } from "./same-athlete";

const athlete = (name: string, over: Partial<Parameters<typeof isSameAthlete>[0]> = {}) => ({
  name,
  countryCode: "FRA",
  ...over,
});

// The same pairs run against the database in program-import-repository.contract.ts.
describe("isSameAthlete", () => {
  it.each([
    ["Sørensen Fictif", "Sorensen Fictif", true],
    ["O'Brien Fictif", "OBrien Fictif", true],
    ["Łukasz Weiß", "Lukasz Weiss", true],
    ["Li Wei", "Wei Li", false],
    ["Anna Un", "Anna Deux", false],
  ])("« %s » and « %s »: %s", (a, b, same) => {
    expect(isSameAthlete(athlete(a), athlete(b))).toBe(same);
  });

  it("tells a man from a woman of the same name, not an unknown or mixed sex", () => {
    const man = athlete("Camille Homonyme", { gender: "M" });
    expect(isSameAthlete(man, { ...man, gender: "F" })).toBe(false);
    expect(isSameAthlete(man, { ...man, gender: "M", countryCode: "BEL" })).toBe(true);
    expect(isSameAthlete(man, { ...man, gender: "X" })).toBe(true);
    expect(isSameAthlete(man, { ...man, gender: undefined })).toBe(true);
    expect(isSameAthlete(man, { ...man, gender: "F", team: true })).toBe(true);
  });

  it("tells two athletes of the same name apart by their birth dates, when both are known", () => {
    const one = athlete("Camille Homonyme", { birthDate: "2000-01-01" });
    expect(isSameAthlete(one, { ...one, birthDate: "2001-01-01" })).toBe(false);
    expect(isSameAthlete(one, { ...one, birthDate: null })).toBe(true);
  });
});

describe("sexToTell", () => {
  const man = athlete("Camille Homo", { gender: "M" });
  const woman = athlete("Camille Homo", { gender: "F" });

  it("tells the sex of an athlete who is not of the sex of the event", () => {
    expect(sexToTell(woman, "M", [woman])).toBe("F");
    expect(sexToTell(man, "M", [man, woman])).toBeNull();
  });

  it("tells both in a mixed event, or one whose sex is not known, when both are offered (#3343)", () => {
    for (const sex of ["X", null] as const) {
      expect([man, woman].map((a) => sexToTell(a, sex, [man, woman]))).toEqual(["M", "F"]);
      expect(sexToTell(man, sex, [man])).toBeNull();
    }
  });

  it("says nothing of a team", () => {
    expect(sexToTell({ ...man, team: true }, "F", [woman])).toBeNull();
  });
});
