import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { BackOnTrack, YellowCardSheet } from "./sanction-notices";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

const meta = {
  title: "Sanctions/YellowCardSheet",
  component: YellowCardSheet,
  parameters: { nextjs: { appDirectory: true } },
  args: {
    reason: "Propos insultants dans le nom d'une ligue",
    outfit: { ...DEFAULT_OUTFIT, number: 412, color: "gold" },
    close: fn(async () => {}),
  },
} satisfies Meta<typeof YellowCardSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Escape does not close it; « J'ai compris » does, and says it was read. */
export const Warned: Story = {
  play: async ({ args }) => {
    const sheet = await screen.findByRole("dialog", { name: "Carton jaune" });
    await expect(sheet).toHaveTextContent("Propos insultants dans le nom d'une ligue");
    await userEvent.keyboard("{Escape}");
    await expect(sheet).toBeVisible();
    await expect(args.close).not.toHaveBeenCalled();
    await userEvent.click(within(sheet).getByRole("button", { name: "J'ai compris" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(args.close).toHaveBeenCalledOnce();
  },
};

/** The team replaced the pseudo (#2388): the provisional one, then the page to choose another. */
export const Renamed: Story = {
  args: { reason: "Pseudo inapproprié", newPseudo: "Joueur_4821" },
  play: async ({ args }) => {
    const sheet = await screen.findByRole("dialog", { name: "Carton jaune" });
    await expect(sheet).toHaveTextContent("En attendant, tu t'appelles Joueur_4821.");
    await userEvent.click(within(sheet).getByRole("button", { name: "Choisir un autre pseudo" }));
    await waitFor(() => expect(getRouter().push).toHaveBeenCalledWith("/profil/modifier"));
    await expect(args.close).toHaveBeenCalledOnce();
  },
};

/** The reason is text, never markup, and a long word wraps. */
export const LongReason: Story = {
  args: { reason: `<b>Pseudo</b> ${"insultant".repeat(20)}` },
  play: async () => {
    const sheet = await screen.findByRole("dialog", { name: "Carton jaune" });
    await expect(sheet).toHaveTextContent("<b>Pseudo</b>");
    await expect(sheet.scrollWidth).toBeLessThanOrEqual(sheet.clientWidth);
  },
};

/** While it is saved, the button waits. */
export const Closing: Story = {
  // It ends: an action that never does would hold back those of the next stories.
  args: { close: fn(() => new Promise<void>((saved) => setTimeout(saved, 500))) },
  play: async () => {
    const sheet = await screen.findByRole("dialog", { name: "Carton jaune" });
    await userEvent.click(within(sheet).getByRole("button", { name: "J'ai compris" }));
    await expect(await within(sheet).findByRole("button", { name: "En cours…" })).toBeDisabled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

/** The save failed: the player is not stuck, the sheet comes back at the next visit. */
export const NotSaved: Story = {
  args: { close: fn(() => Promise.reject(new Error("offline"))) },
  play: async () => {
    const sheet = await screen.findByRole("dialog", { name: "Carton jaune" });
    await userEvent.click(within(sheet).getByRole("button", { name: "J'ai compris" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  },
};

export const Back: Story = {
  render: (args) => (
    <div className="max-w-[358px] bg-game-page p-4">
      <BackOnTrack close={args.close} />
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("status")).toHaveTextContent("Te revoilà en piste");
    await userEvent.click(canvas.getByRole("button", { name: "Fermer ce message" }));
    await waitFor(() => expect(canvas.queryByRole("status")).toBeNull());
    await expect(args.close).toHaveBeenCalledOnce();
  },
};
