import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { AthleteCard } from "./athlete-card";

const meta = {
  title: "Profile/AthleteCard",
  component: AthleteCard,
  decorators: [
    (Story) => (
      <div className="w-[390px]">
        <Story />
      </div>
    ),
  ],
  args: {
    pseudo: "Lièvre du dimanche",
    animal: "guepard",
    club: "Athlé Paris",
    figures: { points: 184, rank: 42, players: 1243 },
  },
} satisfies Meta<typeof AthleteCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pseudo, animal, club, the two figures and the two actions. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await expect(card.getByRole("link", { name: "Changer de tenue" })).toHaveAttribute(
      "href",
      "/profil/tenue",
    );
    await expect(card.getByText("42e")).toBeVisible();
    await expect(card.getByText("sur 1 243 joueurs")).toBeVisible();
  },
};

/** A very long pseudo wraps instead of overflowing. */
export const LongPseudo: Story = {
  args: { pseudo: "Supercalifragilisticexpialidocious-du-stade-de-France-2026" },
};

/** No validated club: no club line. */
export const NoClub: Story = { args: { club: null } };

/** No animal yet. */
export const NoAnimal: Story = { args: { animal: null } };

/** Not ranked yet. */
export const NotRanked: Story = {
  args: { figures: { points: 0, rank: null, players: 1243 } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Pas encore classé")).toBeVisible();
  },
};

/** New player: how the next animal is won, and the outfit button alone. */
export const NewPlayer: Story = {
  args: { animal: null, club: null, figures: null, newPlayer: true },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement);
    await expect(card.getByText(/Tu pars avec le lièvre/)).toBeVisible();
    await expect(card.queryByRole("button", { name: /Partager/ })).toBeNull();
  },
};
