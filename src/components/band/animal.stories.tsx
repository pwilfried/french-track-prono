import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { ANIMALS } from "@/domain/band";

import { Animal } from "./animal";

const KINDS = [...ANIMALS, "locked"] as const;

function Band({ size }: { size: "small" | "medium" | "large" }) {
  return (
    <ul className="flex flex-wrap items-end gap-3">
      {KINDS.map((kind) => (
        <li key={kind}>
          <Animal kind={kind} size={size} />
        </li>
      ))}
    </ul>
  );
}

const meta = {
  title: "Band/Animal",
  component: Animal,
  args: { kind: "guepard", size: "large" },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Animal>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One animal: decorative, its name is written next to it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("img")).toBeNull();
    await expect(canvasElement.querySelector('[data-animal="guepard"]')).not.toBeNull();
  },
};

/** The whole band and the « ? » of what is still to win, small (lists). */
export const SmallBand: Story = {
  render: () => <Band size="small" />,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("[data-animal]")).toHaveLength(8);
  },
};

/** The whole band, large (bibs, statuettes). */
export const LargeBand: Story = {
  render: () => <Band size="large" />,
};

/** On the night background of the dark theme: fixed colours, like a bib. */
export const Dark: Story = {
  render: () => <Band size="large" />,
  decorators: [
    (Story) => (
      <div className="dark max-w-[390px] bg-[#052B5C] p-4">
        <Story />
      </div>
    ),
  ],
};
