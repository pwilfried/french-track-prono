import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { FigurePreview } from "./figure-preview";

const meta = {
  title: "Profile/FigurePreview",
  component: FigurePreview,
  args: { outfit: { ...DEFAULT_OUTFIT, number: 12, color: "gold" }, pseudo: "Léa" },
  decorators: [
    (Story) => (
      <div className="game-night flex justify-center p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FigurePreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("img", { name: "Lièvre en maillot, dossard 12, Léa" }),
    ).toBeInTheDocument();
  },
};

export const LongPseudo: Story = {
  args: {
    pseudo: "Un pseudo vraiment très long de vingt-quatre",
    club: "Athlétic Club de Fictiville-sur-Mer",
  },
};
