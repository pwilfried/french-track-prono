import { Children, isValidElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import {
  eveningStory,
  STORY_MIN_PREDICTIONS,
  STORY_VISUALS,
  type EveningCounts,
  type StoryCounts,
  type StoryVisual,
} from "@/domain/evening-story";

import { messages } from "../../messages.fr";
import { storyDrawing, storyImage } from "./story-images";

const athlete = (
  id: string,
  name: string,
  countryCode: string,
  [first, second, third]: [number, number, number],
  rank: 1 | 2 | 3 | null = null,
) => ({ athleteId: id, name, countryCode, first, second, third, rank, withoutOdds: false });

/** The extreme cases of the `*Long` mock-ups: 100 %, 1 %, 0 %, long names, big numbers. */
const counts: StoryCounts = {
  predictions: 100,
  exactPlaces: 120,
  perfect: 1,
  athletes: [
    athlete("a", "Maximilien Castagné-Ollivier de Montclair", "FRA", [100, 0, 0], 1),
    athlete("b", "Maëlle Vandenbergh", "NED", [0, 97, 0], 2),
    athlete("c", "Romane Bellanger-Rivière", "GBR", [0, 0, 62], 3),
    athlete("d", "Sacha Fourcade", "ESP", [0, 1, 0]),
    athlete("e", "Malo Le Goff", "XXX", [0, 0, 0]),
  ],
  others: { first: 0, second: 0, third: 0 },
  challenge: { podium: ["a", "b", "c"], points: 1, players: 100, beatenBy: 1 },
};

const evening = (over: Partial<EveningCounts["finals"][number]> = {}): EveningCounts => ({
  competitionName: "Championnats du monde en salle de Valcourt",
  players: 12480,
  finals: [
    {
      eventId: "1",
      slug: "relais",
      discipline: "Relais mixte 4x400 m",
      gender: "X",
      family: "relay",
      startsAt: "2027-03-20T19:00:00Z",
      lockAt: "2027-03-20T18:55:00Z",
      locked: true,
      cancelled: false,
      finished: true,
      counts,
      ...over,
    },
  ],
});

const input = (counted = evening()) => ({
  story: eveningStory(counted),
  day: "2027-03-20",
  site: "example.test",
});

/** Every text of a drawing, the small components called. */
function textsOf(node: ReactNode): string[] {
  return (Children.toArray(node) as ReactNode[]).flatMap((child) => {
    if (typeof child === "string" || typeof child === "number") return [String(child)];
    if (!isValidElement<{ children?: ReactNode }>(child)) return [];
    if (typeof child.type === "function") {
      return textsOf((child.type as (props: object) => ReactNode)(child.props));
    }
    return textsOf(child.props.children);
  });
}
const words = (visual: StoryVisual, counted?: EveningCounts) =>
  textsOf(storyDrawing(visual, input(counted))).join(" | ");

describe("storyImage", () => {
  it.each(STORY_VISUALS)(
    "draws « %s » as a 1080 × 1920 PNG no one may keep",
    async (visual) => {
      const response = await storyImage(visual, input());
      expect(response?.headers.get("content-type")).toBe("image/png");
      expect(response?.headers.get("cache-control")).toBe("private, no-store");
      const png = Buffer.from(await response!.arrayBuffer());
      expect(png.subarray(1, 4).toString()).toBe("PNG");
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1920]);
    },
    30_000,
  );

  it.each(STORY_VISUALS)("draws nothing for « %s » before the lock", (visual) => {
    const open = evening({ locked: false, finished: false, counts: null });
    expect(storyDrawing(visual, input(open))).toBeNull();
  });

  it.each(STORY_VISUALS)("draws nothing for « %s » without the result it needs", (visual) => {
    const running = evening({ finished: false });
    // The players' podium is the only one that does not wait for the result.
    expect(storyDrawing(visual, input(running)) === null).toBe(visual !== "pronos");
  });

  it.each(["pronos", "podium", "defi"] as const)(
    "draws nothing for « %s » under the minimum of predictions",
    (visual) => {
      const few = evening({ counts: { ...counts, predictions: STORY_MIN_PREDICTIONS - 1 } });
      expect(storyDrawing(visual, input(few))).toBeNull();
    },
  );

  it("draws nothing for a final that is not of the evening", () => {
    expect(storyDrawing("pronos", { ...input(), eventId: "unknown" })).toBeNull();
  });

  it("writes 100 %, 1 % and 0 % on the lanes", () => {
    const text = words("pronos");
    expect(text).toContain("100 %");
    expect(text).toContain("1 %");
    expect(text).toContain("0 %");
    expect(text).toContain("qui les mettent sur leur podium");
  });

  it("agrees with 1 %", () => {
    expect(words("podium")).toContain("1 % a trouvé le podium parfait");
    expect(words("defi")).toContain("DES JOUEURS A BATTU FRENCHTRACK");
    expect(words("defi")).toContain("pt");
  });

  it("agrees with 100 %", () => {
    const all = evening({
      counts: {
        ...counts,
        perfect: 100,
        challenge: { podium: ["a", "b", "c"], points: 28, players: 100, beatenBy: 100 },
      },
    });
    expect(words("podium", all)).toContain("100 % ont trouvé le podium parfait");
    expect(words("defi", all)).toContain("DES JOUEURS ONT BATTU FRENCHTRACK");
  });

  it("counts the evening, with « 0 podium parfait » in the singular", () => {
    const text = words("bilan", evening({ counts: { ...counts, perfect: 0 } }));
    expect(text).toMatch(/joueurs \| 12\s480/);
    expect(text).toContain("finale | 1");
    expect(text).toContain("podium parfait | 0");
    const { storyImages, events } = messages;
    expect(text).toContain(storyImages.bestGuessed(events.name("Relais mixte 4x400 m", "X")));
  });

  // The drawn font has no narrow no-break space (U+202F), which French puts in big numbers: « 12?480 ».
  it("writes big numbers with a space the font can draw", () => {
    expect(words("bilan")).toContain("12\u00a0480");
  });

  it("names the surprise when few players had the winner first", () => {
    const surprise = evening({
      discipline: "Heptathlon",
      gender: "F",
      counts: {
        ...counts,
        athletes: counts.athletes.map((a) => (a.athleteId === "a" ? { ...a, first: 2 } : a)),
      },
    });
    expect(words("podium", surprise)).toContain("SURPRISE | À L'HEPTATHLON");
    expect(words("podium", surprise)).toContain("l'avaient 1re");
    expect(words("podium")).toContain("LE PODIUM | DU RELAIS MIXTE 4X400 M");
  });

  it.each([
    ["Heptathlon", "à l'heptathlon", "de l'heptathlon"],
    ["100 m", "au 100 m", "du 100 m"],
    ["Perche", "à la perche", "de la perche"],
    ["Hauteur", "à la hauteur", "de la hauteur"],
    ["Saut à la perche", "au saut à la perche", "du saut à la perche"],
  ])("agrees both titles with « %s »", (discipline, at, of) => {
    const { officialTitle, theirPodium } = messages.storyImages;
    expect(theirPodium(discipline)).toBe(`Son podium ${at}`);
    expect(officialTitle(discipline, true)).toEqual(["Surprise", at]);
    expect(officialTitle(discipline, false)).toEqual(["Le podium", of]);
  });

  it("writes « à l'heptathlon » on the challenge image", () => {
    const heptathlon = evening({ discipline: "Heptathlon", gender: "F" });
    expect(words("defi", heptathlon)).toContain("Son podium à l'heptathlon femmes");
  });
});
