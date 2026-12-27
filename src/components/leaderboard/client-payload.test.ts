import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { LeagueRanking } from "@/components/leagues/league-ranking";
import { LeagueRankingList } from "@/components/leagues/league-ranking-list";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { ClubRanking } from "./club-ranking";
import { ClubList } from "./club-list";
import { RaceLanes } from "./race-lanes";
import type { LeaderboardRow } from "./ranking-row";
import { RankingRace } from "./ranking-race";
import { Podium } from "./podium";
import { PodiumSteps } from "./podium-steps";

// Invented players, with ids that stand out in the serialised props.
const ids = ["id-alpha-1111", "id-bravo-2222", "id-charlie-3333"];
const rows: LeaderboardRow[] = ids.map((userId, i) => ({
  userId,
  pseudo: `Joueur ${i + 1}`,
  points: 30 - i * 10,
  perfectPodiums: 0,
  winnersFound: 0,
  rank: i + 1,
  outfit: { ...DEFAULT_OUTFIT, number: i + 1, color: "blue" },
}));

/** The props of every element of `type` in a tree of server-rendered elements. */
function propsOf(node: ReactNode, type: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap((child) => propsOf(child, type));
  if (!isValidElement(node)) return [];
  const element = node as ReactElement<Record<string, unknown>>;
  const own = element.type === type ? [element.props] : [];
  return [...own, ...propsOf(element.props.children as ReactNode, type)];
}

const leaks = (props: unknown) => ids.filter((id) => JSON.stringify(props).includes(id));

describe("the ranking's client components (#1544)", () => {
  it("hand the race lanes to the browser without any player id", () => {
    const lanes = propsOf(RankingRace({ rows, meId: ids[1] }), RaceLanes);
    expect(lanes).toHaveLength(1);
    expect(leaks(lanes)).toEqual([]);
    expect(lanes[0]!.lanes).toEqual(
      expect.arrayContaining([expect.objectContaining({ pseudo: "Joueur 2", me: true })]),
    );
  });

  it("hand the browser only the lanes shown when the race of all the players is cut", () => {
    const many: LeaderboardRow[] = Array.from({ length: 100 }, (_, i) => ({
      userId: `id-many-${i}`,
      pseudo: `Joueur ${i + 1}`,
      points: 100 - i,
      perfectPodiums: 0,
      winnersFound: 0,
      rank: i + 1,
      outfit: { ...DEFAULT_OUTFIT, number: i + 1, color: "blue" },
    }));
    const [cut] = propsOf(RankingRace({ rows: many, meId: "id-many-50", cut: true }), RaceLanes);
    const lanes = (cut!.lanes as ({ pseudo?: string } | { gap: string })[]).filter(
      (lane) => "pseudo" in lane,
    );
    // The podium, the player and the neighbours, the last.
    expect(lanes).toHaveLength(7);
    expect(JSON.stringify(cut)).not.toContain("Joueur 20");
    expect(cut).toMatchObject({ total: 100, fixed: true });
    const [full] = propsOf(RankingRace({ rows: many, meId: "id-many-50" }), RaceLanes);
    expect(full!.lanes).toHaveLength(100);
  });

  it("hand the podium steps to the browser without any player id (#2584)", () => {
    const steps = propsOf(Podium({ rows, meId: ids[1] }), PodiumSteps);
    expect(steps).toHaveLength(1);
    expect(leaks(steps)).toEqual([]);
    expect((steps[0]!.steps as { me: boolean }[]).map((s) => s.me)).toEqual([false, true, false]);
  });

  it("hand the club lines to the browser without any player id", () => {
    const clubs = [
      {
        clubId: "club-1",
        name: "Club Test",
        players: 3,
        average: 20,
        rank: 1,
        members: rows.map(({ userId, pseudo, points }) => ({ userId, pseudo, points })),
      },
    ];
    const [list] = propsOf(ClubRanking({ clubs, meId: ids[0] }), ClubList);
    const lines = list!.lines as { club: unknown }[];
    expect(lines).toHaveLength(1);
    expect(leaks(lines)).toEqual([]);
    expect(lines[0]!.club).toMatchObject({
      members: expect.arrayContaining([{ pseudo: "Joueur 1", points: 30, me: true }]),
    });
  });

  it("hand the league ranking lines to the browser without any player id (#1874)", () => {
    const [list] = propsOf(LeagueRanking({ rows, meId: ids[1] }), LeagueRankingList);
    const lines = list!.lines as { me: boolean }[];
    expect(lines).toHaveLength(3);
    expect(leaks(lines)).toEqual([]);
    expect(lines.map((l) => l.me)).toEqual([false, true, false]);
  });
});
