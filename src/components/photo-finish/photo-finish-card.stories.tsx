import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { PhotoFinishView } from "@/application/photo-finish";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { PhotoFinishCard } from "./photo-finish-card";

// Invented athletes and players.
const names = {
  a: "Démo Fusée",
  b: "Démo Éclair",
  c: "Démo Comète",
  d: "Démo Tornade",
  e: "Démo Mistral",
};
const outfit = { ...DEFAULT_OUTFIT, number: 7, color: "gold" } as const;

const pending = (
  gap: number,
  verdict: Extract<PhotoFinishView, { kind: "pending" }>["duel"]["verdict"],
  leads = false,
): PhotoFinishView => ({
  kind: "pending",
  leagueId: "l1",
  viewerOutfit: { ...DEFAULT_OUTFIT, number: 88, color: "blue" },
  targetOutfit: outfit,
  viewerPodium: { first: "a", second: "b", third: "c" },
  targetPodium: { first: "d", second: "b", third: "e" },
  duel: {
    viewer: { userId: "me", pseudo: "Moi", points: leads ? 20 + gap : 20 },
    target: { userId: "you", pseudo: "Agile Puma", points: leads ? 20 : 20 + gap },
    viewerLeads: leads,
    gap,
    reachable: 9,
    verdict,
  },
});

const meta = {
  title: "Photo finish",
  component: PhotoFinishCard,
  args: { names, rankingHref: "/ligues/l1" },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof PhotoFinishCard>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Scenario: Story = {
  args: {
    view: pending(2, {
      kind: "scenario",
      viewer: "wins",
      viewerFirst: "a",
      target: { condition: "misses", athlete: "d" },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("2 points derrière")).toBeVisible();
    await expect(
      canvas.getByText("Tu passes devant si Démo Fusée gagne et que Démo Tornade rate le podium."),
    ).toBeVisible();
  },
};

export const GapOnly: Story = { args: { view: pending(2, { kind: "gap" }) } };

export const Decided: Story = {
  args: { view: pending(40, { kind: "decided", viewerAhead: false }) },
};

export const Frozen: Story = { args: { view: pending(3, { kind: "frozen" }, true) } };

export const Tied: Story = { args: { view: pending(0, { kind: "gap" }) } };

export const Settled: Story = {
  args: {
    view: {
      kind: "settled",
      leagueId: "l1",
      viewerOutfit: { ...DEFAULT_OUTFIT, number: 88, color: "blue" },
      targetOutfit: outfit,
      viewer: { pseudo: "Moi", points: 27, gain: 6 },
      target: { pseudo: "Agile Puma", points: 26, gain: 3 },
      viewerLeads: true,
      viewerAhead: true,
    },
  },
};
