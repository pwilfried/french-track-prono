import { describe, expect, it } from "vitest";

import { matchEvening, splitEveningDocument, type EveningEvent } from "./evening-results";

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
});
