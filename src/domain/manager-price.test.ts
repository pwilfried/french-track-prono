import fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { Discipline } from "./discipline";
import {
  isValidManagerPricing,
  suggestManagerPrice,
  curvePrice,
  participationFactor,
  type ManagerPricing,
  type Participation,
  type PriceInput,
} from "./manager-price";

const pricing: ManagerPricing = {
  curve: { a: 2, b: 111.6, cap: 45 },
  participation: {
    minFactor: 0.4,
    maxFactor: 1.2,
    fullRate: 0.5,
    unknownFactor: 0.8,
  },
  oldMarkPenalty: 0.05,
  unfitFactor: 0.5,
};

/** `races` of 16 classed competitions in the last season, before the current season counts. */
const ran = (races: number): Participation => ({
  seasons: [{ season: 2025, races, scheduled: 16 }],
  currentSeason: 2026,
  gamesPlayed: 0,
});

const sprint: Discipline = {
  name: "100 m",
  family: "sprint",
  unit: "time",
  lowerIsBetter: true,
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};
const longJump: Discipline = {
  name: "Saut en longueur",
  family: "horizontal_jumps",
  unit: "distance",
  lowerIsBetter: false,
  tolerance: 0.1,
  chronoMargin: 0.1,
  markRange: { min: 9, max: 14 },
};

const athlete = (input: Partial<PriceInput>): PriceInput => ({
  sex: "M",
  discipline: sprint,
  records: [],
  condition: "fit",
  // 6 of 16 (37.5 %): a factor of exactly 1, the price is the curve's.
  participation: ran(6),
  today: "2026-11-16",
  ...input,
});

describe("suggestManagerPrice", () => {
  it("prices a recent season best over an old personal best", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        records: [
          { kind: "pr", mark: "9.90", date: "2019-07-01" },
          { kind: "sb", mark: "10.10", date: "2026-06-01" },
        ],
      }),
      pricing,
    );
    expect(suggestion).toMatchObject({ price: 9, mark: "10.10", points: 1172, basis: "recent" });
  });

  it("keeps the best of the marks of the last 12 months", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        records: [
          { kind: "pr", mark: "9.90", date: "2026-07-01" },
          { kind: "sb", mark: "10.10", date: "2026-06-01" },
        ],
      }),
      pricing,
    );
    expect(suggestion).toMatchObject({ price: 17, mark: "9.90", basis: "recent" });
  });

  it("counts a mark dated less than 12 months ago as recent", () => {
    const suggestion = suggestManagerPrice(
      athlete({ records: [{ kind: "sb", mark: "9.90", date: "2025-11-17" }] }),
      pricing,
    );
    expect(suggestion?.basis).toBe("recent");
  });

  it("degrades an old personal best by 5 % when no mark is recent (a slower time)", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        records: [
          { kind: "pr", mark: "9.80", date: "2020-08-01" },
          { kind: "sb", mark: "10.40", date: "2024-06-01" },
        ],
      }),
      pricing,
    );
    expect(suggestion).toMatchObject({ price: 5, mark: "9.80", basis: "old_pb" });
  });

  it("degrades an old personal best by 5 % when no mark is recent (a shorter jump)", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        discipline: longJump,
        records: [{ kind: "pr", mark: "8.40", date: null }],
      }),
      pricing,
    );
    expect(suggestion).toMatchObject({ price: 7, points: 1133, basis: "old_pb" });
  });

  it.each([["doubtful"], ["out"]] as const)("halves the price of a %s athlete", (condition) => {
    const suggestion = suggestManagerPrice(
      athlete({ condition, records: [{ kind: "pr", mark: "9.90", date: "2026-07-01" }] }),
      pricing,
    );
    expect(suggestion?.price).toBe(9);
  });

  it("rounds to the nearest whole credit", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        condition: "doubtful",
        records: [{ kind: "pr", mark: "10.20", date: "2026-07-01" }],
      }),
      pricing,
    );
    expect(suggestion?.price).toBe(3);
  });

  it("never suggests a price under 1", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        condition: "out",
        records: [{ kind: "pr", mark: "11.50", date: "2026-07-01" }],
      }),
      pricing,
    );
    expect(suggestion?.price).toBe(1);
  });

  it("suggests nothing for a discipline without a scoring table", () => {
    const suggestion = suggestManagerPrice(
      athlete({
        discipline: { ...sprint, name: "Course en sac" },
        records: [{ kind: "pr", mark: "6.50", date: "2026-02-01" }],
      }),
      pricing,
    );
    expect(suggestion).toBeNull();
  });

  it("suggests nothing without a recent mark or a personal best", () => {
    const suggestion = suggestManagerPrice(
      athlete({ records: [{ kind: "sb", mark: "10.00", date: "2023-06-01" }] }),
      pricing,
    );
    expect(suggestion).toBeNull();
  });

  it("suggests nothing without a main discipline or for a mixed team", () => {
    const records = [{ kind: "pr" as const, mark: "9.90", date: "2026-07-01" }];
    expect(suggestManagerPrice(athlete({ discipline: null, records }), pricing)).toBeNull();
    expect(suggestManagerPrice(athlete({ sex: "X", records }), pricing)).toBeNull();
  });
});

