import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { ResultLine } from "@/domain/event";

import { PodiumMedals } from "./podium-medals";

const line = (name: string, rank: number, mark: string, countryCode = "FRA"): ResultLine => ({
  athleteId: name,
  slug: name,
  name,
  countryCode,
  rank,
  mark,
});

const meta = {
  title: "Podium/PodiumMedals",
  component: PodiumMedals,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-card p-6">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PodiumMedals>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    results: [
      line("Richardson", 1, "10.78", "USA"),
      line("Alfred", 2, "10.85", "LCA"),
      line("Ta Lou", 3, "10.91", "CIV"),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Richardson")).toBeInTheDocument();
    await expect(canvas.getByText("10.78")).toBeInTheDocument();
    // the country shows as its IOC code in a pill, never as a flag emoji (#1754)
    await expect(canvas.getAllByText("USA").length).toBeGreaterThan(0);
  },
};

export const UnknownCountry: Story = {
  args: {
    results: [
      line("Richardson", 1, "10.78", "USA"),
      line("Alfred", 2, "10.85", "XYZ"),
      line("Ta Lou", 3, "10.91", "CIV"),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("XYZ").length).toBeGreaterThan(0);
  },
};

export const Empty: Story = {
  args: { results: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/pas encore connu/)).toBeInTheDocument();
    await expect(within(canvasElement).queryByText("Personne")).toBeNull();
  },
};

/** Two athletes ranked only (#2382): the 3rd step says nobody took it. */
export const TwoRanked: Story = {
  args: {
    results: [line("Richardson", 1, "10.78", "USA"), line("Alfred", 2, "10.85", "LCA")],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText("Personne")).toHaveLength(1);
  },
};

export const TieForThird: Story = {
  args: {
    results: [
      line("Richardson", 1, "10.78", "USA"),
      line("Alfred", 2, "10.85", "LCA"),
      line("Ta Lou", 3, "10.91", "CIV"),
      line("Asher-Smith", 3, "10.91", "GBR"),
    ],
  },
};

export const LongNames: Story = {
  args: {
    results: [
      line("Alexandrina Montgomery-Featherstonehaugh", 1, "10.78", "GBR"),
      line("Bartholomeus van der Westhuizen-Oosthuizen", 2, "10.85", "RSA"),
      line("Cleopatra Konstantinopoulou", 3, "10.91", "GRE"),
    ],
  },
};
