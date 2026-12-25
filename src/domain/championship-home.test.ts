import { describe, expect, it } from "vitest";

import { championshipHomeCard, type ChampionshipHomeFacts } from "./championship-home";

const now = new Date("2027-08-20T10:00:00Z");
const later = "2027-08-26T10:00:00Z";
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const standing = { points: 38, rank: 9, players: 940 };

const facts = (over: Partial<ChampionshipHomeFacts> = {}): ChampionshipHomeFacts => ({
  slug: "mondiaux",
  name: "Mondiaux Démo",
  nationalTeam: null,
  pentathlon: null,
  ...over,
});
const team = (over: Partial<NonNullable<ChampionshipHomeFacts["nationalTeam"]>> = {}) => ({
  lockAt: later,
  picked: 7,
  size: 15,
  announcement: null,
  final: null,
  ...over,
});
const pentathlon = (over: Partial<NonNullable<ChampionshipHomeFacts["pentathlon"]>> = {}) => ({
  lockAt: later,
  answered: 2,
  final: null,
  ...over,
});
const lines = (over: Partial<ChampionshipHomeFacts>) =>
  championshipHomeCard([facts(over)], now)?.lines ?? null;

describe("championshipHomeCard", () => {
  it("shows one line for the only game left to do", () => {
    expect(lines({ pentathlon: pentathlon() })).toEqual([
      { game: "pentathlon", kind: "todo", done: 2, size: 5, lockAt: later },
    ]);
  });

  it("shows the national team first, then the pentathlon", () => {
    expect(lines({ pentathlon: pentathlon(), nationalTeam: team() })?.map((l) => l.game)).toEqual([
      "nationalTeam",
      "pentathlon",
    ]);
  });

  it("shows no card once everything is filled", () => {
    expect(
      lines({ nationalTeam: team({ picked: 15 }), pentathlon: pentathlon({ answered: 5 }) }),
    ).toBeNull();
  });

  it("shows nothing to do from the lock on", () => {
    expect(lines({ nationalTeam: team({ lockAt: now.toISOString() }) })).toBeNull();
  });

  it("shows the announcement for 24 hours", () => {
    const announced = (hours: number) =>
      lines({
        nationalTeam: team({
          lockAt: hoursAgo(100),
          picked: 15,
          announcement: { ...standing, at: hoursAgo(hours), going: 11 },
        }),
      });
    expect(announced(23)).toEqual([
      { game: "nationalTeam", kind: "announced", going: 11, picked: 15, ...standing },
    ]);
    expect(announced(25)).toBeNull();
  });

  it("shows the final places of the pentathlon for 24 hours", () => {
    const ranked = (hours: number) =>
      lines({
        pentathlon: pentathlon({
          lockAt: hoursAgo(100),
          final: { ...standing, rankedAt: hoursAgo(hours) },
        }),
      });
    expect(ranked(1)).toEqual([{ game: "pentathlon", kind: "final", ...standing }]);
    expect(ranked(24)).toBeNull();
  });

  it("shows the final place of the national team the day after the championship only", () => {
    const over = (endsOn: string) =>
      lines({
        nationalTeam: team({ lockAt: hoursAgo(300), final: { ...standing, endsOn } }),
      });
    expect(over("2027-08-19")).toEqual([{ game: "nationalTeam", kind: "final", ...standing }]);
    expect(over("2027-08-20")).toBeNull();
    expect(over("2027-08-18")).toBeNull();
  });

  it("keeps one championship: the one that locks first", () => {
    const soon = "2027-08-21T10:00:00Z";
    const card = championshipHomeCard(
      [
        facts({ nationalTeam: team() }),
        facts({ slug: "europe", pentathlon: pentathlon({ lockAt: soon }) }),
      ],
      now,
    );
    expect(card?.slug).toBe("europe");
  });

  it("shows no card without a championship", () => {
    expect(championshipHomeCard([], now)).toBeNull();
  });
});
