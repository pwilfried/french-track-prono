import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { BadgeMedal } from "./badge-medal";

const meta = {
  title: "Profile/BadgeMedal",
  component: BadgeMedal,
  args: { animal: "guepard", name: "Foudre", level: "gold" },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink w-28 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BadgeMedal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Gold: Story = {};
export const Bronze: Story = { args: { level: "bronze" } };
export const ToWin: Story = { args: { level: null } };
export const LongName: Story = { args: { name: "Force tranquille et patiente" } };
