import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ConfirmWithdrawals } from "./confirm-withdrawals";

const save = fn((data: FormData) => void data);

const meta = {
  title: "Admin/ConfirmWithdrawals",
  component: ConfirmWithdrawals,
  args: { toConfirm: [{ athleteId: "a", name: "Greta Inventée", players: 3 }] },
  decorators: [
    (Story) => (
      <form action={save} className="max-w-[390px] bg-background p-4 text-foreground">
        <Story />
      </form>
    ),
  ],
  beforeEach: () => {
    save.mockClear();
  },
} satisfies Meta<typeof ConfirmWithdrawals>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One athlete left out, picked by three players: the button sends their id. */
export const OneAthlete: Story = {
  play: async ({ canvasElement }) => {
    const sheet = within(within(canvasElement).getByRole("dialog"));
    await expect(sheet.getByText("Greta Inventée")).toBeVisible();
    await expect(sheet.getByText("Sur le podium de 3 joueurs")).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: "Retirer et enregistrer" }));
    await waitFor(() => expect(save).toHaveBeenCalledOnce());
    await expect(save.mock.calls[0]![0].get("confirmed")).toBe('["a"]');
  },
};

/** « Annuler » closes the sheet: nothing is sent, nothing is confirmed. */
export const Cancelled: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
    await expect(canvasElement.querySelector("[name=confirmed]")).toBeNull();
    await expect(save).not.toHaveBeenCalled();
  },
};

/** Several athletes, a long name that wraps. */
export const SeveralLongName: Story = {
  args: {
    toConfirm: [
      {
        athleteId: "a",
        name: "Marie-Antoinette-Joséphine de La Rochefoucauld-Montmorency",
        players: 128,
      },
      { athleteId: "b", name: "Ada Inventée", players: 1 },
    ],
  },
  play: async ({ canvasElement }) => {
    const sheet = within(within(canvasElement).getByRole("dialog"));
    await expect(sheet.getByText("Sur le podium d'un joueur")).toBeVisible();
  },
};

/** Nothing to confirm: no sheet. */
export const Nothing: Story = {
  args: { toConfirm: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("dialog")).toBeNull();
  },
};
