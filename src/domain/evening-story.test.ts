import { describe, expect, it } from "vitest";

import {
  eveningStory,
  nothingLocked,
  storyTiles,
  type StoryCounts,
  type StoryFinalCounts,
  type StoryGap,
  STORY_MIN_PREDICTIONS,
} from "./evening-story";

/** Places given by the players to an athlete, then its official rank. */
const athlete = (
  id: string,
  [first, second, third]: [number, number, number],
  rank: 1 | 2 | 3 | null = null,
  withoutOdds = false,
) => ({
  athleteId: id,
  name: `Inventée ${id}`,
  countryCode: "FRA",
  first,
  second,
  third,
  rank,
  withoutOdds,
});

const counts = (over: Partial<StoryCounts> = {}): StoryCounts => ({
  predictions: 40,
  exactPlaces: 60,
  perfect: 10,
  athletes: [
    athlete("a", [20, 10, 4], 1),
    athlete("b", [10, 20, 0], 2),
    athlete("c", [10, 10, 16], 3),
    athlete("d", [0, 0, 20]),
  ],
  others: { first: 0, second: 0, third: 0 },
  challenge: null,
  ...over,
});

const final = (id: string, over: Partial<StoryFinalCounts> = {}): StoryFinalCounts => ({
  eventId: id,
  slug: id,
  discipline: "100 m",
  gender: "F",
  family: "sprint",
  startsAt: `2031-01-08T18:0${id.length}:00Z`,
  lockAt: "2031-01-08T18:00:00Z",
  locked: true,
  cancelled: false,
  finished: true,
  counts: counts(),
  ...over,
});

const evening = (...finals: StoryFinalCounts[]) =>
  eveningStory({ competitionName: "Meeting inventé", players: 50, finals });
const only = (over: Partial<StoryFinalCounts>) => evening(final("e", over)).finals[0]!;
const waits = (gap: StoryGap) => ({ ready: false, gap });

describe("the players' podium of a final", () => {
  it("gives the share of players who put each athlete on their podium, most chosen first", () => {
    const { playersPodium } = only({ finished: false });

    expect(playersPodium).toMatchObject({ ready: true, predictions: 40 });
    if (!playersPodium.ready) return;
    expect(playersPodium.athletes.map((a) => [a.athleteId, a.percent])).toEqual([
      ["c", 90],
      ["a", 85],
      ["b", 75],
      ["d", 50],
    ]);
    expect(playersPodium.athletes[1]!.places).toEqual({ first: 50, second: 25, third: 10 });
  });

  it("orders two athletes equally chosen by their first places", () => {
    const { playersPodium } = only({
      counts: counts({ athletes: [athlete("a", [0, 0, 20]), athlete("z", [20, 0, 0])] }),
    });

    expect(playersPodium.ready && playersPodium.athletes.map((a) => a.athleteId)).toEqual([
      "z",
      "a",
    ]);
  });

  it("gives a reason and no percentage under the minimum of predictions", () => {
    const few = only({ counts: counts({ predictions: STORY_MIN_PREDICTIONS - 1 }) });

    const gap = waits({
      reason: "TOO_FEW_PREDICTIONS",
      predictions: STORY_MIN_PREDICTIONS - 1,
    });
    expect(few.playersPodium).toEqual(gap);
    expect(few.officialPodium).toEqual(gap);
    expect(
      only({ counts: counts({ predictions: STORY_MIN_PREDICTIONS }) }).playersPodium.ready,
    ).toBe(true);
  });

  it("waits for the lock", () => {
    const open = only({ locked: false, finished: false, counts: null });

    expect(open.playersPodium).toEqual(waits({ reason: "NOT_LOCKED" }));
    expect(open.officialPodium).toEqual(waits({ reason: "NOT_LOCKED" }));
    expect(open.challenge).toEqual(waits({ reason: "NOT_LOCKED" }));
  });

  it("says when the event is cancelled", () => {
    const off = only({ cancelled: true, finished: false, counts: null });

    expect(off.playersPodium).toEqual(waits({ reason: "CANCELLED" }));
    expect(off.officialPodium).toEqual(waits({ reason: "CANCELLED" }));
    expect(off.challenge).toEqual(waits({ reason: "CANCELLED" }));
  });
});

