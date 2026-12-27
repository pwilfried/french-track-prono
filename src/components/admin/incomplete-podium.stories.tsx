import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { IncompletePodium } from "./incomplete-podium";

const meta = {
  title: "Admin/IncompletePodium",
  component: IncompletePodium,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IncompletePodium>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TwoRanked: Story = {
  args: { taken: [1, 2], empty: [3] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "Les 1re et 2e places comptent comme d'habitude. La 3e ne rapporte rien, et personne n'a le bonus du podium parfait.",
      ),
    ).toBeVisible();
  },
};

export const OneRanked: Story = {
  args: { taken: [1], empty: [2, 3] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/^La 1re place compte.*Les 2e et 3e ne rapportent rien/),
    ).toBeVisible();
  },
};

/** Two winners tied: there is no 2nd, only the 3rd place is empty. */
export const TwoTiedFirst: Story = {
  args: { taken: [1, 1], empty: [3] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/^La 1re place compte.*La 3e ne rapporte rien/)).toBeVisible();
  },
};

export const Heat: Story = {
  args: { taken: [1, 2], empty: [3], final: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/bonus/)).toBeNull();
  },
};

export const FullPodium: Story = {
  args: { taken: [1, 2, 3], empty: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Podium incomplet")).toBeNull();
  },
};
