import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { AnimalUnlock } from "./animal-unlock";

const text = messages.animalUnlock;
const kangaroo = { animal: "kangourou", discipline: "Triple saut", gender: "F" } as const;
const bear = { animal: "ours", discipline: "Lancer du marteau", gender: "M" } as const;

const meta = {
  title: "Profile/AnimalUnlock",
  component: AnimalUnlock,
  args: {
    animals: [kangaroo],
    outfit: DEFAULT_OUTFIT,
    owned: 2,
    wear: fn(async () => ({})),
    keep: fn(async () => {}),
  },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof AnimalUnlock>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Wears: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("dialog", { name: "Le kangourou est à toi" })).toBeVisible();
    await expect(
      canvas.getByText("Premier point aux sauts horizontaux, avec ton prono : Triple saut femmes."),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.wear }));
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Tu portes maintenant le kangourou.",
    );
    await expect(args.wear).toHaveBeenCalledWith("kangourou", ["kangourou"]);
  },
};

export const Keeps: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Garder le lièvre" }));
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    await expect(args.keep).toHaveBeenCalledWith(["kangourou"]);
    await expect(args.wear).not.toHaveBeenCalled();
  },
};

/** Two animals the same evening: one screen, the player picks the one to wear. */
export const Several: Story = {
  args: { animals: [kangaroo, bear], owned: 3 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("dialog", { name: "2 animaux sont à toi" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /^Ours/ }));
    await userEvent.click(canvas.getByRole("button", { name: text.wear }));
    await expect(args.wear).toHaveBeenCalledWith("ours", ["kangourou", "ours"]);
  },
};

export const Saving: Story = {
  args: { wear: fn(() => new Promise<never>(() => {})) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.wear }));
    await expect(canvas.getByRole("button", { name: text.wearing })).toBeDisabled();
  },
};

export const Refused: Story = {
  args: { wear: fn(async () => ({ error: "OUTFIT_LOCKED" as const })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.wear }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(messages.errors.OUTFIT_LOCKED);
    await expect(canvas.getByRole("dialog")).toBeVisible();
  },
};

export const Nothing: Story = {
  args: { animals: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("dialog")).toBeNull();
  },
};