describe("the official podium of a final", () => {
  it("gives the share of players who had each athlete at this exact place", () => {
    const { officialPodium } = only({});

    expect(officialPodium).toMatchObject({ ready: true, perfectPercent: 25, surprise: false });
    expect(
      officialPodium.ready && officialPodium.steps.map((s) => [s.rank, s.athleteId, s.percent]),
    ).toEqual([
      [1, "a", 50],
      [2, "b", 50],
      [3, "c", 40],
    ]);
  });

  it("keeps tied athletes at the rank they share", () => {
    const { officialPodium } = only({
      counts: counts({
        athletes: [
          athlete("a", [4, 0, 0], 1),
          athlete("b", [8, 0, 0], 1),
          athlete("c", [0, 0, 20], 3),
        ],
      }),
    });

    expect(
      officialPodium.ready && officialPodium.steps.map((s) => [s.rank, s.athleteId, s.percent]),
    ).toEqual([
      [1, "a", 10],
      [1, "b", 20],
      [3, "c", 50],
    ]);
  });

  it("is a surprise when less than 15 % of the players had a winner first", () => {
    const won = (first: number) =>
      only({
        counts: counts({
          predictions: 100,
          athletes: [
            athlete("a", [first, 0, 0], 1),
            athlete("b", [0, 0, 0], 2),
            athlete("c", [0, 0, 0], 3),
          ],
        }),
      }).officialPodium;

    expect(won(14)).toMatchObject({ surprise: true });
    expect(won(15)).toMatchObject({ surprise: false });
  });

  describe("with « autre athlète » picks", () => {
    /** 100 players, `first` of them with « autre athlète » first; b has odds. */
    const won = (first: number, athletes = [athlete("a", [0, 0, 0], 1, true)]) =>
      counts({
        predictions: 100,
        others: { first, second: 5, third: 8 },
        athletes: [...athletes, athlete("b", [20, 30, 0], 2), athlete("c", [0, 0, 0], 3, true)],
      });
    const podium = (counted: StoryCounts) => only({ counts: counted }).officialPodium;
    const percents = (counted: StoryCounts) => {
      const figure = podium(counted);
      return figure.ready && figure.steps.map((s) => [s.athleteId, s.percent]);
    };

    it("gives an athlete without odds the players who had « autre athlète » at its place", () => {
      expect(percents(won(70))).toEqual([
        ["a", 70],
        ["b", 30],
        ["c", 8],
      ]);
      expect(podium(won(70))).toMatchObject({ surprise: false });
    });

    it("is a surprise when few players had « autre athlète » first", () => {
      expect(podium(won(14))).toMatchObject({ surprise: true });
      expect(podium(won(15))).toMatchObject({ surprise: false });
    });

    it("leaves them out when the winner has odds", () => {
      const withOdds = won(70, [athlete("a", [10, 0, 0], 1)]);

      expect(percents(withOdds)).toContainEqual(["a", 10]);
      expect(podium(withOdds)).toMatchObject({ surprise: true });
    });

    it("counts them once when two athletes without odds share the win", () => {
      const tied = won(10, [athlete("a", [0, 0, 0], 1, true), athlete("z", [0, 0, 0], 1, true)]);

      expect(percents(tied)).toEqual(
        expect.arrayContaining([
          ["a", 10],
          ["z", 10],
        ]),
      );
      expect(podium(tied)).toMatchObject({ surprise: true });
    });

    it("adds them to the winner with odds who shares the win with one without (#2906)", () => {
      const tied = won(20, [athlete("a", [10, 0, 0], 1), athlete("z", [0, 0, 0], 1, true)]);

      expect(percents(tied)).toEqual(
        expect.arrayContaining([
          ["a", 10],
          ["z", 20],
        ]),
      );
      expect(podium(tied)).toMatchObject({ surprise: false });
    });

    it("gives everyone their own picks on a final without any odds (#2906)", () => {
      const plain = counts({
        predictions: 100,
        athletes: [
          athlete("a", [60, 0, 0], 1, true),
          athlete("b", [0, 50, 0], 2, true),
          athlete("c", [0, 0, 40], 3, true),
        ],
      });

      expect(percents(plain)).toEqual([
        ["a", 60],
        ["b", 50],
        ["c", 40],
      ]);
    });

    it("does not propose the final before one whose winner was chosen less", () => {
      const story = evening(
        final("e", { counts: won(70) }),
        final("ee", { counts: won(0, [athlete("a", [30, 0, 0], 1)]) }),
      );

      expect(story.proposed.officialPodium).toBe("ee");
    });
  });

  it("waits for the result, then says when fewer than three athletes are ranked", () => {
    expect(only({ finished: false }).officialPodium).toEqual(waits({ reason: "NO_RESULT" }));
    expect(
      only({
        counts: counts({ athletes: [athlete("a", [9, 0, 0], 1), athlete("b", [0, 9, 0], 2)] }),
      }).officialPodium,
    ).toEqual(waits({ reason: "PODIUM_INCOMPLETE" }));
  });
});

