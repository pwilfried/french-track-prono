import { describe, expect, it } from "vitest";

import { parseTimetable, timetableReport } from "./timetable-import";

const parsed = (text: string) => {
  const result = parseTimetable(text, "2027");
  if ("error" in result) throw new Error(result.error);
  return result.rows;
};

describe("parseTimetable", () => {
  it("rejects an empty paste", () => {
    expect(parseTimetable(" \n ", "2027")).toEqual({ error: "TIMETABLE_EMPTY" });
  });

  it("reads a tab-separated line in any column order", () => {
    expect(parsed("2027-06-25\t20:35\t100 m\tF\tfinale")[0]).toEqual({
      localStart: "2027-06-25T20:35",
      discipline: "100 m",
      gender: "F",
      round: "final",
    });
    expect(parsed("Hommes;Saut en hauteur;25/06;9h30;Séries")[0]).toEqual({
      localStart: "2027-06-25T09:30",
      discipline: "Saut en hauteur",
      gender: "M",
      round: "series",
    });
  });

  it("reads a date and a time in the same cell", () => {
    expect(parsed("2027-06-25 20:35,100 m,F,demi")[0]!.localStart).toBe("2027-06-25T20:35");
  });

  it("takes a line with no round for a final", () => {
    expect(parsed("2027-06-25\t20:35\t100 m\tF")[0]!.round).toBe("final");
  });

  it("flags an impossible date or time", () => {
    expect(parsed("31/02/2027\t20:35\t100 m\tF")[0]!.localStart).toBeNull();
    expect(parsed("25/06/2027\t25:00\t100 m\tF")[0]!.localStart).toBeNull();
  });
});

describe("timetableReport", () => {
  const rows = parsed(
    [
      "2027-06-25\t20:35\t100 m\tF",
      "2027-06-25\t20:45\t100 m\tF",
      "2027-06-25\t21:00\tJavelot\tM",
    ].join("\n"),
  );

  it("matches disciplines regardless of case and accents", () => {
    const [line] = timetableReport(
      parsed("2027-06-25\t20:35\t100 M\tF"),
      ["100 m"],
      "euro-2027",
      [],
    );
    expect(line).toMatchObject({ discipline: "100 m", problems: [] });
  });

  it("flags an unknown discipline, a duplicate in the paste and one already in the competition", () => {
    const report = timetableReport(rows, ["100 m", "Javelot"], "euro-2027", [
      "euro-2027-m-javelot",
    ]);
    expect(report.map((l) => l.problems)).toEqual([[], ["DUPLICATE"], ["DUPLICATE"]]);
    expect(
      timetableReport(parsed("2027-06-25\t20:35\tMarteau\tF"), ["100 m"], "euro-2027", [])[0]!
        .problems,
    ).toEqual(["UNKNOWN_DISCIPLINE"]);
  });
});
