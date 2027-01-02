import { describe, expect, it } from "vitest";

import {
  announce,
  announcementResult,
  readAnnouncedNames,
  sexToSay,
  selectionChanges,
  type FrenchAthlete,
  type NameAnswer,
} from "./national-selection";
import { NATIONAL_TEAM_DEFAULTS } from "./national-team";

const rules = NATIONAL_TEAM_DEFAULTS;
const count = (athleteId: string, picks: number, name = athleteId) => ({ athleteId, name, picks });

describe("announce", () => {
  it("gives the selection points to each selected athlete", () => {
    const { selected } = announce(rules, { players: 10, counts: [count("ines", 5)] }, [
      "ines",
      "nobody-picked",
    ]);
    expect(selected).toEqual([
      { athleteId: "ines", points: 1, rare: false },
      { athleteId: "nobody-picked", points: 1, rare: false },
    ]);
  });

  it("adds the bonus just below 10 % of the players, not at 10 %", () => {
    const of = (picks: number, players: number) =>
      announce(rules, { players, counts: [count("ines", picks)] }, ["ines"]).selected[0];
    expect(of(9, 100)).toEqual({ athleteId: "ines", points: 3, rare: true });
    expect(of(10, 100)).toEqual({ athleteId: "ines", points: 1, rare: false });
    // Not rounded: 99 of 1,000 is 9.9 %.
    expect(of(99, 1000)?.rare).toBe(true);
    expect(of(100, 1000)?.rare).toBe(false);
  });

  it("gives no bonus with fewer than 50 players", () => {
    const of = (players: number) =>
      announce(rules, { players, counts: [count("ines", 1)] }, ["ines"]).selected[0];
    expect(of(49)).toEqual({ athleteId: "ines", points: 1, rare: false });
    expect(of(50)).toEqual({ athleteId: "ines", points: 3, rare: true });
  });

  it("follows the rules of the championship, and calls nothing rare without a bonus", () => {
    const crowd = { players: 20, counts: [count("ines", 4)] };
    const other = { ...rules, selectionPoints: 4, rareBonus: 6, rareBelowPercent: 25 };
    expect(announce({ ...other, rareMinPlayers: 20 }, crowd, ["ines"]).selected[0]).toEqual({
      athleteId: "ines",
      points: 10,
      rare: true,
    });
    expect(
      announce({ ...other, rareMinPlayers: 20, rareBonus: 0 }, crowd, ["ines"]).selected[0],
    ).toEqual({ athleteId: "ines", points: 4, rare: false });
  });

  it("names one great absent: the most picked athlete who is not selected", () => {
    const counts = [count("ines", 70), count("anna", 64), count("tom", 12)];
    expect(announce(rules, { players: 100, counts }, ["ines"]).greatAbsent).toEqual({
      athleteId: "anna",
      percent: 64,
    });
    expect(announce(rules, { players: 100, counts }, ["ines", "anna", "tom"]).greatAbsent).toBe(
      null,
    );
  });

  it("keeps one name on a tie, always the same one", () => {
    const counts = [count("b", 5, "Zoé Roche"), count("a", 5, "Éléa Vidal")];
    for (const order of [counts, [...counts].reverse()]) {
      expect(announce(rules, { players: 10, counts: order }, []).greatAbsent?.athleteId).toBe("a");
    }
  });

  it("names no great absent among so few players that it tells who picked", () => {
    const counts = [count("anna", 1)];
    expect(announce(rules, { players: 3, counts }, []).greatAbsent).toBeNull();
    expect(announce(rules, { players: 4, counts }, []).greatAbsent?.percent).toBe(25);
  });

  it("never says 0 %", () => {
    expect(
      announce(rules, { players: 1000, counts: [count("anna", 1)] }, []).greatAbsent?.percent,
    ).toBe(1);
  });
});

describe("announcementResult", () => {
  it("adds up the points of the player's own athletes", () => {
    const picks = ["ines", "anna", "elsa"].map((athleteId) => ({ athleteId }));
    expect(
      announcementResult(picks, [
        { athleteId: "ines", points: 1, rare: false },
        { athleteId: "elsa", points: 3, rare: true },
        { athleteId: "someone-else", points: 1, rare: false },
      ]),
    ).toEqual({ going: 2, points: 4, rare: 1 });
  });
});

const french = (athleteId: string, name: string, variants: string[] = []): FrenchAthlete => ({
  athleteId,
  name,
  gender: "F",
  disciplines: [],
  variants,
});
const FRENCH = [
  french("ines", "Inès Moreau"),
  french("elsa", "Elsa Garnier", ["Elsa Garnier-Petit"]),
  french("lou-1", "Lou Petit"),
  french("lou-2", "Lou Petit"),
];
const read = (text: string, answers: NameAnswer[] = [], selected: string[] = []) =>
  readAnnouncedNames(text, FRENCH, answers, selected);
