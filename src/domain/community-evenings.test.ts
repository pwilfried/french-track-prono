import { describe, expect, it } from "vitest";

import { leagueEvenings, leagueFeedItems, type CommunityMoment } from "./community";

const day = (iso: string) => iso.slice(0, 10);
const moment = (over: Partial<CommunityMoment> & { key: string }): CommunityMoment => ({
  kind: "new_leader",
  happenedAt: "2026-11-30T21:00:00Z",
  pseudo: "Démo",
  leagueId: "a",
  leagueName: "Ligue A",
  ...over,
});
const seasonEnd = (key: string) =>
  moment({
    key,
    kind: "trophy",
    trophy: { kind: "league", podium: [{ pseudo: "Démo", metal: "gold" }] },
  });

describe("leagueEvenings", () => {
  it("makes one card of the moments of one league on one day", () => {
    const evenings = leagueEvenings(
      [moment({ key: "1" }), moment({ key: "2", happenedAt: "2026-11-30T22:00:00Z" })],
      day,
    );
    expect(evenings).toHaveLength(1);
    expect(evenings[0].lines.map((m) => m.key)).toEqual(["2", "1"]);
  });

  it("keeps two leagues and two days apart, latest first", () => {
    const evenings = leagueEvenings(
      [
        moment({ key: "1" }),
        moment({ key: "2", leagueId: "b", leagueName: "Ligue B" }),
        moment({ key: "3", happenedAt: "2026-12-01T21:00:00Z" }),
      ],
      day,
    );
    expect(evenings.map((e) => e.id)).toEqual(["a:2026-12-01", "a:2026-11-30", "b:2026-11-30"]);
  });

  it("leads with the season end and folds the trophies and badges under it", () => {
    const [evening] = leagueEvenings(
      [
        moment({ key: "1", kind: "badge" }),
        seasonEnd("2"),
        moment({ key: "3", kind: "trophy", trophy: { kind: "chrono" } }),
        moment({ key: "4" }),
      ],
      day,
    );
    expect(evening.seasonEnd?.key).toBe("2");
    expect(evening.awards.map((m) => m.key).sort()).toEqual(["1", "3"]);
    expect(evening.lines.map((m) => m.key)).toEqual(["4"]);
  });

  it("shows trophies as simple lines without a season end", () => {
    const [evening] = leagueEvenings([moment({ key: "1", kind: "badge" })], day);
    expect(evening.seasonEnd).toBeNull();
    expect(evening.lines).toHaveLength(1);
  });

  it("does not depend on the order of the input", () => {
    const input = [moment({ key: "1" }), seasonEnd("2"), moment({ key: "3", leagueId: "b" })];
    expect(leagueEvenings([...input].reverse(), day)).toEqual(leagueEvenings(input, day));
  });
});

describe("leagueFeedItems", () => {
  const badge = (key: string, over: Partial<CommunityMoment> = {}) =>
    moment({ key, kind: "badge", ...over });

  it("makes one card of the badges of one day across leagues", () => {
    const items = leagueFeedItems(
      [
        badge("1"),
        badge("2", { leagueId: "b", leagueName: "Ligue B" }),
        badge("3", { leagueId: "c", leagueName: "Ligue C" }),
      ],
      day,
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: "badges", leagueCount: 3 });
  });

  it("keeps two days apart and leaves other moments as lines", () => {
    const items = leagueFeedItems(
      [badge("1"), badge("2", { happenedAt: "2026-12-01T21:00:00Z" }), moment({ key: "3" })],
      day,
    );
    expect(items.map((i) => i.kind).sort()).toEqual(["badges", "badges", "evening"]);
  });

  it("folds the badges of a season end under it", () => {
    const items = leagueFeedItems([seasonEnd("1"), badge("2")], day);
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe("evening");
  });

  it("does not depend on the order of the input", () => {
    const input = [badge("1"), badge("2", { leagueId: "b" }), moment({ key: "3" })];
    expect(leagueFeedItems([...input].reverse(), day)).toEqual(leagueFeedItems(input, day));
  });
});
