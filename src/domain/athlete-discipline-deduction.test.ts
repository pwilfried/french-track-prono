import { describe, expect, it } from "vitest";

import { deduceDisciplines, MAX_DEDUCED_ATHLETES } from "./athlete-discipline-deduction";

const names = ["100 m", "400 m haies", "Saut en longueur"];
const row = (athleteId: string, event: string, races = 1) => ({ athleteId, event, races });

describe("deducing the disciplines of an athlete from the races of their history", () => {
  it("proposes the discipline whose name is the event", () => {
    expect(deduceDisciplines([row("a", "100 m")], names)).toEqual([
      { athleteId: "a", discipline: "100 m", isPrimary: true },
    ]);
  });

  it("ignores the case of the event and returns the discipline name as spelled in the table", () => {
    expect(deduceDisciplines([row("a", "400 M HAIES")], names)).toEqual([
      { athleteId: "a", discipline: "400 m haies", isPrimary: true },
    ]);
  });

  it("proposes nothing for an event that is not exactly a discipline name", () => {
    const events = ["100m", "100 m ", "100 m haies", "Saut", "Longueur", "400 m h", ""];
    expect(
      deduceDisciplines(
        events.map((e) => row("a", e)),
        names,
      ),
    ).toEqual([]);
  });

  it("keeps the matching events of an athlete and drops the others", () => {
    const found = deduceDisciplines([row("a", "100 m"), row("a", "Relais 4x100 m")], names);
    expect(found.map((p) => p.discipline)).toEqual(["100 m"]);
  });

  it("makes the most raced discipline the main one, the first by name on a tie", () => {
    const found = deduceDisciplines(
      [
        row("a", "100 m", 2),
        row("a", "Saut en longueur", 5),
        row("b", "100 m", 3),
        row("b", "400 m haies", 3),
      ],
      names,
    );
    expect(found).toEqual([
      { athleteId: "a", discipline: "Saut en longueur", isPrimary: true },
      { athleteId: "a", discipline: "100 m", isPrimary: false },
      { athleteId: "b", discipline: "100 m", isPrimary: true },
      { athleteId: "b", discipline: "400 m haies", isPrimary: false },
    ]);
  });

  it("counts the same discipline written in two cases once, with their races added", () => {
    const found = deduceDisciplines(
      [row("a", "100 m", 1), row("a", "100 M", 1), row("a", "400 m haies", 1)],
      names,
    );
    expect(found).toEqual([
      { athleteId: "a", discipline: "100 m", isPrimary: true },
      { athleteId: "a", discipline: "400 m haies", isPrimary: false },
    ]);
  });

  it("proposes nothing when several disciplines share the name once the case is dropped", () => {
    expect(deduceDisciplines([row("a", "100 m")], ["100 m", "100 M"])).toEqual([]);
  });

  it("proposes nothing without evidence or without disciplines", () => {
    expect(deduceDisciplines([], names)).toEqual([]);
    expect(deduceDisciplines([row("a", "100 m")], [])).toEqual([]);
  });

  it("never proposes more athletes than one action may touch", () => {
    const evidence = Array.from({ length: MAX_DEDUCED_ATHLETES + 5 }, (_, i) =>
      row(`a${String(i).padStart(4, "0")}`, "100 m"),
    );
    const found = deduceDisciplines(evidence, names);
    expect(new Set(found.map((p) => p.athleteId)).size).toBe(MAX_DEDUCED_ATHLETES);
  });
});
