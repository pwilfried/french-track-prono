import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { Trophy } from "@/domain/trophies";

import { TrophyShowcase } from "./trophy-showcase";

const trophy = (over: Partial<Trophy>): Trophy => ({
  userId: "me",
  season: 2026,
  kind: "league",
  metal: "gold",
  leagueId: "L",
  leagueName: "Les copains du stade",
  animal: "guepard",
  ...over,
});

const meta = {
  title: "Profile/TrophyShowcase",
  component: TrophyShowcase,
  args: {
    shelves: [
      {
        season: 2026,
        trophies: [
          trophy({
            kind: "general",
            metal: "bronze",
            leagueId: null,
            leagueName: null,
            animal: null,
          }),
          trophy({}),
          trophy({
            kind: "manager",
            metal: "silver",
            leagueId: "M",
            leagueName: "Mercato",
            animal: "lievre",
          }),
          trophy({
            kind: "pentathlon",
            leagueId: "C",
            leagueName: "Mondiaux de Pékin",
            animal: "renard",
          }),
          trophy({
            kind: "national_team",
            leagueId: "C",
            leagueName: "Mondiaux de Pékin",
            animal: "lievre",
          }),
          trophy({ kind: "chrono", metal: null, animal: null }),
          trophy({ kind: "witness", metal: null, leagueId: null, leagueName: null, animal: null }),
        ],
      },
      { season: 2025, trophies: [trophy({ season: 2025, metal: "bronze", animal: "ours" })] },
    ],
  },
  decorators: [
    (Story) => (
      <div className="bg-game-page text-game-ink max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TrophyShowcase>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two seasons, the latest first, each statuette named after its animal and metal. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shelves = canvas.getAllByRole("group");
    await expect(shelves).toHaveLength(2);
    await expect(shelves[0]).toHaveTextContent("Saison 2025-26");
    await expect(shelves[0]).toHaveTextContent("7 trophées");
    await expect(canvas.getByText("Guépard d'or")).toBeInTheDocument();
    await expect(canvas.getByText("Laurier de bronze")).toBeInTheDocument();
    await expect(canvas.getByText("Lièvre d'argent")).toBeInTheDocument();
    await expect(canvas.getByText("Pentathlon d'or")).toBeInTheDocument();
    await expect(canvas.getByText("Sélection d'or")).toBeInTheDocument();
    // The championship names both of its trophies.
    await expect(canvas.getAllByText("Mondiaux de Pékin")).toHaveLength(2);
    await expect(canvas.getByText("Témoin d'or")).toBeInTheDocument();
    await expect(canvas.getByText("Ours de bronze")).toBeInTheDocument();
    // Each trophy is a line drawing, no emoji; the feat not won yet keeps its muted slot.
    await expect(shelves[0].querySelector('li[data-kind="general"] svg')).not.toBeNull();
    await expect(shelves[0].querySelector('li[data-kind="general"]')).toHaveAttribute(
      "data-metal",
      "bronze",
    );
    const record = shelves[0].querySelector('li[data-kind="record"]');
    await expect(record).toHaveAttribute("data-metal", "empty");
    await expect(record).toHaveTextContent(/Record de ligue\s*À gagner/);
    // A past season shows what was won, nothing to win.
    await expect(shelves[1].querySelectorAll('[data-metal="empty"]')).toHaveLength(0);
  },
};

/** No trophy yet: the showcase says how to win the first one. */
export const Empty: Story = {
  args: { shelves: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryAllByRole("group")).toHaveLength(0);
    await expect(canvas.getByText(/Pas encore de trophée/)).toBeInTheDocument();
  },
};

/** A long league name wraps under its statuette, nothing overflows at 390 px. */
export const LongText: Story = {
  args: {
    shelves: [
      {
        season: 2026,
        trophies: [
          trophy({ leagueName: "Les irréductibles du lancer de marteau du dimanche matin" }),
          trophy({
            kind: "record",
            metal: null,
            animal: null,
            leagueName: "Supercalifragilisticexpialidocieux",
          }),
        ],
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const shelf = within(canvasElement).getByRole("group");
    await expect(shelf.scrollWidth).toBeLessThanOrEqual(shelf.clientWidth);
  },
};

/** The night background of the dark theme. */
export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="dark max-w-[390px] game-night p-4">
        <Story />
      </div>
    ),
  ],
};
