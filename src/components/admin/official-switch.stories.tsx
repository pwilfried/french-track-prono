import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { OfficialSwitch } from "./official-switch";

const meta = {
  title: "Admin/OfficialSwitch",
  component: OfficialSwitch,
  args: { official: false, asPlayer: false, pending: false, onSwitch: fn() },
} satisfies Meta<typeof OfficialSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One tap makes the league the official one. */
export const Off: Story = {
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    const control = ui.getByRole("switch", { name: "Ligue officielle" });
    await expect(control).not.toBeChecked();
    await expect(control).toHaveAccessibleDescription(/Une seule à la fois/);
    await expect(ui.queryByRole("link")).toBeNull();
    await userEvent.click(control);
    await expect(args.onSwitch).toHaveBeenLastCalledWith(true);
  },
};

/** Official: another tap takes the status away, and its card is a link away. */
export const On: Story = {
  args: { official: true, asPlayer: true },
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    const control = ui.getByRole("switch", { name: "Ligue officielle" });
    await expect(control).toBeChecked();
    await expect(
      ui.getByRole("link", { name: "Voir comme un joueur dans Découvrir" }),
    ).toHaveAttribute("href", "/ligues?onglet=decouvrir");
    await userEvent.click(control);
    await expect(args.onSwitch).toHaveBeenLastCalledWith(false);
  },
};

/** Sent: nothing can be tapped twice. */
export const Pending: Story = {
  args: { pending: true },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("switch")).toBeDisabled();
    await expect(ui.getByRole("status")).toHaveTextContent("En cours…");
  },
};