describe("curvePrice", () => {
  it.each([
    [1000, 2],
    [1100, 5],
    [1200, 12],
    [1285, 26],
    [1322, 36],
  ])("prices %i points about %i credits with the starting curve", (points, price) => {
    expect(Math.round(curvePrice(points, pricing.curve))).toBe(price);
  });

  it("never goes above the cap", () => {
    expect(curvePrice(1500, pricing.curve)).toBe(45);
  });

  it("never lowers the price when the points go up", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1500 }),
        fc.integer({ min: 0, max: 400 }),
        (p, more) => {
          expect(curvePrice(p + more, pricing.curve)).toBeGreaterThanOrEqual(
            curvePrice(p, pricing.curve),
          );
        },
      ),
    );
  });
});

describe("participationFactor", () => {
  const settings = pricing.participation;

  it("gives a new athlete, without any race known, the factor 0.8", () => {
    const detail = participationFactor(
      { seasons: [], currentSeason: 2026, gamesPlayed: 0 },
      settings,
    );
    expect(detail).toEqual({ rate: null, factor: 0.8, seasons: [] });
  });

  it("goes from 0.4 near 0 % up to 1.2 at 50 % and above", () => {
    expect(participationFactor(ran(1), settings).factor).toBeCloseTo(0.5);
    expect(participationFactor(ran(8), settings).factor).toBeCloseTo(1.2);
    expect(participationFactor(ran(16), settings).factor).toBeCloseTo(1.2);
  });

  it("weighs the three past seasons 3, 2 and 1, the latest the most", () => {
    const detail = participationFactor(
      {
        seasons: [
          { season: 2025, races: 6, scheduled: 10 },
          { season: 2024, races: 3, scheduled: 10 },
          { season: 2023, races: 0, scheduled: 10 },
        ],
        currentSeason: 2026,
        gamesPlayed: 0,
      },
      settings,
    );
    // (3 × 0.6 + 2 × 0.3 + 1 × 0) / 6
    expect(detail.rate).toBeCloseTo(0.4);
    expect(detail.seasons).toEqual([2025, 2024, 2023]);
  });

  it("ignores a season where the event was not on the programme and shares the weights left", () => {
    const detail = participationFactor(
      {
        seasons: [
          { season: 2025, races: 6, scheduled: 10 },
          { season: 2024, races: 0, scheduled: 0 },
          { season: 2023, races: 0, scheduled: 10 },
        ],
        currentSeason: 2026,
        gamesPlayed: 0,
      },
      settings,
    );
    // (3 × 0.6 + 1 × 0) / 4
    expect(detail.rate).toBeCloseTo(0.45);
    expect(detail.seasons).toEqual([2025, 2023]);
  });

  it("reads the only season known alone", () => {
    const detail = participationFactor(
      {
        seasons: [{ season: 2023, races: 3, scheduled: 10 }],
        currentSeason: 2026,
        gamesPlayed: 0,
      },
      settings,
    );
    expect(detail).toMatchObject({ rate: 0.3, seasons: [2023] });
  });

  it("never reads the current season, however many competitions the game has played in it", () => {
    const detail = participationFactor(
      {
        seasons: [
          { season: 2026, races: 1, scheduled: 4 },
          { season: 2025, races: 10, scheduled: 10 },
        ],
        currentSeason: 2026,
        gamesPlayed: 12,
      },
      settings,
    );
    expect(detail).toMatchObject({ rate: 1, seasons: [2025] });
  });

  it("never reads a season older than the three past ones", () => {
    const detail = participationFactor(
      {
        seasons: [{ season: 2022, races: 10, scheduled: 10 }],
        currentSeason: 2026,
        gamesPlayed: 0,
      },
      settings,
    );
    expect(detail).toEqual({ rate: null, factor: 0.8, seasons: [] });
  });

  it("keeps the rate between 0 and 1 whatever the seasons", () => {
    const season = fc.record({
      races: fc.integer({ min: -3, max: 30 }),
      scheduled: fc.integer({ min: 0, max: 20 }),
    });
    fc.assert(
      fc.property(fc.array(season, { minLength: 3, maxLength: 3 }), (known) => {
        const detail = participationFactor(
          {
            seasons: known.map((s, i) => ({ ...s, season: 2025 - i })),
            currentSeason: 2026,
            gamesPlayed: 0,
          },
          settings,
        );
        if (detail.rate !== null) {
          expect(detail.rate).toBeGreaterThanOrEqual(0);
          expect(detail.rate).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});

describe("the price of the level and the participation (#1265)", () => {
  const hurdler = (mark: string, participation: Participation, sb = mark) =>
    athlete({
      discipline: { ...sprint, name: "400 m haies" },
      participation,
      records: [
        { kind: "pr", mark, date: "2026-07-01" },
        { kind: "sb", mark: sb, date: "2026-08-01" },
      ],
    });

  it("makes a faster athlete dearer than a slower one at the same participation", () => {
    const dosSantos = suggestManagerPrice(hurdler("46.29", ran(6)), pricing);
    const samba = suggestManagerPrice(hurdler("46.98", ran(6)), pricing);
    expect(dosSantos!.price).toBeGreaterThan(samba!.price);
  });

  it("makes a participation of 10 % cheaper than one of 80 % at the same level", () => {
    const seasons = (races: number): Participation => ({
      seasons: [{ season: 2025, races, scheduled: 10 }],
      currentSeason: 2026,
      gamesPlayed: 0,
    });
    const rarely = suggestManagerPrice(hurdler("46.98", seasons(1)), pricing);
    const often = suggestManagerPrice(hurdler("46.98", seasons(8)), pricing);
    expect(rarely!.price).toBeLessThan(often!.price);
  });

  it("prices two athletes of the same level and participation alike, whatever their season best", () => {
    const sharp = suggestManagerPrice(hurdler("47.50", ran(6)), pricing);
    const rusty = suggestManagerPrice(hurdler("47.50", ran(6), "49.80"), pricing);
    expect(rusty!.price).toBe(sharp!.price);
  });

  it("shows the price of the level and the participation it comes from", () => {
    const suggestion = suggestManagerPrice(hurdler("46.98", ran(8)), pricing);
    expect(suggestion?.points).toBe(1285);
    expect(suggestion?.levelPrice).toBeCloseTo(25.7, 1);
    expect(suggestion?.participation).toMatchObject({ rate: 0.5, seasons: [2025] });
    expect(suggestion?.price).toBe(31);
  });

  it("never lowers the price when the mark gets better", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 4500, max: 6000 }),
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 0, max: 16 }),
        (hundredths, faster, races) => {
          const mark = (h: number) => (h / 100).toFixed(2);
          const slow = suggestManagerPrice(hurdler(mark(hundredths), ran(races)), pricing);
          const fast = suggestManagerPrice(hurdler(mark(hundredths - faster), ran(races)), pricing);
          expect(fast!.price).toBeGreaterThanOrEqual(slow!.price);
        },
      ),
    );
  });
});

