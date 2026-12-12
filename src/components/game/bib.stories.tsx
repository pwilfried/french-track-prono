import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Bib } from "./bib";

const meta = {
  title: "Game/Bib",
  component: Bib,
  args: { number: "112" },
  decorators: [
    (Story) => (
      <div className="flex items-center gap-3 bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Bib>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Black on white, the red strip at the bottom: the player's number or rank. */
export const Plain: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Dossard 112" })).toBeInTheDocument();
    await expect(canvas.getByText("112")).toBeInTheDocument();
  },
};

/** The leaders of a race wear gold. */
export const Gold: Story = { args: { number: "1", tone: "gold" } };

/** The player: night ringed with gold, the colour of the active selection. */
export const Me: Story = { args: { number: "14", tone: "me" } };

export const Sizes: Story = {
  render: (args) => (
    <>
      <Bib {...args} size="sm" />
      <Bib {...args} size="md" />
      <Bib {...args} size="lg" />
    </>
  ),
};

/** No number: the paper stays blank, no dash. */
export const Empty: Story = {
  args: { number: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bib = canvas.getByRole("img", { name: "Dossard sans numéro" });
    await expect(bib).toHaveTextContent("");
  },
};

export const Loading: Story = {
  args: { number: null, loading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Chargement du dossard…" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
  },
};

/** The number could not be read: the bib has no error of its own, it shows as without number. */
export const Error: Story = { args: { number: null, tone: "me" } };

/** A long number widens the bib, on one line, at 320 px. */
export const LongText: Story = {
  args: { number: "10 482", size: "lg" },
  decorators: [
    (Story) => (
      <div className="w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const bib = within(canvasElement).getByRole("img", { name: "Dossard 10 482" });
    await expect(bib.scrollWidth).toBeLessThanOrEqual(bib.clientWidth + 1);
  },
};

/** The colour the player chose paints the top band only; the paper stays white (#1487). */
export const PlayerBand: Story = {
  args: { band: "blue", size: "lg" },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-band='blue']")).not.toBeNull();
  },
};
