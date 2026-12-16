import { describe, expect, it } from "vitest";

import {
  filterAthletes,
  isValidStartList,
  MAX_START_LIST,
  searchAthletes,
  sortByDiscipline,
  sortStartList,
  startListSuggestions,
} from "./start-list";

const athletes = [
  { id: "1", name: "Julien Alfred" },
  { id: "2", name: "Marie-Josée Ta Lou-Smith" },
  { id: "3", name: "Sha'Carri Richardson" },
  { id: "4", name: "Gina Mariam Bass Bittaye" },
  { id: "5", name: "Brittany Broderick" },
];

describe("searchAthletes", () => {
  it("keeps the whole list, in order, without a query", () => {
    expect(searchAthletes(athletes, "  ").map((a) => a.id)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("puts a name that starts with the query first: ric finds Richardson first", () => {
    expect(searchAthletes(athletes, "ric").map((a) => a.id)).toEqual(["3", "5"]);
  });

  it("ignores accents and case", () => {
    expect(searchAthletes(athletes, "JOSEE").map((a) => a.id)).toEqual(["2"]);
    expect(searchAthletes(athletes, "josée").map((a) => a.id)).toEqual(["2"]);
  });

  it("finds nobody when nothing matches", () => {
    expect(searchAthletes(athletes, "zzz")).toEqual([]);
  });
});

describe("isValidStartList", () => {
  const list = (...ids: string[]) => ids.map((athleteId) => ({ athleteId }));

  it("accepts one to 24 different athletes", () => {
    expect(isValidStartList(list("a"))).toBe(true);
    expect(
      isValidStartList(list(...Array.from({ length: MAX_START_LIST }, (_, i) => `a${i}`))),
    ).toBe(true);
  });

  it("refuses an empty list, more than 24 athletes, a duplicate or a blank id", () => {
    expect(isValidStartList([])).toBe(false);
    expect(isValidStartList(list(...Array.from({ length: 25 }, (_, i) => `a${i}`)))).toBe(false);
    expect(isValidStartList(list("a", "b", "a"))).toBe(false);
    expect(isValidStartList(list("a", ""))).toBe(false);
  });
});

describe("sortByDiscipline", () => {
  it("puts the athletes whose main discipline it is first, then the others who run it, then the rest", () => {
    const sorted = sortByDiscipline([
      { name: "Zoé", fit: "other" as const },
      { name: "Anna", fit: "discipline" as const },
      { name: "Bea", fit: "primary" as const },
      { name: "Cleo", fit: "primary" as const },
    ]);

    expect(sorted.map((a) => a.name)).toEqual(["Bea", "Cleo", "Anna", "Zoé"]);
  });
});

describe("filterAthletes", () => {
  const athletes = [
    { name: "Ana", gender: "F" as const, countryCode: "FRA", disciplines: ["100 m", "200 m"] },
    { name: "Bea", gender: "F" as const, countryCode: "USA", disciplines: ["Saut en longueur"] },
    { name: "Carl", gender: "M" as const, countryCode: "FRA", disciplines: ["100 m"] },
  ];

  it("keeps the athletes matching every filter given", () => {
    expect(
      filterAthletes(athletes, { discipline: "100 m", gender: "F" }).map((a) => a.name),
    ).toEqual(["Ana"]);
    expect(filterAthletes(athletes, { country: "fra" }).map((a) => a.name)).toEqual([
      "Ana",
      "Carl",
    ]);
    expect(filterAthletes(athletes, {})).toHaveLength(3);
  });
});

describe("sortStartList", () => {
  const entry = (name: string, seasonBest: string | null) => ({ name, seasonBest });
  const names = (list: { name: string }[]) => list.map((e) => e.name);
  it("puts the fastest season best first in a race", () => {
    const list = [entry("A", "11.02"), entry("B", "10.71"), entry("C", "10.90")];
    expect(names(sortStartList(list, "time"))).toEqual(["B", "C", "A"]);
  });

  it("reads minutes in a long race", () => {
    const list = [entry("A", "4:01.20"), entry("B", "3:59.80")];
    expect(names(sortStartList(list, "time"))).toEqual(["B", "A"]);
  });

  it("puts the longest season best first in a jump or a throw, and the most points first", () => {
    const jumps = [entry("A", "6.80"), entry("B", "7,05"), entry("C", "6.95")];
    expect(names(sortStartList(jumps, "distance"))).toEqual(["B", "C", "A"]);
    const combined = [entry("A", "8125"), entry("B", "8600")];
    expect(names(sortStartList(combined, "points"))).toEqual(["B", "A"]);
  });

  it("puts athletes without a readable season best last, in their listed order", () => {
    const list = [entry("A", null), entry("B", "10.95"), entry("C", "?"), entry("D", "10.80")];
    expect(names(sortStartList(list, "time"))).toEqual(["D", "B", "A", "C"]);
  });

  it("keeps the listed order when the unit is unknown, without changing the list given", () => {
    const list = [entry("A", "11.02"), entry("B", "10.71")];
    expect(names(sortStartList(list, undefined))).toEqual(["A", "B"]);
    sortStartList(list, "time");
    expect(names(list)).toEqual(["A", "B"]);
  });
});

describe("startListSuggestions (#1812)", () => {
  const warholm = { name: "Karsten Warholm", fit: "primary" as const, entered: false };
  const dosSantos = { name: "Alison dos Santos", fit: "primary" as const, entered: true };
  const sprinter = { name: "Marcell Jacobs", fit: "other" as const, entered: true };
  const stranger = { name: "Mark Jacobs", fit: "other" as const, entered: false };
  const all = [warholm, dosSantos, sprinter, stranger];

  it("offers the entered runners of the discipline without a search", () => {
    expect(startListSuggestions(all, "")).toEqual([dosSantos]);
  });

  it("offers every runner when no entered athlete runs the discipline", () => {
    expect(startListSuggestions([warholm, sprinter], "  ")).toEqual([warholm]);
  });

  it("finds a runner who is not entered by name", () => {
    expect(startListSuggestions(all, "warholm")).toEqual([warholm]);
  });

  it("finds an athlete without the discipline, entered ones first", () => {
    expect(startListSuggestions(all, "jacobs")).toEqual([sprinter, stranger]);
  });

  it("puts entered runners, then runners, then the entered, then the rest", () => {
    const a = { name: "Ana Lee", fit: "other" as const, entered: false };
    const b = { name: "Ben Lee", fit: "other" as const, entered: true };
    const c = { name: "Cat Lee", fit: "primary" as const, entered: false };
    const d = { name: "Dan Lee", fit: "discipline" as const, entered: true };
    expect(startListSuggestions([a, b, c, d], "lee")).toEqual([d, c, b, a]);
  });
});
