import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import type { CurvePoint } from "@/domain/player-season";

import { SeasonCurve } from "./season-curve";

const point = (
  i: number,
  points: number,
  total: number,
  reason: CurvePoint["reason"],
  discipline = "100 m",
): CurvePoint => ({
  eventId: `e${i}`,
  startsAt: new Date(Date.UTC(2026, 9, 3 + i * 3, 18)).toISOString(),
  discipline,
  gender: "F",
  points,
  total,
  reason,
});

const season = [
  point(0, 12, 12, { kind: "exact", slot: 1 }),
  point(1, 0, 12, null),
  point(2, 28, 40, { kind: "perfect_podium" }, "Saut en longueur"),
  point(3, 8, 48, { kind: "on_podium", slot: 2 }),
];

const meta = {
  title: "Profile/SeasonCurve",
  component: SeasonCurve,
  args: { curve: season, average: [6, 9, 21, 27] },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonCurve>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last event is chosen by default; choosing a point shows its detail. */
export const Season: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("48 pts")).toBeVisible();
    await expect(canvas.getByText("Un athlète sur le podium")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Saut en longueur/ }));
    await expect(canvas.getByText("Podium parfait")).toBeVisible();
    await expect(canvas.getByText("+28 pts")).toBeVisible();
  },
};

/** « Comparer » adds the average of the players. */
export const Compare: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Comparer avec la moyenne des joueurs" });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toHaveTextContent("Moyenne : 27 pts");
  },
};

/** The best shot is chosen: its detail shows, and the diamond marker gives way to the active dot. */
export const BestShotSelected: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Saut en longueur/ }));
    await expect(canvasElement.querySelector("[data-best]")).toBeNull();
    await expect(canvas.getByText("Podium parfait")).toBeVisible();
  },
};

export const OneEvent: Story = {
  args: { curve: [season[0]!], average: [6] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("12 pts")).toBeVisible();
  },
};

export const Empty: Story = {
  args: { curve: [], average: [], firstPronoHref: "/competitions" },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Faire mon premier prono" }),
    ).toBeVisible();
  },
};

export const LongText: Story = {
  args: {
    curve: [
      point(0, 12, 12, { kind: "exact", slot: 1 }, "Course de 3000 m steeple très longue"),
      point(1, 0, 12, null, "Concours complet de lancer du marteau en fauteuil"),
    ],
    average: [6, 9],
  },
};

export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="dark w-[390px] bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
};
