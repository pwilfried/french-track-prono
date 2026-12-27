import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { getRouter } from "@storybook/nextjs-vite/navigation.mock";

import type { NationalTeamRankedLine } from "@/application/national-team";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { NationalTeamRankingView } from "./national-team-ranking";

const PSEUDOS = ["Agile Puma", "Moi", "Grand Lièvre", "Petit Ours"];
const lines = (inLeague: boolean): NationalTeamRankedLine[] =>
  PSEUDOS.map((pseudo, i) => ({
    line: i + 1,
    // The last two are tied.
    rank: Math.min(i + 1, 3),
    pseudo,
    outfit: { ...DEFAULT_OUTFIT, number: 7 + i * 81, color: "gold" },
    points: [45, 38, 31, 31][i]!,
    isMe: pseudo === "Moi",
    playerId: inLeague ? `p${i}` : null,
  }));
const potes = { leagueId: "L", name: "Les Potes du Stade", rank: 2, players: 4 };

const meta = {
  title: "Ma sélection/NationalTeamRanking",
  component: NationalTeamRankingView,
  parameters: { nextjs: { appDirectory: true } },
  args: {
    leagues: [potes],
    league: null,
    ranking: { players: 940, lines: lines(false) },
    more: 100,
    path: "/competitions/mondiaux/selection/classement",
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamRankingView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Everyone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = within(canvas.getByRole("list", { name: "Classement de Ma sélection" }));
    await expect(list.getByText("Toi")).toBeVisible();
    await expect(list.getAllByText("3e")).toHaveLength(2);
    // The teams open from a league only.
    await expect(list.queryByRole("link")).toBeNull();
    await expect(canvas.getByRole("link", { name: "Voir plus" })).toHaveAttribute(
      "href",
      "/competitions/mondiaux/selection/classement?voir=100",
    );
    await userEvent.selectOptions(canvas.getByLabelText("Afficher"), "Les Potes du Stade");
    await expect(getRouter().replace).toHaveBeenCalledWith(
      "/competitions/mondiaux/selection/classement?ligue=L",
      { scroll: false },
    );
  },
};

export const League: Story = {
  args: { league: potes, ranking: { players: 4, lines: lines(true) }, more: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Afficher")).toHaveValue("L");
    // Every line but the reader's own.
    await expect(canvas.getAllByRole("link")).toHaveLength(3);
    await expect(canvas.getByRole("link", { name: /Agile Puma/ })).toHaveAttribute(
      "href",
      "/competitions/mondiaux/selection/classement/L/p0",
    );
    await expect(canvas.queryByRole("link", { name: "Voir plus" })).toBeNull();
  },
};

export const WithoutLeague: Story = {
  args: { leagues: [], more: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("combobox")).toBeNull();
  },
};

export const EmptyLeague: Story = {
  args: { league: potes, ranking: { players: 0, lines: [] }, more: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Personne n'a fait sa sélection dans cette ligue."),
    ).toBeVisible();
  },
};

export const NotYet: Story = {
  args: { leagues: [], ranking: { players: 0, lines: [] }, more: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Le classement arrive avec l'annonce officielle."),
    ).toBeVisible();
  },
};

export const LongText: Story = {
  args: {
    league: { ...potes, name: "Une ligue au nom vraiment très très long" },
    ranking: {
      players: 4,
      lines: lines(true).map((l) => ({
        ...l,
        rank: 1000 + l.rank,
        pseudo: "UnPseudoTrèsTrèsLong",
        points: 12940,
      })),
    },
  },
  decorators: [
    (Story) => (
      <div className="flex w-[288px] flex-col gap-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
