import { expect, it } from "vitest";

import { splitEveningDocument } from "@/domain/evening-results";

import { INCIDENTS, inventResults, resultsText, type Incident } from "./results";
import { inventMeeting } from "./start-list";

const meeting = inventMeeting({ day: "2027-06-12" });
const results = inventResults(meeting);
const linesOf = (title: string) => results.find((r) => r.title === title)!.lines;

it("gives a result to every final played, and to no other race", () => {
  expect(results.map((r) => r.title)).toEqual(
    meeting.races.filter((r) => r.played).map((r) => r.title),
  );
});

it("puts every incident in a final of the program", () => {
  expect(results.flatMap((r) => r.incidents).sort()).toEqual(Object.keys(INCIDENTS).sort());
});

it("moves those behind up when an athlete is taken out", () => {
  const lines = linesOf("100m Women");
  expect(lines.at(-1)).toMatchObject({ place: null, mark: "DQ" });
  expect(lines.slice(0, 3).map((l) => l.place)).toEqual([1, 2, 3]);
});

it("skips the place after a tie", () => {
  const places = (title: string) =>
    linesOf(title)
      .slice(0, 5)
      .map((l) => l.place);
  expect(places("Pole Vault Men")).toEqual([1, 1, 3, 4, 5]);
  expect(places("200m Men")).toEqual([1, 2, 3, 3, 5]);
});

it("gives a clean evening without the incidents", () => {
  const clean = inventResults(meeting, { without: Object.keys(INCIDENTS) as Incident[] });
  expect(clean.flatMap((r) => r.lines).every((l) => l.place !== null)).toBe(true);
});

it("reads in the app as it was made", () => {
  const read = splitEveningDocument(resultsText(results));
  expect(read.finals.map((f) => f.rows.map((r) => [r.place, r.name, r.countryCode]))).toEqual(
    results.map((r) => r.lines.map((l) => [l.place, l.name, l.country])),
  );
});
