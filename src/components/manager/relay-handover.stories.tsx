import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { RelayHandover, ReplacementNumbersList } from "./relay-handover";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

const meta = {
  title: "Manager/RelayHandover",
  component: RelayHandover,
  decorators: [
    (Story) => (
      <div className="flex flex-col gap-4 bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
  args: {
    from: { name: "Toi", outfit: { ...DEFAULT_OUTFIT, number: 27, color: "gold" } },
    to: { name: "Kenji du 400", outfit: { ...DEFAULT_OUTFIT, number: 412, color: "red" } },
  },
} satisfies Meta<typeof RelayHandover>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Handover: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("group", { name: "Passage de témoin" })).toBeVisible();
    await expect(canvas.getByText("Kenji du 400")).toBeVisible();
  },
};

export const LongNames: Story = {
  args: {
    from: {
      name: "Fusée_du_demi_fond_42",
      outfit: { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
    },
    to: {
      name: "Un pseudo bien trop long",
      outfit: { ...DEFAULT_OUTFIT, number: 99, color: "green" },
    },
  },
};

/** The numbers the invitee may read, rows of label and value. */
export const Numbers: Story = {
  render: (args) => (
    <>
      <RelayHandover {...args} />
      <ReplacementNumbersList
        rows={[
          { label: "Place", value: "4e sur 8" },
          { label: "Points", value: "51 pts" },
          { label: "Équipe", value: "12 athlètes" },
          { label: "Reste à jouer", value: "4 journées sur 6" },
        ]}
      />
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("4 journées sur 6")).toBeVisible();
  },
};

/** Before any matchday: no points, nothing played yet. */
export const Empty: Story = {
  render: (args) => (
    <>
      <RelayHandover {...args} />
      <ReplacementNumbersList rows={[]} />
    </>
  ),
};
