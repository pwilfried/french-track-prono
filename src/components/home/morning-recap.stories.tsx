import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { EveningCard } from "@/domain/evening-card";

import { MorningRecap } from "./morning-recap";

const card: EveningCard = {
  evening: "2026-08-13",
  day: "2026-08-13",
  competition: "Ligue de diamant de Rome",
  pseudo: "Démo Gazelle",
  bib: { number: 27, color: "blue" },
  total: 23,
  place: {
    league: "Bureau Athlé",
    rank: 2,
    rankBefore: 4,
    ahead: { pseudo: "Inès Haies", gap: 21 },
  },
  board: { finals: [], others: 0 },
  best: {
    eventId: "e1",
    discipline: "1500 m",
    gender: "F",
    points: 12,
    joker: null,
    perfect: true,
  },
};

const meta = {
  title: "Home/MorningRecap",
  component: MorningRecap,
  args: { card, animal: "lievre" },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MorningRecap>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InALeague: Story = {
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByRole("heading", { name: "Tu as gagné" })).toBeVisible();
    await expect(view.getByTestId("morning-recap-points")).toHaveTextContent("+23 pts");
    await expect(view.getByTestId("morning-recap-race")).toBeVisible();
    await expect(view.getByText("Inès Haies est à 21 pts devant toi.")).toBeVisible();
    await expect(view.getByText("Ton meilleur coup")).toBeVisible();
  },
};

export const WithoutLeague: Story = {
  args: { card: { ...card, place: null } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.queryByTestId("morning-recap-race")).toBeNull();
  },
};

export const GeneralRanking: Story = {
  args: { card: { ...card, place: { league: null, rank: 57, rankBefore: null, ahead: null } } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByText("57e au Général")).toBeVisible();
    await expect(view.queryByTestId("morning-recap-race")).toBeNull();
  },
};

export const AtZeroPoints: Story = {
  args: { card: { ...card, total: 0, best: null } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByTestId("morning-recap-points")).toHaveTextContent("0 pt");
  },
};

export const FirstOfTheLeague: Story = {
  args: { card: { ...card, place: { ...card.place!, rank: 1, rankBefore: 2, ahead: null } } },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(view.getByTestId("morning-recap-race")).toBeVisible();
    await expect(view.queryByTestId("morning-recap-ahead")).toBeNull();
  },
};

export const LongNames: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[320px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
  args: {
    card: {
      ...card,
      competition: "Championnats de France élite en salle de Miramas",
      place: {
        league: "Les Pointes du Mardi soir à Charléty",
        rank: 11,
        rankBefore: 10,
        ahead: { pseudo: "Wwwwwwwwwwwwwwwwwwwwwwww", gap: 1 },
      },
      best: { ...card.best!, discipline: "Relais 4x400 m", gender: "X" },
    },
    animal: "lievre",
  },
};
