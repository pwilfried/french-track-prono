import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { FamilyNotEnough } from "./family-not-enough";

const meta = {
  title: "Leaderboard/FamilyNotEnough",
  component: FamilyNotEnough,
  args: { animal: "renard", players: 3 },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FamilyNotEnough>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three foxes out of five: the gold gauge and the button to invite the club. */
export const ThreeOfFive: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "Pas encore assez de renards" }),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        "Le classement s'affiche à partir de 5 joueurs. Vous êtes 3 pour l'instant : invite ton club !",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("meter")).toHaveAttribute("aria-valuenow", "3");
    await expect(canvas.getByText("3 / 5")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "📣 Inviter mon club" })).toBeVisible();
  },
};

/** Nobody yet in the family. */
export const Empty: Story = {
  args: { animal: "chat", players: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Personne d'autre pour l'instant/)).toBeVisible();
  },
};

/** The longest family name still fits at 390 px. */
export const LongText: Story = {
  args: { animal: "kangourou", players: 4 },
};
