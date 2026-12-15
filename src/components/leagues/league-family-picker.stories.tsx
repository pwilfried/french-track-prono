import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { LeagueFamilyPicker } from "./league-family-picker";

const text = messages.leagues;

const meta = {
  title: "Leagues/LeagueFamilyPicker",
  component: LeagueFamilyPicker,
  args: { onReadyChange: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueFamilyPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** By default every event counts: « Toutes les épreuves » is lit, the league can be created. */
export const AllEvents: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: text.allEvents })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("button", { name: text.family.sprint })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(args.onReadyChange).toHaveBeenLastCalledWith(true);
  },
};

/** A tile lit then off again: nothing counts, the league cannot be created. */
export const NoFamilyChosen: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.family.sprint }));
    await userEvent.click(canvas.getByRole("button", { name: text.family.sprint }));
    await expect(canvas.getByText(text.familiesNone)).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.allEvents })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(args.onReadyChange).toHaveBeenLastCalledWith(false);
  },
};

/** Sprint and hurdles lit: the summary lists them, the league can be created. */
export const SprintAndHurdles: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.family.hurdles }));
    await userEvent.click(canvas.getByRole("button", { name: text.family.sprint }));
    await expect(
      canvas.getByText(text.familiesSummary([text.family.sprint, text.family.hurdles])),
    ).toBeVisible();
    await expect(args.onReadyChange).toHaveBeenLastCalledWith(true);
    // « Toutes les épreuves » brings every event back.
    await userEvent.click(canvas.getByRole("button", { name: text.allEvents }));
    await expect(canvas.getByRole("button", { name: text.family.sprint })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};