describe("isValidManagerPricing", () => {
  it("accepts the default pricing", () => {
    expect(isValidManagerPricing(pricing)).toBe(true);
  });

  const curve = (change: Partial<ManagerPricing["curve"]>) => ({
    curve: { ...pricing.curve, ...change },
  });
  const participation = (change: Partial<ManagerPricing["participation"]>) => ({
    participation: { ...pricing.participation, ...change },
  });

  it.each<[string, Partial<ManagerPricing>]>([
    ["a = 0", curve({ a: 0 })],
    ["a = NaN", curve({ a: Number.NaN })],
    ["b = 0", curve({ b: 0 })],
    ["a negative b", curve({ b: -1 })],
    ["a cap with cents", curve({ cap: 45.5 })],
    ["a cap of 0", curve({ cap: 0 })],
    ["a top factor under the bottom one", participation({ maxFactor: 0.3 })],
    ["a bottom factor of 0", participation({ minFactor: 0 })],
    ["a full rate of 0", participation({ fullRate: 0 })],
    ["a penalty of 100 %", { oldMarkPenalty: 1 }],
    ["a factor of 0", { unfitFactor: 0 }],
    ["a factor above 1", { unfitFactor: 1.2 }],
  ])("refuses %s", (_, change) => {
    expect(isValidManagerPricing({ ...pricing, ...change })).toBe(false);
  });
});
