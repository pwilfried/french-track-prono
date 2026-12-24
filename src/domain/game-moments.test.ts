import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  gameMoments,
  gameMomentsView,
  isRarePodium,
  type GameEvening,
  type ShownGameMoment,
  type Standing,
} from "./game-moments";

const top = (...rows: [string, number, number][]) =>
  rows.map(([id, points, rank]) => ({ id, points, rank }));

const standing = (before: Standing["before"], after: Standing["after"]): Standing => ({
  before,
  after,
});

const evening = (over: Partial<GameEvening> = {}): GameEvening => ({
  day: "2027-02-14",
  firstOfSeason: false,
  general: standing([], []),
  families: [],
  clubs: standing([], []),
  podiums: [],
  ...over,
});

const kinds = (e: GameEvening) => gameMoments(e).map((m) => m.kind);

describe("game moments: new n° 1 of the general ranking", () => {
  it("tells the player alone in 1st place at the end of the evening, with the runner-up", () => {
    const moments = gameMoments(
      evening({
        general: standing(
          top(["bison", 405, 1], ["puma", 400, 2]),
          top(["puma", 412, 1], ["bison", 405, 2]),
        ),
      }),
    );
    expect(moments).toEqual([
      {
        key: "new_leader:2027-02-14",
        kind: "new_leader",
        day: "2027-02-14",
        subjectId: "puma",
        points: 412,
        otherId: "bison",
        otherPoints: 405,
      },
    ]);
  });

  it("tells nothing when the leader of the evening before keeps the place", () => {
    const e = evening({
      general: standing(
        top(["puma", 400, 1], ["bison", 390, 2]),
        top(["puma", 420, 1], ["bison", 405, 2]),
      ),
    });
    expect(kinds(e)).toEqual([]);
  });

  it("tells nothing when two players share the 1st place", () => {
    const e = evening({
      general: standing(
        top(["bison", 405, 1], ["puma", 400, 2]),
        top(["puma", 412, 1], ["bison", 412, 1]),
      ),
    });
    expect(kinds(e)).toEqual([]);
  });

  it("tells a new n° 1 when the 1st place was shared the evening before", () => {
    const e = evening({
      general: standing(
        top(["bison", 405, 1], ["puma", 405, 1]),
        top(["puma", 412, 1], ["bison", 410, 2]),
      ),
    });
    expect(kinds(e)).toEqual(["new_leader"]);
  });

  it("tells no new n° 1 on the first evening of the season, nor for a family or a club", () => {
    const e = evening({
      firstOfSeason: true,
      general: standing([], top(["puma", 25, 1], ["bison", 10, 2])),
      families: [{ animal: "guepard", players: 8, standing: standing([], top(["puma", 25, 1])) }],
      clubs: standing([], top(["c1", 20, 1], ["c2", 10, 2])),
    });
    expect(kinds(e)).toEqual([]);
  });

  it("tells nothing for a leader without points", () => {
    const e = evening({
      general: standing(top(["bison", 5, 1], ["puma", 5, 1]), top(["puma", 0, 1])),
    });
    expect(kinds(e)).toEqual([]);
  });

  it("names the fact by the evening only: one new n° 1 per evening, whoever it is", () => {
    const a = gameMoments(
      evening({ general: standing(top(["bison", 5, 1]), top(["puma", 9, 1], ["bison", 5, 2])) }),
    );
    const b = gameMoments(
      evening({ general: standing(top(["bison", 5, 1]), top(["lynx", 12, 1], ["bison", 5, 2])) }),
    );
    expect(a[0].key).toBe(b[0].key);
  });
});

describe("game moments: families and clubs", () => {
  it("tells each family whose 1st place changed, if its ranking is shown", () => {
    const moments = gameMoments(
      evening({
        families: [
          {
            animal: "guepard",
            players: 8,
            standing: standing(top(["a", 9, 1]), top(["b", 12, 1], ["a", 9, 2])),
          },
          { animal: "ours", players: 8, standing: standing(top(["c", 9, 1]), top(["c", 12, 1])) },
          { animal: "chat", players: 2, standing: standing(top(["d", 9, 1]), top(["e", 12, 1])) },
        ],
      }),
    );
    expect(moments).toEqual([
      {
        key: "family_leader:guepard:2027-02-14",
        kind: "family_leader",
        day: "2027-02-14",
        animal: "guepard",
        subjectId: "b",
        points: 12,
        otherId: "a",
        otherPoints: 9,
      },
    ]);
  });

  it("tells a new 1st club of the club ranking", () => {
    const e = evening({
      clubs: standing(top(["c1", 20, 1], ["c2", 18, 2]), top(["c2", 22.5, 1], ["c1", 21, 2])),
    });
    expect(gameMoments(e)).toEqual([
      {
        key: "club_leader:2027-02-14",
        kind: "club_leader",
        day: "2027-02-14",
        subjectId: "c2",
        points: 22.5,
        otherId: "c1",
        otherPoints: 21,
      },
    ]);
  });
});

