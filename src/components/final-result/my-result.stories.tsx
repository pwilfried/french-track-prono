import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { MyResult, NoResult } from "./my-result";

const meta = {
  title: "FinalResult/MyResult",
  component: MyResult,
  args: {
    points: 15,
    picks: [
      { name: "Démo Harrow", hit: "misplaced", finished: 3 },
      { name: "Démo Tamaro", hit: "exact", finished: 2 },
      { name: "Démo Portal", hit: "misplaced", finished: 1 },
    ],
    lines: [
      { label: "2e place trouvée", points: 3 },
      { label: "2 athlètes sur le podium, pas à la bonne place", points: 2 },
      { label: "Bonus : tu as misé sur des outsiders", points: 10 },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-night p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MyResult>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A partial podium: the detail of the points stays folded until asked for. */
export const Partial: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText("+15 pts")[0]).toBeVisible();
    await expect(canvas.getByText("finit 3e")).toBeVisible();
    await expect(canvas.getByText("bien placé")).toBeVisible();
    const detail = canvas.getByText("2e place trouvée");
    await expect(detail).not.toBeVisible();
    const summary = canvas.getByText("D'où viennent tes 15 pts");
    await expect(summary.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(summary);
    await expect(detail).toBeVisible();
    await expect(canvas.getByText("+10 pts")).toBeVisible();
  },
};

export const Perfect: Story = {
  args: {
    points: 28,
    picks: [
      { name: "Démo Portal", hit: "exact", finished: 1 },
      { name: "Démo Tamaro", hit: "exact", finished: 2 },
      { name: "Démo Harrow", hit: "exact", finished: 3 },
    ],
    lines: [
      { label: "1re place trouvée", points: 5 },
      { label: "2e place trouvée", points: 5 },
      { label: "3e place trouvée", points: 5 },
      { label: "Podium parfait", points: 13 },
    ],
  },
};

export const Missed: Story = {
  args: {
    points: 0,
    picks: [
      { name: "Démo Okoro", hit: "missed", finished: null },
      { name: "Démo Lenz", hit: "missed", finished: 5 },
      { name: "Démo Ruiz", hit: "missed", finished: null },
    ],
    lines: [{ label: "Aucun de tes athlètes sur le podium", points: null }],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByText("pas sur le podium")).toHaveLength(3);
  },
};

/** A joker played in a league shows in the detail, with what it made of the points. */
export const WithJoker: Story = {
  args: {
    jokers: [
      { label: "Joker Double dans Les Démos du dimanche avec un nom très long", points: 15 },
      { label: "Joker Espion dans Démo Club", points: null },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("D'où viennent tes 15 pts"));
    await expect(canvas.getByText(/Joker Double/)).toBeVisible();
  },
};

/** Before the points are computed: no detail to unfold. */
export const NotComputed: Story = { args: { points: null } };

/** Without a prediction: a way to the next open final. */
export const WithoutPrediction: Story = {
  render: () => <NoResult nextHref="/epreuves/demo-100m" />,
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", {
      name: "Pronostiquer la prochaine finale",
    });
    await expect(link).toHaveAttribute("href", "/epreuves/demo-100m");
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};
