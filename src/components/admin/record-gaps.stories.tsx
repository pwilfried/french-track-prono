import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { RecordGaps } from "./record-gaps";

const meta = {
  title: "Admin/RecordGaps",
  component: RecordGaps,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RecordGaps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneGap: Story = {
  args: {
    gaps: [{ athleteId: "a4", name: "Delta Fictive", kind: "pb", mark: "10.99", known: "10.85" }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Delta Fictive")).toBeVisible();
    await expect(
      canvas.getByText(/PB coché à 10\.99, mais sa fiche a déjà 10\.85\./),
    ).toBeVisible();
  },
};

export const LongNames: Story = {
  args: {
    gaps: [
      {
        athleteId: "a1",
        name: "Maximilienne-Alexandrina de la Fictive-Longueville",
        kind: "pb",
        mark: "2:05:30",
        known: "2:04:58",
      },
      {
        athleteId: "a1",
        name: "Maximilienne-Alexandrina de la Fictive-Longueville",
        kind: "sb",
        mark: "2:05:30",
        known: "2:05:01",
      },
    ],
  },
};

export const NoGap: Story = {
  args: { gaps: [] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("À vérifier : records")).toBeNull();
  },
};
