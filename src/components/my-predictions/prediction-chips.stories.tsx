import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { myPredictionsHref } from "./href";
import { PredictionChips } from "./prediction-chips";

const meta = {
  title: "MyPredictions/PredictionChips",
  component: PredictionChips,
  args: {
    selected: "todo",
    counts: { todo: 3, placed: 5 },
    hrefOf: (chip) => myPredictionsHref(chip),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PredictionChips>;

export default meta;
type Story = StoryObj<typeof meta>;

/** « À faire · 3 » shown, « Posés · 5 », « Corrigés » without a count; each chip is a link. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { current: "true" })).toHaveTextContent("À faire · 3");
    await expect(canvas.getByRole("link", { name: "Posés · 5" })).toHaveAttribute(
      "href",
      "/mes-pronos?puce=poses",
    );
    const scored = canvas.getByRole("link", { name: "Corrigés" });
    await expect(scored).toHaveAttribute("href", "/mes-pronos?puce=corriges");
    for (const link of canvas.getAllByRole("link")) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** « Corrigés » shown. */
export const Scored: Story = {
  args: { selected: "scored" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { current: "true" })).toHaveTextContent(
      "Corrigés",
    );
  },
};

/** Empty or unreadable: no count. */
export const NoCounts: Story = {
  args: { counts: {} },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "À faire" })).toBeInTheDocument();
  },
};

/** Long counts at 320 px: the labels stay on one line. */
export const LongCounts: Story = {
  args: { counts: { todo: 128, placed: 256 } },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
