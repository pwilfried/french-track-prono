import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { PendingRing } from "./tab-pending";
import { segmentedTrack, segmentSurface } from "./view-tabs";

const meta = {
  title: "UI/TabPending",
  component: PendingRing,
  args: { label: "Chargement de la page…" },
  render: (args) => (
    <div className={`${segmentedTrack} grid-cols-2`}>
      <span className={`${segmentSurface(true)} flex min-h-11 items-center justify-center`}>
        Règles
      </span>
      <span
        data-testid="tapped"
        className={`${segmentSurface(false)} relative flex min-h-11 items-center justify-center`}
      >
        Cotes
        <PendingRing {...args} />
      </span>
    </div>
  ),
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PendingRing>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The ring covers the tab tapped, and only that one (#2653). */
export const Loading: Story = {
  play: async ({ canvasElement }) => {
    const tab = within(canvasElement).getByTestId("tapped");
    await expect(tab).toHaveTextContent("Chargement de la page…");
    const ring = tab.lastElementChild!.getBoundingClientRect();
    await expect(ring.width).toBe(tab.getBoundingClientRect().width);
  },
};

/** At night: the ring on the card blue. */
export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="dark max-w-[390px] bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
};
