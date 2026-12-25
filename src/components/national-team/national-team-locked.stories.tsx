import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { NationalTeamLocked } from "./national-team-locked";
import { teamOf } from "./story-team";

const meta = {
  title: "Ma sélection/NationalTeamLocked",
  component: NationalTeamLocked,
  args: { team: teamOf(7, 8), back: "/competitions/mondiaux" },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamLocked>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Complete: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ta sélection est complète.")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
/** An incomplete team counts as it is. */
export const Incomplete: Story = {
  args: { team: teamOf(3, 4) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/compte telle quelle/)).toBeVisible();
  },
};
export const NotPlayed: Story = {
  args: { team: teamOf(0, 0) },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Voir la compétition" }),
    ).toBeVisible();
  },
};
