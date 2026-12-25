import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { HomeGameLine } from "@/domain/championship-home";

import { ChampionshipCard } from "./championship-card";

const lockAt = "2027-08-02T10:00:00Z";
const team: HomeGameLine = { game: "nationalTeam", kind: "todo", done: 7, size: 15, lockAt };
const pentathlon: HomeGameLine = { game: "pentathlon", kind: "todo", done: 2, size: 5, lockAt };
const card = (lines: HomeGameLine[], name = "Mondiaux de Pékin") => ({
  slug: "mondiaux",
  name,
  lines,
});

const meta = {
  title: "Accueil/ChampionshipCard",
  component: ChampionshipCard,
  args: { card: card([team]), now: new Date("2027-07-27T10:00:00Z") },
  decorators: [
    (Story) => (
      <div className="game-surface max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChampionshipCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const says = (...names: RegExp[]): Story["play"] =>
  async function play({ canvasElement }) {
    const links = within(canvasElement).getAllByRole("link");
    await expect(links).toHaveLength(names.length);
    for (const [i, name] of names.entries()) await expect(links[i]).toHaveAccessibleName(name);
  };

export const OneGame: Story = {
  play: says(/Fais ta sélection.*7 athlètes sur 15.*6 jours.*avant le verrou/),
};

export const BothGames: Story = {
  args: { card: card([team, pentathlon]) },
  play: says(/Fais ta sélection/, /Remplis ton pentathlon.*2 réponses sur 5/),
};

export const Announced: Story = {
  args: {
    card: card([
      {
        game: "nationalTeam",
        kind: "announced",
        going: 11,
        picked: 15,
        points: 15,
        rank: 412,
        players: 940,
      },
    ]),
  },
  play: says(/11 de tes 15 partent.*15 points à l'annonce.*412e.*sur 940/),
};

export const Over: Story = {
  args: {
    card: card([
      { game: "nationalTeam", kind: "final", points: 38, rank: 9, players: 940 },
      { game: "pentathlon", kind: "final", points: 3800, rank: 1, players: 940 },
    ]),
  },
  play: says(/Ma sélection.*9e sur 940 joueurs.*38.*pts/, /Le pentathlon.*1er sur 940 joueurs/),
};

export const LongName: Story = {
  args: {
    card: card([team, pentathlon], "Championnats du monde d'athlétisme en salle de Kuala Lumpur"),
  },
};
