import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { LeagueHandover } from "./league-handover";

const heir = (pseudo: string, activity: string) => ({ id: pseudo, pseudo, activity });

const meta = {
  title: "Admin/LeagueHandover",
  component: LeagueHandover,
  args: {
    handover: {
      admin: "Nina_haies",
      days: 52,
      since: "28 oct. 2026",
      heirs: [
        heir("Léo_podium", messages.adminLeagues.file.handover.predictions(41)),
        heir("Sam_relais", "30 pronos en 30 jours"),
        heir("Hugo_starter", "actif hier"),
      ],
    },
    pending: false,
    onName: fn(),
  },
} satisfies Meta<typeof LeagueHandover>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The most active member is named in one tap; another one in two. */
export const Proposed: Story = {
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("heading")).toHaveTextContent("Admin inactif depuis 52 jours");
    await userEvent.click(
      ui.getByRole("button", { name: "Désigner Léo_podium (41 pronos en 30\u00a0jours)" }),
    );
    await expect(args.onName).toHaveBeenLastCalledWith(args.handover.heirs[0]);
    await expect(ui.queryByRole("list")).toBeNull();
    await userEvent.click(ui.getByRole("button", { name: "Choisir un autre membre" }));
    await userEvent.click(ui.getByRole("button", { name: /Hugo_starter/ }));
    await expect(args.onName).toHaveBeenLastCalledWith(args.handover.heirs[2]);
  },
};

/** Nobody else came lately: the screen says so and offers no button. */
export const NobodyToPropose: Story = {
  args: { handover: { ...meta.args.handover, heirs: [] } },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getByText(/^Personne à proposer/)).toBeVisible();
    await expect(ui.queryByRole("button")).toBeNull();
  },
};

/** Sent: nothing can be tapped twice. */
export const Pending: Story = {
  args: { pending: true },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("button", { name: "Désignation en cours…" })).toBeDisabled();
    await expect(ui.getByRole("button", { name: "Choisir un autre membre" })).toBeDisabled();
  },
};

/** Long pseudos and many members: the list is cut. */
export const LongText: Story = {
  args: {
    handover: {
      ...meta.args.handover,
      admin: "Championne_du_steeple_24",
      heirs: Array.from({ length: 12 }, (_, i) =>
        heir(`Coureuse_de_demi_fond_${i + 10}`, "124 pronos en 30 jours"),
      ),
    },
  },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await userEvent.click(ui.getByRole("button", { name: "Choisir un autre membre" }));
    await expect(ui.getByRole("list", { name: "Autres membres actifs" }).children).toHaveLength(5);
    await expect(ui.getByText("Voir 6 de plus")).toBeVisible();
  },
};
