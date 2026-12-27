import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { rankPlayers } from "@/domain/ranking";
import type { BibColor } from "@/domain/bib";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import type { LeaderboardRow } from "./leaderboard";
import { RankingRace } from "./ranking-race";

const COLORS: BibColor[] = ["blue", "red", "gold", "green", "white", "night"];

// Invented players.
const league = (count: number, longName = false): LeaderboardRow[] =>
  rankPlayers(
    Array.from({ length: count }, (_, i) => ({
      userId: `p${i + 1}`,
      pseudo: longName && i === 1 ? "Le_Lièvre_de_Bercy_Long" : `Joueur ${i + 1}`,
      // Two players share the 12th place.
      points: Math.max(0, 96 - i * 2 - (i > 10 && i < 14 ? 0 : 1) * (i % 3)),
      perfectPodiums: 0,
      winnersFound: 0,
    })),
  ).map((p, i) => ({
    ...p,
    outfit: { ...DEFAULT_OUTFIT, number: (i * 37) % 1000, color: COLORS[i % 6]! },
  }));

const meta = {
  title: "Leaderboard/RankingRace",
  component: RankingRace,
  args: { rows: league(7), meId: "p4", lantern: true, caption: "après Zurich, 28 août" },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink max-w-[390px] px-4 py-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RankingRace>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A small league: every lane. */
export const Small: Story = {};

/** 40 players: the podium, me and my neighbours, the last; a button for everyone. */
export const Forty: Story = {
  args: { rows: league(40), meId: "p14" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("9 joueurs entre le podium et toi")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Voir les 40 joueurs" }));
    await expect(canvas.getAllByRole("listitem").length).toBeGreaterThanOrEqual(40);
  },
};

/** Under the podium of a league (#2584): the race starts at the 4th. */
export const AfterPodium: Story = {
  args: { rows: league(10), meId: "p5", skip: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(7);
    await expect(canvas.queryByText("Joueur 3")).toBeNull();
    await expect(canvas.getByRole("listitem", { current: true })).toHaveTextContent("Joueur 5");
    await expect(canvasElement.querySelectorAll('[data-view="head"]')).toHaveLength(7);
  },
};

/** Everybody is on the podium: no race. */
export const AllOnPodium: Story = {
  args: { rows: league(3), meId: "p2", skip: 3 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("list")).toBeNull();
  },
};

/** 1 000 players: seven heads drawn until « see all ». */
export const Thousand: Story = {
  args: { rows: league(1000), meId: "p500", skip: 3 },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll('[data-view="head"]')).toHaveLength(4);
  },
};

/** At 320 px a long pseudo takes two lines at most and never reaches a head. */
export const Narrow: Story = {
  args: { rows: league(7, true) },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getAllByRole("listitem")[1]!;
    const name = within(row).getByRole("button");
    const head = row.querySelector('[data-view="head"]')!;
    await expect(name.getBoundingClientRect().right).toBeLessThanOrEqual(
      head.getBoundingClientRect().left,
    );
    await expect(name.firstElementChild!.clientHeight).toBeLessThanOrEqual(40);
  },
};

/** The points of the evening. */
export const Tonight: Story = { args: { tonight: true, title: "Ce soir", lantern: false } };

export const LongPseudo: Story = { args: { rows: league(7, true) } };

export const Empty: Story = { args: { rows: [] } };