describe("the FrenchTrack challenge of a final", () => {
  const challenge = { podium: ["b", "a", "c"], points: 14, players: 40, beatenBy: 15 };

  it("gives its podium, its points and the share of players who beat it", () => {
    const figure = only({ counts: counts({ challenge }) }).challenge;

    expect(figure).toMatchObject({ ready: true, points: 14, beatenPercent: 38 });
    expect(figure.ready && figure.podium.map((a) => a.name)).toEqual([
      "Inventée b",
      "Inventée a",
      "Inventée c",
    ]);
  });

  it("says why it is not ready", () => {
    const of = (over: object, finished = true) =>
      only({ finished, counts: counts({ challenge: { ...challenge, ...over } }) }).challenge;

    expect(only({}).challenge).toEqual(waits({ reason: "NO_CHALLENGE" }));
    expect(of({ points: null }, false)).toEqual(waits({ reason: "NO_RESULT" }));
    expect(of({ points: null })).toEqual(waits({ reason: "NOT_SCORED" }));
    expect(of({ players: 12 })).toEqual(waits({ reason: "TOO_FEW_PREDICTIONS", predictions: 12 }));
  });

  it("says there are too few predictions before the result, as nothing can add any", () => {
    const few = only({ finished: false, counts: counts({ predictions: 5, challenge }) });

    expect(few.challenge).toEqual(waits({ reason: "TOO_FEW_PREDICTIONS", predictions: 5 }));
  });
});

describe("the proposed finals", () => {
  const winner = (first: number) =>
    counts({
      athletes: [
        athlete("a", [first, 0, 0], 1),
        athlete("b", [0, 5, 0], 2),
        athlete("c", [0, 0, 5], 3),
      ],
    });

  it("proposes the most predicted final, and the one whose winner was the least chosen", () => {
    const story = evening(
      final("e", { counts: winner(9) }),
      final("ee", { counts: { ...winner(20), predictions: 60 } }),
      final("eee", { counts: winner(2) }),
    );

    expect(story.proposed.playersPodium).toBe("ee");
    expect(story.proposed.officialPodium).toBe("eee");
  });

  it("proposes the most predicted challenge", () => {
    const challenge = { podium: ["a", "b", "c"], points: 3, players: 35, beatenBy: 1 };
    const story = evening(
      final("e", { counts: counts({ predictions: 90 }) }),
      final("ee", { counts: counts({ predictions: 50, challenge }) }),
      final("eee", { counts: counts({ predictions: 60, challenge }) }),
    );

    expect(story.proposed.challenge).toBe("eee");
  });

  it("proposes the first final of the evening on a tie, and only a ready one", () => {
    const few = final("e", { counts: counts({ predictions: 12 }) });

    expect(evening(few, final("ee"), final("eee")).proposed).toEqual({
      playersPodium: "ee",
      officialPodium: "ee",
      challenge: null,
    });
    expect(evening(few).proposed.playersPodium).toBeNull();
  });
});

