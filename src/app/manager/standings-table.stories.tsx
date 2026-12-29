import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { StandingRow } from "@/domain/manager-championship";
import { Podium } from "@/components/game/podium";
import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";

import { StandingsTable } from "./standings-table";

const colors = ["blue", "red", "gold", "green", "white", "night"] as const;
const pseudos = [
  "Flèche",
  "Comète",
  "Gazelle",
  "Fusée",
  "Les Perchistes Anonymes du Nord de la France",
  "Starter",
  "Couloir8",
  "Javelot",
  "Relais",
  "Témoin",
];

const rows = (count: number, tie = false) =>
  pseudos.slice(0, count).map((pseudo, i) => {
    const points = Math.max(0, 12 - i * 2 - (tie && i === 1 ? 2 : 0));
    return {
      userId: `u${i}`,
      rank: tie && i === 1 ? 1 : i + 1,
      wins: 4 - Math.floor(i / 3),
      draws: i % 2,
      losses: Math.floor(i / 2),
      scored: 0,
      conceded: 0,
      difference: 400 - i * 120,
      points,
      participant: {
        userId: `u${i}`,
        pseudo,
        outfit: { ...DEFAULT_OUTFIT, number: i + 3, color: colors[i % 6]! },
      },
      mine: i === 3 || (count < 4 && i === 1),
    } as StandingRow & {
      participant: {
        userId: string;
        pseudo: string;
        outfit: Outfit;
      };
      mine: boolean;
    };
  });

const meta = {
  title: "Manager/StandingsTable",
  component: StandingsTable,
  args: { caption: "Classement du championnat", difference: true, rows: rows(10) },
} satisfies Meta<typeof StandingsTable>;
export default meta;
type Story = StoryObj<typeof meta>;

export const League10: Story = {
  play: async ({ canvasElement }) => {
    const table = within(canvasElement).getByRole("table", { name: "Classement du championnat" });
    await expect(within(table).getAllByRole("row")).toHaveLength(11);
  },
};
export const League2: Story = { args: { rows: rows(2) } };
export const Tie: Story = { args: { rows: rows(4, true) } };
/** A player left during the season (#2954): their line stays, under one name. */
export const PlayerLeft: Story = {
  args: {
    rows: rows(4).map((r, i) =>
      i === 2 ? { ...r, participant: { ...r.participant, pseudo: null } } : r,
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("rowheader", { name: /^Joueur parti/ }),
    ).toBeVisible();
  },
};
export const LongPseudo: Story = { args: { rows: rows(6) } };
export const FinalWithoutDifference: Story = { args: { difference: false, rows: rows(3) } };

export const PodiumOfThree: StoryObj = {
  render: () => (
    <Podium
      steps={rows(3).map((r) => ({
        key: r.userId,
        rank: r.rank,
        name: r.participant.pseudo,
        score: `${r.points} pts`,
        mine: r.mine,
      }))}
    />
  ),
};
export const PodiumOfTwoLongNames: StoryObj = {
  render: () => (
    <Podium
      steps={rows(5)
        .slice(3, 5)
        .map((r, i) => ({
          key: r.userId,
          rank: i + 1,
          name: r.participant.pseudo,
          score: `${r.points} pts`,
        }))}
    />
  ),
};
