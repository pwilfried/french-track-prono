import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { Community, type CommunityView } from "./community";

const ranges = (counts: number[], mine: number) => {
  const total = counts.reduce((a, b) => a + b, 0);
  const bounds = [
    [0, 0],
    [1, 5],
    [6, 10],
    [11, 15],
    [16, null],
  ] as const;
  return bounds.map(([min, max], i) => ({
    min,
    max,
    count: counts[i]!,
    percent: Math.round((counts[i]! * 100) / total),
    mine: i === mine,
  }));
};

const few: CommunityView = {
  total: 4,
  places: [
    { place: 1, name: "Démo Portal", percent: 50, right: true },
    { place: 2, name: "Démo Tamaro", percent: 50, right: true },
    { place: 3, name: "Démo Harrow", percent: 75, right: true },
  ],
  perfectPercent: 50,
  original: { name: "Démo Harrow", place: 1, alone: true, percent: 25 },
  ranges: ranges([1, 1, 0, 1, 1], 3),
};

const meta = {
  title: "FinalResult/Community",
  component: Community,
  args: { view: few },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-night p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Community>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Under 20 predictions: no spread of the points, a line says when it comes. */
export const FewPredictions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Seul")).toBeVisible();
    await expect(
      canvas.getByText("La répartition des points s'affiche à partir de 20 pronos."),
    ).toBeVisible();
    await expect(canvas.queryByText("Répartition des points")).toBeNull();
  },
};

/** From 20 predictions: the spread, my range in gold; my pick shared with others. */
export const ManyPredictions: Story = {
  args: {
    view: {
      ...few,
      total: 240,
      original: {
        name: "Démo Harrow au nom vraiment très long",
        place: 1,
        alone: false,
        percent: 12,
      },
      ranges: ranges([60, 80, 50, 30, 20], 3),
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Répartition des points")).toBeVisible();
    await expect(canvas.getByLabelText(/ta tranche$/)).toBeVisible();
  },
};

/** Nobody predicted. */
export const Empty: Story = {
  args: { view: { ...few, total: 0, original: null } },
};
