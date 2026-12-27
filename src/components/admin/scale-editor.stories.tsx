import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { ScaleEditor } from "./scale-editor";

const current = [
  { key: "exact_slot", value: 3 },
  { key: "wrong_place", value: 1 },
  { key: "perfect_podium", value: 3 },
  { key: "flair_bonus", value: 2 },
  { key: "flair_threshold", value: 0.15 },
  { key: "flair_min_players", value: 10 },
  { key: "odds_exact", value: 3 },
  { key: "odds_one_off", value: 2 },
  { key: "odds_two_off", value: 1 },
  { key: "mark_exact", value: 5 },
  { key: "mark_near", value: 2 },
];

/** The line of a value: its label, its hint, then « −4+ ». */
const row = (canvasElement: HTMLElement, label: string) =>
  within(canvasElement).getByText(label).closest("li");

const meta = {
  title: "Admin/ScaleEditor",
  component: ScaleEditor,
  decorators: [
    (Story) => (
      <div className="flex max-w-[390px] flex-col gap-4 bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: { current, onDraft: fn(), reviewHref: (changes) => `#${changes.length}` },
} satisfies Meta<typeof ScaleEditor>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing changed: the simulator waits, there is nothing to review. */
export const Untouched: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Change une valeur pour voir l'effet.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Vérifier" })).toBeDisabled();
    await expect(canvas.getByText(/^5 à 50/)).toBeVisible();
  },
};

/** A value changes with one tap: gold, what it was, the simulator and the bar follow. */
export const Changed: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const simulator = canvas.getByRole("region", { name: "Simulateur" });
    await userEvent.click(canvas.getByRole("button", { name: "Augmenter : Bonus podium parfait" }));
    await expect(row(canvasElement, "Bonus podium parfait")).toHaveTextContent(/−4\+$/);
    await expect(canvas.getByText(/^avant 3\spts$/)).toBeVisible();
    await expect(simulator).toHaveTextContent(/avant 44 pts\s*après 45 pts/);
    await expect(canvas.getByRole("link", { name: "Vérifier" })).toHaveAttribute("href", "#1");
    await expect(args.onDraft).toHaveBeenLastCalledWith([
      { key: "perfect_podium", before: 3, after: 4 },
    ]);

    await userEvent.click(within(simulator).getByRole("button", { name: "Changer l'exemple" }));
    await expect(simulator).toHaveTextContent("Cet exemple n'est pas touché par tes changements.");

    // Back to the value it had: no longer a change.
    await userEvent.click(canvas.getByRole("button", { name: "Baisser : Bonus podium parfait" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("Aucun changement");
  },
};

/** 0 switches a bonus off, the bounds stop the buttons, « Tout remettre » starts again. */
export const Bounds: Story = {
  args: {
    draft: [
      { key: "flair_bonus", value: 0 },
      { key: "exact_slot", value: 10 },
      { key: "wrong_place", value: 99 },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^avant 2\spts, coupé$/)).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Baisser : Bonus coup de flair" }),
    ).toBeDisabled();
    await expect(
      canvas.getByRole("button", { name: "Augmenter : Bon athlète à la bonne place" }),
    ).toBeDisabled();
    // A value out of its bounds in the address is no change.
    await expect(canvas.getByRole("status")).toHaveTextContent("2 changements à vérifier");
    await userEvent.click(canvas.getByRole("button", { name: "Tout remettre" }));
    await expect(row(canvasElement, "Bonus coup de flair")).toHaveTextContent(/−2\+$/);
    await expect(canvas.getByRole("status")).toHaveTextContent("Aucun changement");
  },
};
