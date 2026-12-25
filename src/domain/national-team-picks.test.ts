import { describe, expect, it } from "vitest";

import {
  applyPick,
  familyNameOf,
  findPickable,
  pickableByEvent,
  teamStanding,
  type PickableAthlete,
} from "./national-team-picks";

const athlete = (over: Partial<PickableAthlete>): PickableAthlete => ({
  athleteId: "a",
  name: "Inès Démo",
  gender: "F",
  disciplines: [{ name: "100 m", family: "sprint" }],
  ...over,
});
const team = (women: number, men: number) => [
  ...Array.from({ length: women }, (_, i) => athlete({ athleteId: `f${i}`, gender: "F" })),
  ...Array.from({ length: men }, (_, i) => athlete({ athleteId: `m${i}`, gender: "M" })),
];
const rules = { teamSize: 15, minPerGender: 5 };

describe("teamStanding", () => {
  it("counts the picks and what each gender still lacks", () => {
    expect(teamStanding(rules, team(3, 4))).toEqual({
      picked: 7,
      left: 8,
      women: 3,
      men: 4,
      missingWomen: 2,
      missingMen: 1,
      closed: { F: false, M: false },
    });
  });

  it("closes a gender at ten, keeping five places for the other", () => {
    expect(teamStanding(rules, team(0, 9)).closed).toEqual({ F: false, M: false });
    expect(teamStanding(rules, team(0, 10))).toMatchObject({
      left: 5,
      missingWomen: 5,
      closed: { F: false, M: true },
    });
    expect(teamStanding(rules, team(10, 2)).closed).toEqual({ F: true, M: false });
  });

  it("closes both genders once the team is complete", () => {
    expect(teamStanding(rules, team(7, 8))).toMatchObject({
      left: 0,
      missingWomen: 0,
      missingMen: 0,
      closed: { F: true, M: true },
    });
  });

  it("follows the rules of the championship", () => {
    const small = { teamSize: 4, minPerGender: 0 };
    expect(teamStanding(small, team(3, 0)).closed.F).toBe(false);
    expect(teamStanding(small, team(4, 0)).closed.F).toBe(true);
  });
});

describe("applyPick", () => {
  const ines = athlete({ athleteId: "ines" });
  const tom = athlete({ athleteId: "tom", gender: "M" });

  it("adds an athlete last, and never twice", () => {
    expect(applyPick([ines], { athlete: tom, picked: true })).toEqual([ines, tom]);
    expect(applyPick([ines, tom], { athlete: ines, picked: true })).toEqual([ines, tom]);
  });

  it("takes an athlete out", () => {
    expect(applyPick([ines, tom], { athlete: ines, picked: false })).toEqual([tom]);
  });
});

describe("findPickable", () => {
  const ines = athlete({ athleteId: "ines", name: "Inès Démo" });
  const eli = athlete({
    athleteId: "eli",
    name: "Eli Démo",
    gender: "M",
    disciplines: [
      { name: "5000 m", family: "long" },
      { name: "Saut à la perche", family: "vertical_jumps" },
    ],
  });
  const ids = (search: Partial<Parameters<typeof findPickable>[1]>) =>
    findPickable([ines, eli], { query: "", animal: null, gender: null, ...search }).map(
      (a) => a.athleteId,
    );

  it("searches a name or an event, whatever the accents and the case", () => {
    expect(ids({ query: " INES " })).toEqual(["ines"]);
    expect(ids({ query: "saut a la" })).toEqual(["eli"]);
    expect(ids({ query: "personne" })).toEqual([]);
  });

  it("keeps a family, over any event of the athlete, and a gender", () => {
    expect(ids({ animal: "lievre" })).toEqual(["eli"]);
    expect(ids({ animal: "chat" })).toEqual(["eli"]);
    expect(ids({ gender: "F" })).toEqual(["ines"]);
    expect(ids({ animal: "guepard", gender: "M" })).toEqual([]);
  });
});

describe("pickableByEvent", () => {
  it("lists by family, then distance, then name, an athlete without event last", () => {
    const run = (athleteId: string, event: string, name = "Démo") =>
      athlete({ athleteId, name, disciplines: [{ name: event, family: "sprint" }] });
    const listed = pickableByEvent([
      athlete({ athleteId: "none", disciplines: [] }),
      athlete({ athleteId: "disc", disciplines: [{ name: "Disque", family: "throws" }] }),
      run("400", "400 m"),
      run("100b", "100 m", "Zoé Démo"),
      run("60", "60 m"),
      run("100a", "100 m", "Éli Démo"),
    ]);
    expect(listed.map((a) => a.athleteId)).toEqual(["60", "100a", "100b", "400", "disc", "none"]);
  });
});

describe("familyNameOf", () => {
  it("drops the first name only", () => {
    expect(familyNameOf("Inès Moreau")).toBe("Moreau");
    expect(familyNameOf("Anne-Lise Le Gall")).toBe("Le Gall");
    expect(familyNameOf("Moreau")).toBe("Moreau");
  });
});
