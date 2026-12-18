import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { SiteFooter } from "./site-footer";

const meta = {
  title: "Legal/SiteFooter",
  component: SiteFooter,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Light tokens: cream background, night ink, the podcast button in night blue. */
export const Light: Story = {
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-page">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("list", { name: "Informations légales" })).toBeInTheDocument();
  },
};

/** Dark tokens (`game-night` forces them, as the dark colour scheme does). */
export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="game-night w-[390px] bg-game-page">
        <Story />
      </div>
    ),
  ],
};

/** The narrowest phone. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-[320px] bg-game-page">
        <Story />
      </div>
    ),
  ],
};
