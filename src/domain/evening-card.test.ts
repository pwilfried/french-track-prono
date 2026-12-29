import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  BOARD_ROWS,
  eveningBoard,
  eveningCardDay,
  eveningCardOf,
  eveningCompetitions,
  type EveningFinal,
} from "./evening-card";

const final = (
  eventId: string,
  points: number,
  extra: Partial<EveningFinal> = {},
): EveningFinal => ({
  eventId,
  discipline: "100 m",
  gender: "F",
  points,
  joker: null,
  perfect: false,
  ...extra,
});

describe("eveningBoard", () => {
  it("lists the finals that scored first, the best first, then the others in their order", () => {
    const board = eveningBoard([final("a", 0), final("b", 5), final("c", 12), final("d", 0)]);
    expect(board.finals.map((f) => f.eventId)).toEqual(["c", "b", "a", "d"]);
    expect(board.others).toBe(0);
  });

  it("shows five rows at most: past five, the last row counts the other finals", () => {
    const finals = Array.from({ length: 12 }, (_, i) => final(`e${i}`, i === 3 ? 2 : 0));
    const board = eveningBoard(finals);
    expect(board.finals).toHaveLength(BOARD_ROWS - 1);
    expect(board.finals[0]?.eventId).toBe("e3");
    expect(board.others).toBe(8);
  });

  it("shows exactly five finals without a « n autres finales » row", () => {
    const board = eveningBoard(Array.from({ length: 5 }, (_, i) => final(`e${i}`, i)));
    expect(board.finals).toHaveLength(5);
    expect(board.others).toBe(0);
  });

  it("never loses a final: the rows and the others always add up to the finals", () => {
    fc.assert(
      fc.property(fc.array(fc.nat({ max: 28 }), { maxLength: 30 }), (points) => {
        const board = eveningBoard(points.map((p, i) => final(`e${i}`, p)));
        expect(board.finals.length + board.others).toBe(points.length);
        expect(board.finals.length + (board.others > 0 ? 1 : 0)).toBeLessThanOrEqual(BOARD_ROWS);
      }),
    );
  });
});

describe("eveningCardDay", () => {
  const line = (eventStartsAt: string) => ({ eventStartsAt });

  it("is the last competition day with a prediction scored, tonight or last night", () => {
    // 19:00 UTC = 20:00 in Paris, the evening of the 13th
    expect(eveningCardDay([line("2026-08-13T19:00:00.000Z")], "2026-08-13")).toBe("2026-08-13");
    expect(eveningCardDay([line("2026-08-13T19:00:00.000Z")], "2026-08-14")).toBe("2026-08-13");
  });

  it("offers nothing after an evening without any prediction", () => {
    expect(eveningCardDay([], "2026-08-14")).toBeNull();
    expect(eveningCardDay([line("")], "2026-08-14")).toBeNull();
  });

  it("offers nothing once the evening is two days old", () => {
    expect(eveningCardDay([line("2026-08-13T19:00:00.000Z")], "2026-08-15")).toBeNull();
  });
});

describe("eveningCardOf", () => {
  const base = {
    evening: "2026-08-13",
    day: "2026-08-13",
    competition: "Championnats démo",
    pseudo: "Démo Gazelle",
    bib: { number: 27, color: "blue" as const },
    place: null,
  };

  it("gives no card for an evening without a prediction", () => {
    expect(eveningCardOf({ ...base, finals: [] })).toBeNull();
  });

  it("adds up the points of the evening and keeps the best shot", () => {
    const card = eveningCardOf({
      ...base,
      finals: [final("a", 5), final("b", 12, { joker: "double", perfect: true }), final("c", 0)],
    });
    expect(card?.total).toBe(17);
    expect(card?.best?.eventId).toBe("b");
    expect(card?.board.finals[0]?.joker).toBe("double");
  });

  it("has no best shot on an evening at zero", () => {
    const card = eveningCardOf({ ...base, finals: [final("a", 0)] });
    expect(card?.total).toBe(0);
    expect(card?.best).toBeNull();
  });

  it("copies only the player's own fields", () => {
    const card = eveningCardOf({
      ...base,
      finals: [final("a", 3)],
      // anything private passed along never reaches the card
      ...({ email: "demo@example.test" } as object),
    });
    expect(Object.keys(card ?? {}).sort()).toEqual(
      ["best", "bib", "board", "competition", "day", "evening", "place", "pseudo", "total"].sort(),
    );
  });
});

describe("eveningCompetitions", () => {
  it("keeps the competitions under way today or last night only", () => {
    const c = (slug: string, startsOn: string, endsOn: string) => ({ slug, startsOn, endsOn });
    const kept = eveningCompetitions(
      [
        c("on", "2026-08-12", "2026-08-16"),
        c("ended-last-night", "2026-08-10", "2026-08-13"),
        c("ended-before", "2026-08-01", "2026-08-12"),
        c("to-come", "2026-08-15", "2026-08-16"),
      ],
      "2026-08-14",
    );
    expect(kept.map((k) => k.slug)).toEqual(["on", "ended-last-night"]);
  });
});
