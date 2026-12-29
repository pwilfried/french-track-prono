import { describe, expect, it } from "vitest";

import { DEFAULT_OUTFIT } from "@/domain/outfit";
import type { EveningCard, EveningFinal } from "@/domain/evening-card";

import { eveningCardImage } from "./evening-card-image";

const final = (eventId: string, discipline: string, points: number): EveningFinal => ({
  eventId,
  discipline,
  gender: "F",
  points,
  joker: null,
  perfect: false,
});

const card: EveningCard = {
  evening: "2026-08-13",
  day: "2026-08-13",
  competition: "Championnats démo",
  pseudo: "Démo Gazelle",
  bib: { number: 27, color: "blue" },
  total: 23,
  place: { league: "Ligue démo", rank: 3, rankBefore: 5, ahead: null },
  board: {
    finals: [
      { ...final("a", "100 m", 12), joker: "double", perfect: true },
      final("b", "400 m haies", 5),
      final("c", "Poids", 4),
      final("d", "1500 m", 2),
      final("e", "Longueur", 0),
    ],
    others: 0,
  },
  best: { ...final("a", "100 m", 12), joker: "double", perfect: true },
};

/** Width and height read from the PNG header. */
async function sizeOf(response: Response) {
  const png = Buffer.from(await response.arrayBuffer());
  expect(png.subarray(1, 4).toString()).toBe("PNG");
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

describe("eveningCardImage", () => {
  it("draws a 1080 × 1920 PNG, private to the player", async () => {
    const response = await eveningCardImage(card, DEFAULT_OUTFIT, "example.test");
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await sizeOf(response)).toEqual({ width: 1080, height: 1920 });
  });

  it("draws a long pseudo, a long league, a four-digit bib and « n autres finales »", async () => {
    const response = await eveningCardImage(
      {
        ...card,
        pseudo: "Wwwwwwwwwwwwwwwwwwwwwwww",
        bib: { number: 999, color: "red" },
        total: 2,
        place: {
          league: "Les Pointes du Mardi soir à Charléty démo",
          rank: 11,
          rankBefore: 10,
          ahead: null,
        },
        board: {
          finals: [
            final("a", "400 m haies", 2),
            final("b", "Relais 4x400 m", 0),
            final("c", "3000 m steeple", 0),
            final("d", "Poids", 0),
          ],
          others: 8,
        },
        best: null,
      },
      { ...DEFAULT_OUTFIT, animal: "ours", color: "night", accessory: "laurel", number: 999 },
      "example.test",
    );
    expect(await sizeOf(response)).toEqual({ width: 1080, height: 1920 });
  });
});
