import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { PentathlonCard } from "./pentathlon-card";

const meta = {
  title: "Pentathlon/PentathlonCard",
  component: PentathlonCard,
  args: {
    href: "/competitions/mondiaux/pentathlon",
    answered: 0,
    locked: false,
    when: "vendredi 10 septembre à 20:30",
  },
  decorators: [
    (Story) => (
      <div className="game-surface max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PentathlonCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const says = (line: RegExp): Story["play"] =>
  async function play({ canvasElement }) {
    await expect(within(canvasElement).getByRole("link")).toHaveAccessibleName(line);
  };

export const ToDo: Story = {
  play: says(/^Le pentathlon Cinq questions .* Fermeture vendredi 10 septembre à 20:30\.$/),
};
export const Started: Story = { args: { answered: 3 }, play: says(/3 réponses sur 5\./) };
export const Done: Story = { args: { answered: 5 }, play: says(/Tes cinq réponses sont là\./) };
export const Locked: Story = {
  args: { answered: 5, locked: true },
  play: says(/Fermé : vois où en sont tes réponses\./),
};
/** The final ranking is computed (#2341). */
export const Over: Story = {
  args: { answered: 5, locked: true, over: true },
  play: says(/Terminé : ton bilan et le classement\./),
};
