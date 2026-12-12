import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { BibPreview } from "./bib-preview";

const meta = {
  title: "Profile/BibPreview",
  component: BibPreview,
  args: { bib: { number: 12, color: "gold" }, pseudo: "Léa" },
  decorators: [
    (Story) => (
      <div className="game-night flex justify-center p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof BibPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("img", { name: "Dossard 12, Léa" }),
    ).toBeInTheDocument();
  },
};

export const LongPseudo: Story = {
  args: {
    pseudo: "Un pseudo vraiment très long de vingt-quatre",
    club: "Athlétic Club de Fictiville-sur-Mer",
  },
};
