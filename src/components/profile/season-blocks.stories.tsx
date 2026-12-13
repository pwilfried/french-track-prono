import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { SeasonTiles } from "./season-blocks";

const meta = {
  title: "Profile/SeasonTiles",
  component: SeasonTiles,
  args: {
    stats: {
      predictions: 14,
      perfectPodiums: 1,
      winners: 6,
      successRate: 71,
      bestStreak: 4,
      curve: [5, 17, 17, 29].map((total, i, all) => ({
        eventId: `e${i}`,
        startsAt: new Date(Date.UTC(2026, 9, 3 + i)).toISOString(),
        discipline: "100 m",
        gender: "F" as const,
        points: total - (all[i - 1] ?? 0),
        total,
        reason: null,
      })),
      bestShot: null,
    },
  },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonTiles>;

export default meta;
type Story = StoryObj<typeof meta>;

/** « Profil rempli » (#799): four figures, the total of the season last, never a lone dash. */
export const Filled: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("pronos")).toBeVisible();
    await expect(canvas.getByText("meilleure série")).toBeVisible();
    await expect(canvasElement).not.toHaveTextContent("–");
  },
};

/** The same figures in the dark theme. */
export const FilledDark: Story = {
  decorators: [
    (Story) => (
      <div className="dark w-[390px] game-night p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("pronos")).toBeVisible();
  },
};
