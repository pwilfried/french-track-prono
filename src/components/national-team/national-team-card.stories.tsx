import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { NationalTeamCard } from "./national-team-card";

const meta = {
  title: "Ma sélection/NationalTeamCard",
  component: NationalTeamCard,
  args: {
    href: "/competitions/mondiaux/selection",
    picked: 0,
    size: 15,
    locked: false,
    when: "dimanche 1 août à 23:59",
  },
  decorators: [
    (Story) => (
      <div className="game-surface max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const says = (line: RegExp): Story["play"] =>
  async function play({ canvasElement }) {
    await expect(within(canvasElement).getByRole("link")).toHaveAccessibleName(line);
  };

export const ToDo: Story = {
  play: says(/^Fais ta sélection Choisis 15 athlètes français avant dimanche 1 août à 23:59\./),
};
export const Started: Story = {
  args: { picked: 7 },
  play: says(/^Ma sélection 7 athlètes sur 15\. Fermeture dimanche/),
};
export const Complete: Story = {
  args: { picked: 15 },
  play: says(/Ta sélection est complète\. Modifiable jusqu'à la fermeture/),
};
export const Locked: Story = {
  args: { picked: 12, locked: true },
  play: says(/Fermé : revois ta sélection\./),
};
/** The real selection is published (#2343). */
export const Announced: Story = {
  args: { picked: 15, locked: true, result: { going: 11, points: 15 } },
  play: says(/11 sur 15 partent, 15 points\./),
};
/** From the first French finalist on (#2344). */
export const InFinals: Story = {
  args: { ...Announced.args, score: { points: 22, over: false } },
  play: says(/22 points pour l'instant\. Vois ton bilan et le classement\./),
};
export const Over: Story = {
  args: { ...Announced.args, score: { points: 38, over: true } },
  play: says(/Terminé : 38 points\./),
};
