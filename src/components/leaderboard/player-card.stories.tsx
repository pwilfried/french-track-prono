import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { PlayerCard } from "./player-card";
import { PseudoReportProvider, type SendPseudoReport } from "./pseudo-report";

// Invented player and club.
const meta = {
  title: "Leaderboard/PlayerCard",
  component: PlayerCard,
  args: {
    pseudo: "Démo Gazelle",
    outfit: { ...DEFAULT_OUTFIT, number: 42, color: "red" },
    club: "Foulées de Fictiville",
    rank: 3,
    total: 12,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-card p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayerCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pseudo, bib, club and rank: nothing else. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("region", { name: "Fiche de Démo Gazelle" });
    await expect(card).toHaveTextContent("Foulées de Fictiville");
    await expect(card).toHaveTextContent("3e sur 12 joueurs");
    await expect(card).not.toHaveTextContent("@");
    // A visitor reports nothing (#2388).
    await expect(within(card).queryByRole("button")).toBeNull();
  },
};

/** A player who gave no club (empty state). */
export const NoClub: Story = {
  args: { club: null, rank: 1, total: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Club non renseigné")).toBeInTheDocument();
    await expect(canvas.getByText("1er sur 1 joueur")).toBeInTheDocument();
  },
};

/** A long pseudo and a long club name wrap inside the card. */
export const LongText: Story = {
  args: {
    pseudo: "Maximilienne-Augustine_du_Stade",
    club: "Association Sportive Athlétique Intercommunale de la Vallée de Fictiville et Environs",
  },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("region");
    await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
  },
};

/** The card in a ranking read by a signed-in player (#2388). */
const signedIn = (send: SendPseudoReport, reported: string[] = []): Story["decorators"] => [
  (Story) => (
    <PseudoReportProvider reported={reported} send={send}>
      <Story />
    </PseudoReportProvider>
  ),
];
const openSheet = async (canvasElement: HTMLElement) => {
  await userEvent.click(within(canvasElement).getByRole("button", { name: "Signaler ce pseudo" }));
  return within(await screen.findByRole("dialog", { name: "Signaler ce pseudo" }));
};

const sending = fn<SendPseudoReport>(() => new Promise((done) => setTimeout(() => done({}), 300)));
/** One of three reasons, no free text; the button waits, then the sheet and the card say so. */
export const Report: Story = {
  decorators: signedIn(sending),
  play: async ({ canvasElement }) => {
    sending.mockClear();
    const sheet = await openSheet(canvasElement);
    await expect(sheet.getAllByRole("radio")).toHaveLength(3);
    await expect(sheet.queryByRole("textbox")).toBeNull();
    const send = sheet.getByRole("button", { name: "Envoyer le signalement" });
    await expect(send).toBeDisabled();
    await userEvent.click(sheet.getByRole("radio", { name: "Se fait passer pour quelqu'un" }));
    await userEvent.click(send);
    await expect(sheet.getByRole("button", { name: "Envoi en cours…" })).toBeDisabled();
    await expect(await sheet.findByRole("status")).toHaveTextContent("Merci, c'est envoyé.");
    await expect(sending).toHaveBeenCalledOnce();
    await expect(sending).toHaveBeenCalledWith("Démo Gazelle", "impersonation");
    await userEvent.click(sheet.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(within(canvasElement).getByText("Tu as déjà signalé ce pseudo.")).toBeVisible();
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

export const AlreadyReported: Story = {
  decorators: signedIn(sending, ["Démo Gazelle"]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Tu as déjà signalé ce pseudo.")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** One's own card offers no report. */
export const Mine: Story = {
  args: { me: true },
  decorators: signedIn(sending),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

/** Refused: the reason stays, with why. */
export const ReportRefused: Story = {
  args: { pseudo: "Maximilienne-Augustine_du_Stade" },
  decorators: signedIn(async () => ({ error: "REPORT_LIMIT" })),
  play: async ({ canvasElement }) => {
    const sheet = await openSheet(canvasElement);
    await userEvent.click(sheet.getByRole("radio", { name: "Publicité" }));
    await userEvent.click(sheet.getByRole("button", { name: "Envoyer le signalement" }));
    await expect(await sheet.findByRole("alert")).toHaveTextContent("20 signalements");
    await expect(sheet.getByRole("radio", { name: "Publicité" })).toBeChecked();
  },
};
