import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { CancelledFinal } from "./cancelled-final";

const text = messages.cancellation;

const meta = {
  title: "FinalResult/CancelledFinal",
  component: CancelledFinal,
  args: {
    cancellation: { reason: "weather", note: null },
    podium: ["Démo Harrow", "Démo Tamaro", "Démo Portal"],
    jokers: [
      { leagueId: "l1", leagueName: "Démo Sprinteurs", joker: "double", replayed: false },
      { leagueId: "l2", leagueName: "Démo Bureau", joker: "spy", replayed: true },
    ],
    nextHref: "/epreuves/800-m-hommes",
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page py-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CancelledFinal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Why, my podium that does not count, each joker back in its league, the next final. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: text.title })).toBeVisible();
    await expect(canvas.getByText(text.notCounted)).toBeVisible();
    await expect(canvas.getByText(text.jokerReplay("Démo Sprinteurs"))).toBeVisible();
    await expect(canvas.getByText(text.jokerReplayed("Démo Bureau"))).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.next })).toHaveAttribute(
      "href",
      "/epreuves/800-m-hommes",
    );
  },
};

/** A visitor, or a player without a podium: the reason alone. */
export const WithoutPodium: Story = {
  args: { podium: null, jokers: [], nextHref: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText(text.podium)).toBeNull();
  },
};

/** The longest reason, long names, at 320 px. */
export const LongText: Story = {
  args: {
    cancellation: {
      reason: "other",
      note: "Matelas de réception trempé, concours arrêté par le jury avant la 1re barre.",
    },
    podium: ["Démo Maximilienne-Alexandrina Vandersteenbergen", "Autre athlète", "Démo Bo"],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
