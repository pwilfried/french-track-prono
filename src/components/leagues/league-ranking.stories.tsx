import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { LeaderboardRow } from "@/components/leaderboard/ranking-row";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { LeagueRanking } from "./league-ranking";

const text = messages.leagues.page;
const row = (
  userId: string,
  rank: number,
  points: number,
  extra: Partial<LeaderboardRow> = {},
): LeaderboardRow => ({
  userId,
  pseudo: userId,
  outfit: { ...DEFAULT_OUTFIT, number: 10 + rank, color: "blue" },
  rank,
  points,
  perfectPodiums: 0,
  winnersFound: 0,
  change: 0,
  ...extra,
});
const rows = [
  row("Démo Starter", 1, 25, { perfectPodiums: 1 }),
  row("Démo Perche", 2, 25, { winnersFound: 1 }),
  row("Démo Sprint", 3, 22),
  row("Démo Disque", 4, 17),
  row("Démo Direct", 5, 17),
  row("Démo Foulée", 6, 14),
  row("Toi", 7, 9),
];

const meta = {
  title: "Leagues/LeagueRanking",
  component: LeagueRanking,
  args: { rows, meId: "Toi" },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueRanking>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Seven players, my line lit, a target and a medal with their legend, no move column. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("listitem", { current: true })).toHaveTextContent("Toi");
    await expect(canvas.getByText(text.perfectLabel(1))).toBeInTheDocument();
    await expect(canvas.getByText(text.perfect)).toBeVisible();
    await expect(canvas.queryByText(messages.leaderboard.change(0))).toBeNull();
  },
};

/** Moves to show: the arrows come back. */
export const WithMoves: Story = {
  args: { rows: rows.map((r, i) => ({ ...r, change: i === 0 ? 1 : i === 1 ? -1 : 0 })) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(messages.leaderboard.change(1)),
    ).toBeInTheDocument();
  },
};

/** Nobody ranked yet. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(messages.leaderboard.empty)).toBeVisible();
  },
};

/** A very long pseudo and a member gone, at 320 px. */
export const LongText: Story = {
  args: {
    rows: [
      row("Inoxydable_du_Stade_Charlety_2026", 1, 128),
      row("Démo Parti", 2, 3, { departure: "left" }),
      row("Toi", 3, 0),
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(messages.leaderboard.departure.left),
    ).toBeVisible();
  },
};

/** Forty players, I am 12th: the podium, my neighbours and the last; « see all » opens the rest. */
export const FortyPlayers: Story = {
  args: {
    rows: Array.from({ length: 40 }, (_, i) =>
      row(i === 11 ? "Toi" : `Joueur ${i + 1}`, i + 1, 100 - i),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem", { hidden: true })).toHaveLength(9);
    await expect(canvas.getByRole("listitem", { current: true })).toHaveTextContent("Toi");
    await userEvent.click(canvas.getByRole("button", { name: messages.ranking.race.seeAll(40) }));
    await expect(canvas.getAllByRole("listitem")).toHaveLength(40);
    await userEvent.click(canvas.getByRole("button", { name: messages.ranking.race.backToMe }));
    await expect(canvas.getAllByRole("listitem", { hidden: true })).toHaveLength(9);
  },
};
