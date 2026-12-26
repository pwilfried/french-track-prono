import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { SanctionSheet } from "./sanction-sheet";

const meta = {
  title: "Admin/SanctionSheet",
  component: SanctionSheet,
  args: {
    kind: "suspend",
    pseudo: "Tom_chrono9",
    open: true,
    pending: false,
    error: null,
    onClose: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof SanctionSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One tap suspends for 7 days; another length and another reason change what the player reads. */
export const Suspend: Story = {
  play: async ({ canvasElement, args }) => {
    const sheet = within(canvasElement).getByRole("dialog", { name: "Suspendre Tom_chrono9" });
    const ui = within(sheet);
    await expect(ui.getByRole("radio", { name: "7 jours" })).toBeChecked();
    await expect(ui.getByText(/suspendu jusqu'au .* Motif : Propos insultants\./)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Spam" }));
    await userEvent.click(ui.getByRole("radio", { name: "Définitif" }));
    await expect(ui.getByText(/sans date de fin\. Motif : Spam\./)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Suspendre" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("Spam", "for_good");
  },
};

/** The typed reason is bounded, and an empty one sends nothing. */
export const OwnReason: Story = {
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    const field = ui.getByRole("textbox", { name: "Motif" });
    await userEvent.clear(field);
    await expect(ui.getByText("Choisis ou écris un motif.")).toBeVisible();
    await expect(ui.getByRole("button", { name: "Suspendre 7\u00a0jours" })).toBeDisabled();
    await expect(field).toHaveAttribute("maxlength", "200");
    await userEvent.type(field, " Nom de ligue déplacé ");
    await userEvent.click(ui.getByRole("button", { name: "Suspendre 7\u00a0jours" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("Nom de ligue déplacé", "7_days");
  },
};

/** Replacing a pseudo (#2388): no length, the reason is ready, the player reads the warning. */
export const Rename: Story = {
  args: { kind: "rename" },
  play: async ({ canvasElement, args }) => {
    const sheet = within(canvasElement).getByRole("dialog", { name: "Renommer Tom_chrono9" });
    const ui = within(sheet);
    await expect(ui.queryByRole("radio")).toBeNull();
    await expect(ui.getByText(/un avertissement\. Motif : Pseudo inapproprié\./)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Renommer et avertir" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("Pseudo inapproprié", "7_days");
  },
};

/** Deleting cannot be undone: no reason is ready, so no account goes in one tap. */
export const Remove: Story = {
  args: { kind: "remove" },
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("button", { name: "Supprimer" })).toBeDisabled();
    await expect(ui.queryByRole("radio")).toBeNull();
    await userEvent.click(ui.getByRole("button", { name: "Triche ou multi-compte" }));
    await userEvent.click(ui.getByRole("button", { name: "Supprimer" }));
    await expect(args.onSubmit).toHaveBeenCalledWith("Triche ou multi-compte", "7_days");
  },
};

export const Sending: Story = {
  args: { pending: true },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("button", { name: "En cours…" })).toBeDisabled();
  },
};

export const LongPseudoAndError: Story = {
  args: {
    pseudo: "Les-Très-Longs-Pseudos-24",
    error: "Ce joueur est déjà suspendu. Pour changer la durée, lève d'abord la suspension.",
  },
};
