import { describe, expect, it } from "vitest";

import {
  blockingProblems,
  matchEvening,
  splitEveningDocument,
  type EveningEvent,
} from "./evening-results";

const DOC = `
Men's 100m Heats
1 Martin DUPONT FRA 10.20
Men's 100m Final
1 Alex EXEMPLE FRA 9.85
2 Ben TEST FRA 9.90
3 Carl ESSAI FRA 9.95
Women's 800m Semi-Final 1
1 Dana SAMPLE KEN 2:01.00
Men's 4x100m Relay Final
1 Heat X DNS
`;

const ev = (id: string, discipline: string, gender: "M" | "F", names: string[]): EveningEvent => ({
  id,
  slug: id,
  discipline,
  gender,
  unit: "time",
  entries: names.map((name, i) => ({ athleteId: `${id}-${i}`, name, countryCode: "FRA" })),
});

describe("evening results", () => {
  it("leaves heats and semi-finals apart and counts them", () => {
    const { finals, skipped } = splitEveningDocument(DOC);
    expect(finals.map((f) => f.discipline)).toEqual(["100m", "4x100m Relay"]);
    expect(skipped.map((s) => s.reason)).toEqual(["NOT_A_FINAL", "NOT_A_FINAL"]);
  });

  it("reads a round written after the sex, and never gives a youth final to the senior event", () => {
    const { finals, skipped } = splitEveningDocument(
      "100m Men Heat 1\n1 Martin DUPONT FRA 10.20\n100m Men U18 Final\n1 Alex EXEMPLE FRA 9.85",
    );
    expect(skipped.map((s) => [s.discipline, s.round])).toEqual([["100m", "Heat 1"]]);
    expect(finals.map((f) => [f.discipline, f.rows.length])).toEqual([["100m U18", 1]]);
    const [item] = matchEvening(finals, [ev("e1", "100 m", "M", ["Alex EXEMPLE"])]);
    expect(item!.problems).toEqual(["EVENT_UNKNOWN"]);
  });

  it("never attaches heat rows to the final of the same discipline", () => {
    const { finals } = splitEveningDocument(DOC);
    const hundred = finals.find((f) => f.discipline === "100m")!;
    expect(hundred.rows.map((r) => r.name)).toEqual(["Alex EXEMPLE", "Ben TEST", "Carl ESSAI"]);
  });

  it("flags a final that matches no event instead of guessing", () => {
    const { finals } = splitEveningDocument(DOC);
    const items = matchEvening(finals, []);
    expect(items.every((i) => i.event === null && i.problems[0] === "EVENT_UNKNOWN")).toBe(true);
  });

  it("matches a final with its event and judges it alone", () => {
    const { finals } = splitEveningDocument(DOC);
    const events = [ev("e1", "100 m", "M", ["Alex EXEMPLE", "Ben TEST", "Carl ESSAI"])];
    const [item] = matchEvening(finals, events);
    expect(item!.event?.id).toBe("e1");
    expect(item!.problems).toEqual([]);
    expect(item!.podium).toHaveLength(3);
  });

  it("flags an unknown athlete on the podium only", () => {
    const { finals } = splitEveningDocument(DOC);
    const events = [ev("e1", "100 m", "M", ["Alex EXEMPLE", "Ben TEST"])];
    expect(matchEvening(finals, events)[0]!.problems).toContain("ATHLETE_UNKNOWN");
  });

  it("proposes the closest name of the start list and takes it only when the admin picks it", () => {
    const { finals } = splitEveningDocument(DOC);
    const events = [ev("e1", "100 m", "M", ["Alex EXEMPLE", "Ben TEST", "Carl ESSAYE"])];
    const [item] = matchEvening(finals, events);
    expect(item!.problems).toContain("ATHLETE_UNKNOWN");
    const [suggestion] = item!.suggestions;
    expect(suggestion!.name).toBe("Carl ESSAI");
    expect(suggestion!.options[0]!.name).toBe("Carl ESSAYE");
    const [picked] = matchEvening(finals, events, {
      athlete: { 0: { [suggestion!.row]: suggestion!.options[0]!.athleteId } },
    });
    expect(picked!.problems).toEqual([]);
    expect(picked!.podium).toHaveLength(3);
  });

  it("ignores a pick that is not in the start list", () => {
    const { finals } = splitEveningDocument(DOC);
    const events = [ev("e1", "100 m", "M", ["Alex EXEMPLE", "Ben TEST"])];
    const [item] = matchEvening(finals, events, { athlete: { 0: { 2: "someone-else" } } });
    expect(item!.problems).toContain("ATHLETE_UNKNOWN");
  });

  it("lets the admin pick the event among the proposals, never outside them", () => {
    const { finals } = splitEveningDocument(DOC);
    const events = [
      ev("e1", "100 m", "M", ["Alex EXEMPLE", "Ben TEST", "Carl ESSAI"]),
      ev("e2", "100 m", "M", ["Alex EXEMPLE", "Ben TEST", "Carl ESSAI"]),
      ev("e3", "100 m", "F", ["Zoe X"]),
    ];
    const [ambiguous] = matchEvening(finals, events);
    expect(ambiguous!.problems).toEqual(["EVENT_AMBIGUOUS"]);
    expect(ambiguous!.proposals.map((e) => e.id)).toEqual(["e1", "e2"]);
    expect(matchEvening(finals, events, { event: { 0: "e2" } })[0]!.event?.id).toBe("e2");
    expect(matchEvening(finals, events, { event: { 0: "e3" } })[0]!.event).toBeNull();
  });

  describe("a final with one or two ranked athletes (#2382)", () => {
    const names = ["Alex EXEMPLE", "Ben TEST", "Carl ESSAI", "Dan RESTE"];
    const problems = (...rows: string[]) =>
      matchEvening(splitEveningDocument(["Men's 100m Final", ...rows].join("\n")).finals, [
        ev("e1", "100 m", "M", names),
      ])[0]!.problems;
    const first = "1 Alex EXEMPLE FRA 9.85";
    const second = "2 Ben TEST FRA 9.90";
    const out = "Carl ESSAI FRA DNF";

    it("asks to confirm the incomplete podium", () => {
      expect(problems(first, second, out)).toEqual(["PODIUM_INCOMPLETE"]);
      expect(problems(first)).toEqual(["PODIUM_INCOMPLETE"]);
    });

    it("refuses a gap, even one left by a name it does not know", () => {
      expect(problems(first, "3 Ben TEST FRA 9.90")).toEqual(["RESULT_INVALID"]);
      expect(problems(first, second, "4 Zed INCONNU FRA 9.99")).toEqual(["RESULT_INVALID"]);
    });

    it("asks for the unknown athlete of the podium first", () => {
      expect(problems(first, second, "3 Zed INCONNU FRA 9.99")).toEqual(["ATHLETE_UNKNOWN"]);
    });

    it("says when nobody is ranked", () => {
      expect(problems("Alex EXEMPLE FRA DNF", out)).toEqual(["NOBODY_RANKED"]);
    });

    it("lets the admin confirm the incomplete podium and the marks only", () => {
      expect(blockingProblems(["PODIUM_INCOMPLETE"], {})).toEqual(["PODIUM_INCOMPLETE"]);
      expect(blockingProblems(["PODIUM_INCOMPLETE"], { incomplete: true })).toEqual([]);
      expect(blockingProblems(["PODIUM_INCOMPLETE"], { outOfRange: true })).toEqual([
        "PODIUM_INCOMPLETE",
      ]);
      expect(blockingProblems(["MARK_OUT_OF_RANGE"], { outOfRange: true })).toEqual([]);
      expect(blockingProblems(["RESULT_INVALID"], { incomplete: true, outOfRange: true })).toEqual([
        "RESULT_INVALID",
      ]);
    });
  });
});

it("never attaches the results of a wheelchair race to the ordinary final (#2918)", () => {
  const { finals } = splitEveningDocument(
    "Men's 1500m Wheelchair Final\n1 Alex EXEMPLE FRA 2:58.10",
  );
  const [item] = matchEvening(finals, [ev("e1500", "1500 m", "M", ["Alex EXEMPLE"])]);
  expect(item!.event).toBeNull();
  expect(item!.problems).toEqual(["EVENT_UNKNOWN"]);
});
