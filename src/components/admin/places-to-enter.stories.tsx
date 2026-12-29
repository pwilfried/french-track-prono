import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { PlacesToEnter } from "./places-to-enter";

const meta = {
  title: "Admin/PlacesToEnter",
  component: PlacesToEnter,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlacesToEnter>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ExpressAfterThePodium: Story = {
  args: { games: ["manager_express"], places: 6, missing: [4, 5, 6] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Manager express : saisis les six premiers.")).toBeVisible();
    await expect(
      canvas.getByText("Il manque les 4e, 5e et 6e places : elles rapportent des points."),
    ).toBeVisible();
  },
};

export const OnePlaceMissing: Story = {
  args: { games: ["manager_express"], places: 6, missing: [6] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Il manque la 6e place : elle rapporte des points."),
    ).toBeVisible();
  },
};

export const EmptySheet: Story = {
  args: { games: ["national_team"], places: 8, missing: [1, 2, 3, 4, 5, 6, 7, 8] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Ma sélection : saisis les huit premiers.")).toBeVisible();
  },
};

export const TwoGames: Story = {
  args: { games: ["manager", "manager_express"], places: 6, missing: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Manager et Manager express : saisis les six premiers."),
    ).toBeVisible();
    await expect(canvas.getByText("✓ Aucune place ne manque.")).toBeVisible();
  },
};
