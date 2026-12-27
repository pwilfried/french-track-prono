import { describe, expect, it } from "vitest";

import { SCALE_KEYS } from "@/domain/scale";
import { ANNOUNCEMENT_SUBTITLE_MAX } from "@/domain/community";

import { correctionAnnouncement, nextAnnouncement } from "./announcement";

const plain = (text: string) => text.replace(/\s/g, " ");
const changes = [
  { key: "perfect_podium", before: 3, after: 4 },
  { key: "flair_bonus", before: 2, after: 3 },
];

describe("the announcement written for the admin", () => {
  it("names the competition and the new values", () => {
    expect(plain(nextAnnouncement("Meeting de Rivemont", changes).subtitle)).toBe(
      "À partir de Meeting de Rivemont : podium parfait 4 pts, coup de flair 3 pts.",
    );
    expect(plain(correctionAnnouncement("Meeting de Rivemont", changes).subtitle)).toBe(
      "Meeting de Rivemont : podium parfait 4 pts, coup de flair 3 pts. Points recalculés.",
    );
  });

  it("counts the values that do not fit", () => {
    const all = SCALE_KEYS.map((key) => ({ key, before: 1, after: 2 }));

    const { subtitle } = nextAnnouncement("Meeting de Rivemont", all);

    expect(subtitle.length).toBeLessThanOrEqual(ANNOUNCEMENT_SUBTITLE_MAX);
    expect(plain(subtitle)).toMatch(/bonne place 2 pts.*, et \d+ autres valeurs\.$/);
  });

  it("drops a name too long to fit, not the values", () => {
    const { subtitle } = nextAnnouncement("Championnats ".repeat(12), changes);

    expect(plain(subtitle)).toBe(
      "À partir de la prochaine compétition : podium parfait 4 pts, coup de flair 3 pts.",
    );
  });
});
