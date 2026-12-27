import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { ProfileStart } from "./profile-start";

const meta = {
  title: "Profile/ProfileStart",
  component: ProfileStart,
  args: {
    predictions: 0,
    final: { slug: "uc26-100m-f", discipline: "100 m" },
  },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ProfileStart>;

export default meta;
type Story = StoryObj<typeof meta>;

/** « Profil vide »: one tartan card and the next open final. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Ton premier prono" })).toBeVisible();
    await expect(canvas.queryByRole("listitem")).toBeNull();
    await expect(canvas.getByRole("link", { name: "Faire mon podium du 100 m" })).toHaveAttribute(
      "href",
      "/epreuves/uc26-100m-f",
    );
  },
};

/** The same card in the dark theme. */
export const EmptyDark: Story = {
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
};

/** Predictions saved, none computed yet: the card waits for the first result. */
export const Waiting: Story = {
  args: { predictions: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Tes stats arrivent bientôt" })).toBeVisible();
    await expect(canvas.getByText(/2 pronos enregistrés/)).toBeVisible();
  },
};

/** No final open: the button sends to the competitions. */
/** A discipline without a distance follows a colon. */
export const FieldEvent: Story = {
  args: { final: { slug: "uc26-long-f", discipline: "Longueur" } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Faire mon podium : Longueur" }),
    ).toBeVisible();
  },
};

export const NoOpenFinal: Story = {
  args: { final: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Voir les compétitions" }),
    ).toHaveAttribute("href", "/competitions");
  },
};

/** Long text at 320 px: nothing overflows. */
export const LongText: Story = {
  args: { predictions: 128 },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink w-[320px] p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector("section")!;
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};
