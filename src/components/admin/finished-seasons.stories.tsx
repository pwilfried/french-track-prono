import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { FinishedSeasons } from "./finished-seasons";

const meta = {
  title: "Admin/FinishedSeasons",
  component: FinishedSeasons,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FinishedSeasons>;

export default meta;
type Story = StoryObj<typeof meta>;

export const One: Story = {
  args: { count: 1 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("1 saison Manager finie")).toBeVisible();
    await expect(canvas.getByText(/refait son palmarès/)).toBeVisible();
  },
};

export const Several: Story = {
  args: { count: 12 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("12 saisons Manager finies")).toBeVisible();
    await expect(canvas.getByText(/refait leur palmarès/)).toBeVisible();
  },
};

export const None: Story = {
  args: { count: 0 },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/saison/)).toBeNull();
  },
};
