import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { FirstMercatoCards } from "./first-mercato";

const text = messages.catalogue.firstMercato;
const rules = {
  budget: 500,
  perFamily: 2,
  families: "sprint et haies, demi-fond et fond, concours",
  starters: 6,
  bench: 4,
  minTeamSize: 12,
};

const meta = {
  title: "Manager/FirstMercato",
  component: FirstMercatoCards,
  args: { rules, onClose: fn() },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FirstMercatoCards>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first card: the budget, « Premier mercato, 1 sur 4 », nothing before it. */
export const Budget: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.progress(1, 4))).toBeVisible();
    await expect(canvas.getByText(/500 crédits/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.previous })).toBeDisabled();
  },
};

/** Four cards; the last one ends the guide. */
export const ToTheEnd: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    for (let i = 0; i < 3; i++) {
      await userEvent.click(canvas.getByRole("button", { name: text.next }));
    }
    await expect(canvas.getByText(text.progress(4, 4))).toBeVisible();
    await expect(canvas.getByText(/6 titulaires et 4 remplaçants/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.done }));
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};

/** The last card quotes the minimum team size of the league: 12 here. */
export const MinTeamSize12: Story = {
  args: { initialStep: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: text.steps[3].title(12) })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Vise 12 athlètes" })).toBeVisible();
  },
};

/** A league created since #2099 asks for 16. */
export const MinTeamSize16: Story = {
  args: { initialStep: 3, rules: { ...rules, minTeamSize: 16 } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Vise 16 athlètes" })).toBeVisible();
  },
};

/** « Passer » from any card closes it. */
export const Skip: Story = {
  args: { initialStep: 2 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Couvre toutes les familles" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.skipLabel }));
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};
