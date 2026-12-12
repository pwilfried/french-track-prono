import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { PredictCard } from "./predict-card";

const text = messages.predictCard;
const now = new Date("2026-09-12T16:00:00Z");

const meta = {
  title: "Predictions/PredictCard",
  component: PredictCard,
  args: {
    name: "200 m femmes",
    family: "sprint",
    competition: "Lisbonne",
    startsAt: "2026-09-12T17:40:00Z",
    lockAt: "2026-09-12T17:40:00Z",
    now,
    href: "/epreuves/f-200m?ligue=l1",
    podium: null,
  },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PredictCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No podium yet: three dotted places and « Faire mon podium »; the lock in 1 h 40 (Paris). */
export const ToDo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.final("Lisbonne", "19:40"))).toBeVisible();
    await expect(canvas.getByText(text.closesIn("1 h 40 min"))).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.makePodium })).toHaveAttribute(
      "href",
      "/epreuves/f-200m?ligue=l1",
    );
  },
};

/** My podium, where it counts and the joker played here. */
export const Done: Story = {
  args: {
    podium: ["Okafor", "Lindqvist", null],
    leagues: { others: 2, joker: "Double" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.countsHere)).toBeVisible();
    await expect(canvas.getByText(text.otherLeagues(2, "Double"))).toBeVisible();
    await expect(canvas.getByText(text.other)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.modify })).toBeVisible();
  },
};

/** Long names wrap, never overflow at 320 px. */
export const LongText: Story = {
  args: {
    name: "3000 m steeple-chase hommes, finale des championnats d'Europe",
    competition: "Championnats d'Europe d'athlétisme en salle",
    podium: ["Soufiane El Bakkali-Benjelloun", "Lamecha Girma Wolde", "Getnet Wale Tesfaye"],
    leagues: { others: 0, joker: null },
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.otherLeagues(0, null))).toBeVisible();
  },
};

/** Locked: no countdown left. */
export const Locked: Story = {
  args: { lockAt: "2026-09-12T15:00:00Z" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByText(/ferme dans/)).toBeNull();
  },
};
