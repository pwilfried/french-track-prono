import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { FamilyRankingSwitch } from "./family-ranking-switch";

const meta = {
  title: "Account/FamilyRankingSwitch",
  component: FamilyRankingSwitch,
  args: { animals: ["guepard", "kangourou"] },
  decorators: [
    (Story) => (
      <form className="max-w-[390px] bg-background p-4">
        <Story />
      </form>
    ),
  ],
} satisfies Meta<typeof FamilyRankingSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Off by default: the player appears in no family ranking until they switch it on. */
export const OffByDefault: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("switch", {
      name: "Apparaître dans le classement de ma famille",
    });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(canvas.getByText(/Désactivé : tu n'apparais/)).toBeVisible();
    await expect(canvasElement.querySelector('input[name="familyRanking"]')).toBeNull();

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(
      canvas.getByText("Activé : tu apparais chez les guépards et les kangourous."),
    ).toBeVisible();
    await expect(canvasElement.querySelector('input[name="familyRanking"]')).toHaveValue("on");
  },
};

/** Already on, with no family ticked yet. */
export const OnWithoutFamily: Story = {
  args: { defaultOn: true, animals: [] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(/Activé : tu apparais dans le classement des familles/),
    ).toBeVisible();
  },
};

/** Three families: the help line still fits at 390 px. */
export const LongText: Story = {
  args: { defaultOn: true, animals: ["guepard", "impala", "renard"] },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText(
        "Activé : tu apparais chez les guépards, les impalas et les renards.",
      ),
    ).toBeVisible();
  },
};
