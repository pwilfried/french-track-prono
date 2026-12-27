import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { PlayFieldset, SuspensionBanner, SuspensionProvider } from "./suspension";

const meta = {
  title: "Sanctions/SuspensionBanner",
  component: SuspensionProvider,
  args: {
    suspension: { endsAt: new Date("2026-12-29T17:40:00Z") },
    children: (
      <div className="flex max-w-[390px] flex-col gap-4 bg-game-page p-4 text-game-ink">
        <SuspensionBanner />
        <PlayFieldset>
          <button type="button">Enchérir</button>
        </PlayFieldset>
        <button type="button">Quitter la ligue</button>
      </div>
    ),
  },
} satisfies Meta<typeof SuspensionProvider>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What plays is off, what stays open is not. */
export const Suspended: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent(/Suspendu jusqu'au 29.décembre/);
    await expect(canvas.getByRole("link", { name: "Voir pourquoi" })).toHaveAttribute("href", "/");
    await expect(canvas.getByRole("button", { name: "Enchérir" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Quitter la ligue" })).toBeEnabled();
  },
};

export const ForGood: Story = {
  args: { suspension: { endsAt: null } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Compte suspendu");
  },
};

/** Nobody suspended: no banner, everything open. */
export const NotSuspended: Story = {
  args: { suspension: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("status")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Enchérir" })).toBeEnabled();
  },
};
