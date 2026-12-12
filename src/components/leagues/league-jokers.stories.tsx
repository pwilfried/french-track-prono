import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { PlayedJokers } from "./league-jokers";

const text = messages.leagueJokers;

const meta = {
  title: "Leagues/PlayedJokers",
  component: PlayedJokers,
  args: { used: [] },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayedJokers>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No joker played yet. */
export const NonePlayed: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.noneUsed)).toBeVisible();
  },
};

/** Jokers played, one on an event no longer listed; a long event name. */
export const LongEventName: Story = {
  args: {
    used: [
      {
        joker: "double",
        event: { name: "3000 m steeple-chase hommes, finale olympique", href: "/epreuves/x" },
      },
      { joker: "spy", event: { name: "100 m femmes", href: "/epreuves/y" } },
      { joker: "outsider", event: null },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: /steeple-chase/ })).toHaveAttribute(
      "href",
      "/epreuves/x",
    );
    await expect(canvas.getByText(text.name.outsider)).toBeVisible();
  },
};
