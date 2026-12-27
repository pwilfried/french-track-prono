import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { TrackHero } from "./track-hero";

const meta = {
  title: "Profile/TrackHero",
  component: TrackHero,
  decorators: [
    (Story) => (
      <div className="w-[390px]">
        <Story />
      </div>
    ),
  ],
  args: {
    title: "Profil",
    action: null,
    outfit: {
      animal: "guepard",
      pattern: "diag",
      color: "blue",
      patternColor: "gold",
      number: 127,
      accessory: "glasses",
    },
  },
} satisfies Meta<typeof TrackHero>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Profil" })).toBeVisible();
    await expect(
      canvas.getByRole("img", { name: "Guépard en maillot, dossard 127, avec des lunettes" }),
    ).toBeVisible();
  },
};

/** A new player: the hare in the singlet drawn for them. */
export const Hare: Story = { args: { outfit: { ...DEFAULT_OUTFIT, color: "green", number: 42 } } };