const summary = (...args: Parameters<typeof read>) =>
  read(...args).lines.map((l) => [
    l.name,
    l.status,
    l.status === "missing" ? null : l.athlete.athleteId,
  ]);

describe("readAnnouncedNames", () => {
  it("recognises a name whatever its accents, case, word order or known variant", () => {
    expect(summary("MOREAU Ines\n\nElsa Garnier-Petit, 1500 m")).toEqual([
      ["MOREAU Ines", "recognised", "ines"],
      ["Elsa Garnier-Petit", "recognised", "elsa"],
    ]);
  });

  it("counts a name pasted twice once, also under two spellings", () => {
    const yes = { name: "Elsa Garnié", athleteId: "elsa", same: true };
    expect(summary("Inès Moreau\nInes MOREAU")).toHaveLength(1);
    expect(summary("Elsa Garnier\nElsa Garnié", [yes])).toHaveLength(1);
  });

  it("asks about a name almost recognised, and follows the answer", () => {
    const answer = (same: boolean) => [{ name: "Elsa Garnié", athleteId: "elsa", same }];
    expect(summary("Elsa Garnié")).toEqual([["Elsa Garnié", "toCheck", "elsa"]]);
    expect(summary("Elsa Garnié", answer(true))).toEqual([["Elsa Garnié", "recognised", "elsa"]]);
    expect(summary("Elsa Garnié", answer(false))).toEqual([["Elsa Garnié", "missing", null]]);
  });

  it("asks about a known athlete under another first name (#2924)", () => {
    expect(summary("MOREAU Agnès-Marie")).toEqual([["MOREAU Agnès-Marie", "toCheck", "ines"]]);
  });

  it("asks which one of two athletes of the same name, one after the other", () => {
    expect(summary("Lou Petit")).toEqual([["Lou Petit", "toCheck", "lou-1"]]);
    const no = { name: "Lou Petit", athleteId: "lou-1", same: false };
    expect(summary("Lou Petit", [no])).toEqual([["Lou Petit", "toCheck", "lou-2"]]);
    // Already in the published selection: not asked again.
    expect(summary("Lou Petit", [], ["lou-2"])).toEqual([["Lou Petit", "recognised", "lou-2"]]);
  });

  it("ignores an answer about an athlete the name does not look like", () => {
    const forged = { name: "Elsa Garnié", athleteId: "ines", same: true };
    expect(summary("Elsa Garnié", [forged])).toEqual([["Elsa Garnié", "toCheck", "elsa"]]);
  });

  it("says who is missing from the app and which line is not a name", () => {
    expect(summary("Lina Caron")).toEqual([["Lina Caron", "missing", null]]);
    expect(read("Inès Moreau\n400 m : <b>\nLina Caron").unreadable).toEqual(["400 m : <b>"]);
    expect(read("  \n")).toEqual({ lines: [], unreadable: [] });
  });
});

describe("a French man and a French woman of the same name (#3343)", () => {
  const woman = french("w", "Camille Homo");
  const man: FrenchAthlete = { ...french("m", "Camille Homo"), gender: "M" };
  const lines = (text: string, known: FrenchAthlete[], answers: NameAnswer[] = []) =>
    readAnnouncedNames(text, known, answers).lines.map((l) => [
      l.status,
      l.status === "missing" ? null : l.athlete.athleteId,
    ]);

  it("are both recognised when the lines say the sex", () => {
    expect(lines("Camille Homo, femmes\nHOMO Camille, 100 m hommes", [woman, man])).toEqual([
      ["recognised", "w"],
      ["recognised", "m"],
    ]);
  });

  it("are asked about without it, one after the other", () => {
    expect(lines("Camille Homo", [woman, man])).toEqual([["toCheck", "w"]]);
    const no = { name: "Camille Homo", athleteId: "w", same: false };
    expect(lines("Camille Homo", [woman, man], [no])).toEqual([["toCheck", "m"]]);
  });

  it("are never taken one for the other", () => {
    expect(lines("Camille Homo, hommes", [woman])).toEqual([["toCheck", "w"]]);
  });

  it("are one name to create at a time", () => {
    expect(lines("Camille Homo, femmes\nCamille Homo, hommes", [])).toEqual([["missing", null]]);
  });

  it("says the sex when the name alone does not tell who is offered", () => {
    expect(sexToSay("Camille Homo", man, [woman, man])).toBe("M");
    expect(sexToSay("Camille Homa", man, [woman, man])).toBe("M");
    expect(sexToSay("Camille Homo", woman, [woman])).toBe("F");
    expect(sexToSay("Camille Homa", woman, [woman])).toBeNull();
  });
});

describe("selectionChanges", () => {
  it("says who comes in and who goes out", () => {
    expect(selectionChanges(["Inès", "Elsa"], ["Elsa", "Lou"])).toEqual({
      added: ["Lou"],
      removed: ["Inès"],
    });
  });
});