describe("the evening in figures", () => {
  it("adds up the finals run, a cancelled one left out", () => {
    const { recap } = evening(
      final("e", { family: "throws", counts: counts({ exactPlaces: 30 }) }),
      final("ee", { counts: counts({ predictions: 12, exactPlaces: 36, perfect: 2 }) }),
      final("eee", { family: "sprint", counts: counts({ exactPlaces: 60 }) }),
      final("eeee", { family: "hurdles", cancelled: true, finished: false, counts: null }),
    );

    // The best guessed final has at least the minimum of predictions: 12 players all right do not make it.
    expect(recap).toEqual({
      ready: true,
      players: 50,
      predictions: 92,
      finals: 3,
      perfectPodiums: 22,
      bestGuessed: "eee",
      families: ["sprint", "throws"],
    });
  });

  it("waits under the minimum of predictions on the evening, and says how many it has", () => {
    const of = (...predictions: number[]) =>
      evening(
        ...predictions.map((n, i) =>
          final("e".repeat(i + 1), { counts: counts({ predictions: n }) }),
        ),
      );

    const few = of(STORY_MIN_PREDICTIONS - 1);
    const gap = { reason: "TOO_FEW_PREDICTIONS", predictions: STORY_MIN_PREDICTIONS - 1 } as const;
    expect(few.recap).toEqual(waits(gap));
    expect(storyTiles(few).find((t) => t.visual === "bilan")).toMatchObject({ ready: false, gap });
    expect(of(STORY_MIN_PREDICTIONS).recap.ready).toBe(true);
    // Finals add up: none of these two has enough on its own.
    expect(of(15, 15).recap).toMatchObject({ ready: true, predictions: 30, bestGuessed: null });
  });

  it.each([
    [[0], 0],
    [[1], 1],
    [[10, 10, 9], 29],
    // The predictions of a cancelled final do not help the evening over the minimum.
    [[29, "cancelled"], 29],
  ] as const)("gives no count at all for an evening of %j predictions (#2906)", (sizes, total) => {
    const { recap } = evening(
      ...sizes.map((size, i) =>
        size === "cancelled"
          ? final("e".repeat(i + 1), { cancelled: true, counts: counts({ predictions: 40 }) })
          : final("e".repeat(i + 1), { counts: counts({ predictions: size }) }),
      ),
    );

    expect(recap).toEqual(waits({ reason: "TOO_FEW_PREDICTIONS", predictions: total }));
  });

  it("says there are too few predictions before the results, as nothing can add any", () => {
    const story = evening(final("e", { finished: false, counts: counts({ predictions: 5 }) }));

    expect(story.recap).toEqual(waits({ reason: "TOO_FEW_PREDICTIONS", predictions: 5 }));
  });

  it("names no best guessed final when nobody found a place", () => {
    const { recap } = evening(final("e", { counts: counts({ exactPlaces: 0, perfect: 0 }) }));

    expect(recap).toMatchObject({ ready: true, bestGuessed: null });
  });

  it("waits until every final is run", () => {
    const story = evening(
      final("e"),
      final("ee", { finished: false }),
      final("eee", { locked: false, finished: false, counts: null }),
    );

    expect(story.recap).toEqual(waits({ reason: "FINALS_LEFT", left: 2 }));
  });

  it("waits for a final whose result came before its lock", () => {
    const story = evening(final("e", { locked: false, counts: null }));

    expect(story.recap).toEqual(waits({ reason: "FINALS_LEFT", left: 1 }));
  });

  it("says when every final is cancelled", () => {
    const story = evening(final("e", { cancelled: true, finished: false, counts: null }));

    expect(story.recap).toEqual(waits({ reason: "CANCELLED" }));
  });
});

describe("the four images on the page", () => {
  const open = (id: string, lockAt: string) =>
    final(id, { locked: false, finished: false, counts: null, lockAt });
  const tileOf = (story: ReturnType<typeof evening>, visual: string) =>
    storyTiles(story).find((t) => t.visual === visual)!;

  it("waits for the first lock on every image while the predictions are open", () => {
    const story = evening(
      open("late", "2031-01-08T20:00:00Z"),
      open("soon", "2031-01-08T19:00:00Z"),
    );

    expect(nothingLocked(story)).toBe(true);
    expect(storyTiles(story).map((t) => [t.visual, t.ready ? null : t.gap.reason])).toEqual([
      ["pronos", "NOT_LOCKED"],
      ["podium", "NOT_LOCKED"],
      ["defi", "NOT_LOCKED"],
      ["bilan", "NOT_LOCKED"],
    ]);
    expect(tileOf(story, "bilan")).toMatchObject({ final: { lockAt: "2031-01-08T19:00:00Z" } });
  });

  it("opens a ready image on the proposed final and offers the other ready ones", () => {
    const story = evening(
      final("few", { counts: counts({ predictions: 35 }) }),
      final("many", { counts: counts({ predictions: 45 }) }),
    );

    expect(nothingLocked(story)).toBe(false);
    expect(tileOf(story, "pronos")).toMatchObject({
      ready: true,
      final: { eventId: "many" },
      choices: [{ eventId: "few" }, { eventId: "many" }],
    });
    expect(tileOf(story, "bilan")).toMatchObject({ ready: true, final: null, choices: [] });
  });

  it("tells why an image waits from the final closest to being ready", () => {
    const story = evening(
      open("open", "2031-01-08T20:00:00Z"),
      final("few", { counts: counts({ predictions: 3 }) }),
      final("more", { counts: counts({ predictions: 12 }) }),
      final("running", { finished: false }),
    );

    expect(tileOf(story, "podium")).toMatchObject({
      gap: { reason: "NO_RESULT" },
      final: { eventId: "running" },
    });
    expect(tileOf(story, "bilan")).toMatchObject({ gap: { reason: "FINALS_LEFT", left: 2 } });
    const locked = evening(
      final("few", { counts: counts({ predictions: 3 }) }),
      final("more", { counts: counts({ predictions: 12 }) }),
    );
    expect(tileOf(locked, "pronos")).toMatchObject({
      gap: { reason: "TOO_FEW_PREDICTIONS", predictions: 12 },
      final: { eventId: "more" },
    });
  });
});
