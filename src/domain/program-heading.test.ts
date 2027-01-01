import { describe, expect, it } from "vitest";

import { printedCity, printedDays, printedElsewhere, sameCity } from "./program-heading";

const day = (date: string) => ({ from: date, to: date });

describe("the date a start list prints", () => {
  it.each([
    ["28th June 2027", "2027-06-28"],
    ["Friday 8 January 2027", "2027-01-08"],
    ["Friday, 8 JAN 2027", "2027-01-08"],
    ["Day 2 - 8 January 2027", "2027-01-08"],
    ["January 8, 2027", "2027-01-08"],
    ["Vendredi 1er août 2027", "2027-08-01"],
    ["2027-01-08", "2027-01-08"],
    ["Phare Stadium - Tokyo (JPN), 31 December 2026", "2026-12-31"],
  ])("reads %s", (line, date) => {
    expect(printedDays(line)).toEqual(day(date));
  });

  it.each([
    ["5-8 January 2027", "2027-01-05", "2027-01-08"],
    ["5 to 8 January 2027", "2027-01-05", "2027-01-08"],
    ["30 December 2026 - 2 January 2027", "2026-12-30", "2027-01-02"],
    ["30 June - 2 July 2027", "2027-06-30", "2027-07-02"],
  ])("reads the days of a whole championship: %s", (line, from, to) => {
    expect(printedDays(line)).toEqual({ from, to });
  });

  it.each([
    "printed at SAT 27 JUN 2027 19:39",
    "printed at 2026-12-29 19:39",
    "World ranking as of 21 June 2027",
    "World Lead 9.75 KERVAL Fred 14 JUN 2027",
    "1 DUPONT Alice FRA 03 JAN 1999 10.95",
    "1 DUPONT Alice FRA 03 JAN 1999",
    "Start Time: 15:30",
    "31 February 2027",
    "Meeting Exemple 2027 - Start lists",
  ])("reads no day of the meeting in %s", (line) => {
    expect(printedDays(line)).toBeNull();
  });
});

describe("the city a start list prints", () => {
  it.each([
    ["Stade Exemple - Ville (FRA)", "Ville"],
    ["Phare Stadium - London (GBR), 30 December 2026", "London"],
    ["Stade Exemple, Fort-de-France (FRA)", "Fort-de-France"],
    ["Tokyo (JPN)", "Tokyo"],
  ])("reads %s", (line, city) => {
    expect(printedCity(line)).toBe(city);
  });

  it("reads none without a country after it", () => {
    expect(printedCity("Meeting Exemple League")).toBeNull();
    expect(printedCity("(FRA)")).toBeNull();
  });

  it("knows a city by its English or its French name, accents and case aside", () => {
    expect(sameCity("London", "Londres")).toBe(true);
    expect(sameCity("BRUSSELS", "Bruxelles")).toBe(true);
    expect(sameCity("Zürich", "Zurich")).toBe(true);
    expect(sameCity("Eugene", "Eugene, Oregon")).toBe(true);
    expect(sameCity("London", "Tokyo")).toBe(false);
  });
});

describe("a PDF of another day or another city (#2984)", () => {
  const tokyo = { startsOn: "2026-12-31", endsOn: "2026-12-31", city: "Tokyo" };

  it("tells the day and the city that are not the competition's", () => {
    expect(printedElsewhere({ days: [day("2026-12-30")], city: "London" }, tokyo)).toEqual({
      days: [day("2026-12-30")],
      city: "London",
    });
  });

  it("tells only what differs", () => {
    expect(printedElsewhere({ days: [day("2026-12-31")], city: "London" }, tokyo)).toEqual({
      days: [],
      city: "London",
    });
    expect(printedElsewhere({ days: [day("2026-12-30")], city: "Tokyo" }, tokyo)).toEqual({
      days: [day("2026-12-30")],
      city: null,
    });
  });

  it("says nothing of the right PDF, nor of what either side does not give", () => {
    expect(printedElsewhere({ days: [day("2026-12-31")], city: "Tokyo" }, tokyo)).toBeNull();
    expect(printedElsewhere({ days: [], city: null }, tokyo)).toBeNull();
    expect(printedElsewhere({ days: [], city: "London" }, { ...tokyo, city: null })).toBeNull();
  });

  it("accepts the dates of a whole championship that hold the competition's days", () => {
    const range = { from: "2026-12-29", to: "2027-01-02" };
    expect(printedElsewhere({ days: [range], city: null }, tokyo)).toBeNull();
  });
});
