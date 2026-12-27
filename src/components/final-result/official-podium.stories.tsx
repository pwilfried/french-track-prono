import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import type { ResultLine } from "@/domain/event";

import { OfficialPodium } from "./official-podium";

const line = (name: string, rank: number, mark: string, countryCode: string): ResultLine => ({
  athleteId: name,
  slug: name,
  name,
  countryCode,
  rank,
  mark,
});
const ilse = line("Ilse Raudsepp", 1, "72,18 m", "EST");
const corinne = line("Corinne Abadie", 2, "70,44 m", "FRA");

const meta = {
  title: "Final result/OfficialPodium",
  component: OfficialPodium,
  args: { gender: "F" },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OfficialPodium>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Full: Story = {
  args: { results: [ilse, corinne, line("Wanda Kosciuk", 3, "69,02 m", "POL")] },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Personne")).toBeNull();
    await expect(canvas.queryByText(/ne rapporte/)).toBeNull();
  },
};

/** Two athletes ranked only (#2382): the empty place shows, with the sentence that explains it. */
export const TwoRanked: Story = {
  args: { results: [ilse, corinne] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("listitem", { name: "3e : Personne" })).toBeVisible();
    await expect(
      canvas.getByText("Deux athlètes classées seulement : la 3e place ne rapporte rien."),
    ).toBeVisible();
  },
};

export const OneRanked: Story = {
  args: { results: [{ ...ilse, name: "Aurel Vandermeij" }], gender: "M" },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Personne")).toHaveLength(2);
    await expect(
      canvas.getByText("Un seul athlète classé : les 2e et 3e places ne rapportent rien."),
    ).toBeVisible();
  },
};

/** Two winners tied: the 2nd step is skipped by the tie, only the 3rd is empty. */
export const TwoTiedFirst: Story = {
  args: { results: [ilse, { ...corinne, rank: 1 }] },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Personne")).toHaveLength(1);
  },
};

export const LongNames: Story = {
  args: {
    results: [
      line("Alexandrina Montgomery-Featherstonehaugh", 1, "72,18 m", "GBR"),
      line("Bartholomea van der Westhuizen-Oosthuizen", 2, "70,44 m", "RSA"),
    ],
  },
};
