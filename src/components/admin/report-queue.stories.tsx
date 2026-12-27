import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ReportQueue, type ReportCardData } from "./report-queue";

const report: ReportCardData = {
  kind: "message",
  id: "m1",
  title: "Message signalé par 2 joueurs",
  where: "Fil de la ligue « Les Foulées du jeudi », sous « Nouveau leader », hier à 22:14",
  what: "« Revanche ? »",
  reaction: null,
  author: { pseudo: "Tom_chrono9", href: "/admin/joueurs/tom" },
  history: "Jamais sanctionné. Inscrit le 2 nov. 2026.",
  decisions: ["warn", "suspend", "dismiss"],
  reason: "Message déplacé dans un fil",
};

const meta = {
  title: "Admin/ReportQueue",
  component: ReportQueue,
  args: {
    done: 0,
    left: 3,
    report,
    pending: false,
    notice: null,
    onDecide: fn(),
    onUndo: fn(),
    exit: { href: "/admin/joueurs", label: "Voir les joueurs" },
  },
} satisfies Meta<typeof ReportQueue>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A first offence: the warning is proposed. The buttons wait a moment, so a double tap is lost. */
export const FirstOffence: Story = {
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    const warn = ui.getByRole("button", { name: "Masquer et avertir" });
    await expect(warn).toBeDisabled();
    await waitFor(() => expect(warn).toBeEnabled(), { timeout: 3000 });
    await expect(ui.getAllByRole("button")).toHaveLength(3);
    await expect(ui.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 sur 3");
    await expect(ui.getByText(/Motif enregistré : « Message déplacé dans un fil »/)).toBeVisible();
    await userEvent.click(warn);
    await expect(args.onDecide).toHaveBeenCalledWith("warn");
  },
};

/** A repeat offender: the suspension comes first; the last action can still be undone. */
export const RepeatOffender: Story = {
  args: {
    done: 1,
    left: 2,
    report: {
      ...report,
      kind: "emoji",
      title: "Réaction signalée par 1 joueur",
      what: "« Record »",
      reaction: "record",
      history: "1 avertissement, dernière sanction le 3 déc. 2026.",
      decisions: ["suspend", "warn", "dismiss"],
    },
    notice: { message: "Message masqué, Tom_chrono9 averti.", line: "line-1" },
  },
  play: async ({ canvasElement, args }) => {
    const ui = within(canvasElement);
    await expect(ui.getAllByRole("button")[0]).toHaveTextContent("Masquer et suspendre 7 jours");
    await userEvent.click(ui.getByRole("button", { name: "Annuler" }));
    await expect(args.onUndo).toHaveBeenCalledWith("line-1");
  },
};

/** Long names wrap; the report was handled by another admin in the meantime. */
export const LongTextAndError: Story = {
  args: {
    report: {
      ...report,
      kind: "league",
      title: "Nom de ligue signalé par 12 joueurs",
      where: "Liste des ligues publiques, ce matin à 07:02",
      what: "« UneLigueAuNomTresLongSansAucunEspace1234 »",
      author: { pseudo: "UnPseudoDeVingtQuatreCar", href: "/admin/joueurs/x" },
      history: "3 avertissements, 2 suspensions, dernière sanction le 24 déc. 2026.",
    },
    notice: { error: "Ce signalement est déjà traité, ou ce qui était signalé n'existe plus." },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent("déjà traité");
  },
};

/** Nothing can change: the team already gave this pseudo. */
export const NothingToSanction: Story = {
  args: {
    left: 1,
    report: {
      ...report,
      kind: "pseudo",
      title: "Pseudo signalé par 1 joueur",
      where: "Publicité, hier à 22:14",
      what: "Joueur_4821",
      author: { pseudo: "Joueur_4821", href: "/admin/joueurs/x" },
      history: "1 avertissement, dernière sanction le 3 déc. 2026. Pseudo donné par l'équipe.",
      decisions: ["dismiss"],
      reason: null,
    },
  },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getAllByRole("button")).toHaveLength(1);
    await expect(ui.queryByText(/Motif enregistré/)).toBeNull();
  },
};

/** While a decision is sent, nothing else can be tapped. */
export const Pending: Story = {
  args: { pending: true },
  play: async ({ canvasElement }) => {
    for (const button of within(canvasElement).getAllByRole("button"))
      await expect(button).toBeDisabled();
  },
};

/** Nothing waits: the way out. */
export const Empty: Story = {
  args: { left: 0, report: null },
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(ui.getByRole("heading", { name: "Plus rien à traiter" })).toBeVisible();
    await expect(ui.getByRole("link", { name: "Voir les joueurs" })).toHaveAttribute(
      "href",
      "/admin/joueurs",
    );
    await expect(ui.queryByRole("progressbar")).toBeNull();
  },
};
