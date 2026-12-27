import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { SuspensionCard } from "./suspension-card";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

const startsAt = new Date("2026-12-22T17:40:00Z");

const meta = {
  title: "Sanctions/SuspensionCard",
  component: SuspensionCard,
  args: {
    sanction: {
      reason: "Propos insultants dans le nom d'une ligue, après un avertissement",
      startsAt,
      endsAt: new Date("2026-12-29T17:40:00Z"),
    },
    outfit: { ...DEFAULT_OUTFIT, number: 412, color: "gold" },
    now: new Date("2026-12-24T18:00:00Z"),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SuspensionCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SevenDays: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: /Suspendu 7.jours/ })).toBeVisible();
    await expect(canvas.getByText(/Jusqu'au mardi 29.décembre à.18.h.40/)).toBeVisible();
    await expect(canvas.getByRole("img", { name: "Jour 3 sur 7" })).toBeVisible();
    await expect(canvas.getByText(/Retour dans 5.jours/)).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-lane]")).toHaveLength(7);
    await expect(canvas.getByRole("link", { name: "Écrire à l'équipe" })).toHaveAttribute(
      "href",
      expect.stringMatching(/^mailto:/),
    );
    await expect(canvas.queryByRole("link", { name: "Supprimer mon compte" })).toBeNull();
  },
};

/** Thirty lanes would be too thin: one stretch, without a line per day. */
export const ThirtyDays: Story = {
  args: {
    sanction: { ...meta.args.sanction, endsAt: new Date("2027-01-21T17:40:00Z") },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Jour 3 sur 30" })).toBeVisible();
    await expect(canvasElement.querySelectorAll("[data-lane]")).toHaveLength(0);
  },
};

export const ForGood: Story = {
  args: { sanction: { reason: "Triche ou multi-compte", startsAt, endsAt: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Compte suspendu" })).toBeVisible();
    await expect(canvas.getByText("Sans date de fin")).toBeVisible();
    await expect(canvas.queryByRole("img", { name: /^Jour/ })).toBeNull();
    await expect(canvas.getByRole("link", { name: "Supprimer mon compte" })).toHaveAttribute(
      "href",
      "/profil/supprimer",
    );
  },
};

/** At 320 px, with a word that does not fit and markup that stays text. */
export const LongReason: Story = {
  args: {
    sanction: { ...meta.args.sanction, reason: `<i>Pseudo</i> ${"insultant".repeat(20)}` },
  },
  decorators: [
    (Story) => (
      <div className="w-[288px]" data-testid="narrow">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/<i>Pseudo<\/i>/)).toBeVisible();
    const narrow = canvas.getByTestId("narrow");
    await expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
  },
};