describe("game moments: rare perfect podium", () => {
  it("is rare under 2 % of the predictions, with at least 50 predictions and one finder", () => {
    expect(isRarePodium({ predictions: 940, finders: 12 })).toBe(true);
    expect(isRarePodium({ predictions: 100, finders: 2 })).toBe(false);
    expect(isRarePodium({ predictions: 100, finders: 1 })).toBe(true);
    expect(isRarePodium({ predictions: 49, finders: 0 })).toBe(false);
    expect(isRarePodium({ predictions: 49, finders: 1 })).toBe(false);
    expect(isRarePodium({ predictions: 500, finders: 0 })).toBe(false);
  });

  it("tells each rare perfect podium of the evening, named by its event", () => {
    const moments = gameMoments(
      evening({
        podiums: [
          { eventId: "e1", predictions: 940, finders: 12 },
          { eventId: "e2", predictions: 940, finders: 200 },
        ],
      }),
    );
    expect(moments).toEqual([
      {
        key: "rare_podium:e1",
        kind: "rare_podium",
        day: "2027-02-14",
        eventId: "e1",
        finders: 12,
        predictions: 940,
      },
    ]);
  });
});

describe("game moments: published once per fact", () => {
  const anEvening = fc.record({
    before: fc.array(fc.tuple(fc.constantFrom("a", "b", "c"), fc.nat(50)), { maxLength: 2 }),
    after: fc.array(fc.tuple(fc.constantFrom("a", "b", "c"), fc.nat(50)), { maxLength: 2 }),
    predictions: fc.nat(2000),
    finders: fc.nat(60),
  });
  const ranked = (rows: [string, number][]) =>
    [...new Map(rows).entries()]
      .sort((x, y) => y[1] - x[1])
      .map(([id, points], i, all) => ({
        id,
        points,
        rank: all.findIndex((r) => r[1] === points) + 1 || i + 1,
      }));

  it("gives each fact one key, the same each time it is computed", () => {
    fc.assert(
      fc.property(anEvening, (x) => {
        const e = evening({
          general: standing(ranked(x.before), ranked(x.after)),
          clubs: standing(ranked(x.before), ranked(x.after)),
          podiums: [{ eventId: "e1", predictions: x.predictions, finders: x.finders }],
        });
        const keys = gameMoments(e).map((m) => m.key);
        expect(new Set(keys).size).toBe(keys.length);
        expect(gameMoments(e)).toEqual(gameMoments(e));
      }),
    );
  });
});

const shown = (
  over: Partial<ShownGameMoment> & Pick<ShownGameMoment, "key" | "kind">,
): ShownGameMoment => ({
  day: "2027-02-14",
  competitionName: "Meeting de Liévin",
  competitionSlug: "lievin",
  isMe: false,
  ...over,
});

describe("game moments: what the community shows", () => {
  it("shows nothing without any moment", () => {
    expect(gameMomentsView([])).toBeNull();
  });

  it("puts the biggest moment of the last evening on the screen: n° 1, rare podium, club, family", () => {
    const view = gameMomentsView([
      shown({ key: "family_leader:ours:2027-02-14", kind: "family_leader", animal: "ours" }),
      shown({ key: "club_leader:2027-02-14", kind: "club_leader" }),
      shown({ key: "rare_podium:e1", kind: "rare_podium" }),
      shown({ key: "new_leader:2027-02-14", kind: "new_leader" }),
      shown({ key: "new_leader:2027-02-10", kind: "new_leader", day: "2027-02-10" }),
    ]);
    expect(view?.day).toBe("2027-02-14");
    expect(view?.competitionName).toBe("Meeting de Liévin");
    expect(view?.hero.key).toBe("new_leader:2027-02-14");
    expect(view?.rows.map((r) => r.key)).toEqual([
      "rare_podium:e1",
      "club_leader:2027-02-14",
      "families:2027-02-14",
      "new_leader:2027-02-10",
    ]);
  });

  it("gathers the families of one evening in one line, with their animals", () => {
    const view = gameMomentsView([
      shown({ key: "rare_podium:e1", kind: "rare_podium" }),
      shown({ key: "family_leader:ours:2027-02-14", kind: "family_leader", animal: "ours" }),
      shown({ key: "family_leader:chat:2027-02-14", kind: "family_leader", animal: "chat" }),
      shown({
        key: "family_leader:chat:2027-02-10",
        kind: "family_leader",
        animal: "chat",
        day: "2027-02-10",
      }),
    ]);
    expect(view?.rows).toHaveLength(2);
    const [today, before] = view!.rows;
    expect(today.kind).toBe("families");
    expect(today.kind === "families" && today.families.map((f) => f.animal)).toEqual([
      "chat",
      "ours",
    ]);
    expect(before.kind === "families" && before.families).toHaveLength(1);
  });

  it("keeps the last moments when the last evening had none: the latest evening leads", () => {
    const view = gameMomentsView([
      shown({ key: "club_leader:2027-02-10", kind: "club_leader", day: "2027-02-10" }),
    ]);
    expect(view?.day).toBe("2027-02-10");
    expect(view?.hero.kind).toBe("club_leader");
    expect(view?.rows).toEqual([]);
  });
});
