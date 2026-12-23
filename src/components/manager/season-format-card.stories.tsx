import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { seasonFormat } from "@/domain/manager-league";

import { SeasonFormatCard } from "./season-format-card";

const text = messages.manager;

const meta = {
  title: "Manager/SeasonFormatCard",
  component: SeasonFormatCard,
  args: { players: 6, competitions: 9, format: seasonFormat(6, 9) },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-page p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonFormatCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 6 players over 9 competitions: a single round, then 4 bonus matchdays. */
export const SingleRound: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.formatName[1])).toBeVisible();
    await expect(canvas.getByText(text.formatPlayers(6, 9))).toBeVisible();
    await expect(canvas.getByText(/une fois : 5 journées, puis 4 bonus sans duel/)).toBeVisible();
  },
};

/** 4 players over 9 competitions: a home-and-away. */
export const HomeAndAway: Story = {
  args: { players: 4, competitions: 9, format: seasonFormat(4, 9) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.formatName[2])).toBeVisible();
  },
};

/** Too few competitions (the empty state): how many are missing. */
export const TooFew: Story = {
  args: { players: 10, competitions: 3, format: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.formatNotYet)).toBeVisible();
    await expect(canvas.getByText(text.formatTooFew(6))).toBeVisible();
  },
};

/** No competition counted yet. */
export const Empty: Story = {
  args: { players: 4, competitions: 0, format: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.formatTooFew(3))).toBeVisible();
  },
};
