import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import type { NationalTeamRankedLine, NationalTeamState } from "@/application/national-team";
import type { FrenchFinalist } from "@/domain/national-team-finals";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { NationalTeamSummary, type NationalTeamPodium } from "./national-team-summary";
import { ATHLETES, teamOf } from "./story-team";

const mine = teamOf(7, 8);

const finalist = (name: string, place: number, event?: string): FrenchFinalist => {
  const main = ATHLETES.find((a) => a.name === name)?.disciplines[0];
  return {
    athleteId: name,
    name,
    event: event ?? main?.name ?? "100 m",
    family: main?.family ?? null,
    place,
    team: false,
  };
};

const team: NationalTeamState = {
  ...mine,
  announcement: {
    announcedOn: "2027-08-02",
    nextOn: null,
    selected: mine.picks
      .slice(0, 12)
      .map(({ athleteId }, i) => ({ athleteId, points: i < 2 ? 3 : 1, rare: i < 2 })),
    greatAbsent: null,
  },
  finals: [
    finalist("Zoé Roche", 2),
    finalist("Nina Blanc", 7, "10 000 m"),
    finalist("Nina Blanc", 5, "5000 m"),
    finalist("Axel Robin", 4),
    finalist("Elsa Garnier", 6),
    finalist("Luc Weber", 8),
    finalist("Sarah Brun", 3),
    { ...finalist("France", 1, "Relais 4x100 m"), team: true },
  ],
  locked: true,
  over: true,
  ranked: true,
};

const line = (over: Partial<NationalTeamRankedLine>): NationalTeamRankedLine => ({
  line: 1,
  rank: 1,
  pseudo: "Agile Puma",
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "gold" },
  points: 45,
  isMe: false,
  playerId: null,
  ...over,
});
const podium: NationalTeamPodium = {
  ranking: {
    players: 940,
    lines: [
      line({
        pseudo: "LaFusée_de_Charléty",
        outfit: { ...DEFAULT_OUTFIT, number: 999, color: "red" },
        points: 47,
      }),
      line({ line: 2, rank: 2 }),
      line({ line: 3, rank: 3, pseudo: "Rapide Bison", points: 44 }),
      line({ line: 9, rank: 9, pseudo: "Moi", outfit: DEFAULT_OUTFIT, points: 37, isMe: true }),
    ],
  },
  league: { leagueId: "L", name: "Les Potes du Stade", rank: 2, players: 4 },
};

const meta = {
  title: "Ma sélection/NationalTeamSummary",
  component: NationalTeamSummary,
  args: {
    team,
    podium,
    path: "/competitions/mondiaux/selection",
    competition: "Mondiaux de Pékin",
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Over: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Roche 7, Blanc 4 + 2, Robin 5, Garnier 3; the announcement gives 16.
    await expect(canvas.getByText("37 pts")).toBeVisible();
    await expect(canvas.getByText("9e sur 940 joueurs, 2e dans Les Potes du Stade")).toBeVisible();
    await expect(
      canvas.getByText("Tes 15 ont rapporté 21 des 28 points de la France."),
    ).toBeVisible();
    const yours = within(canvas.getByRole("region", { name: "Tes points" }));
    await expect(yours.getByText("5e du 5000 m, 7e du 10 000 m")).toBeVisible();
    await expect(yours.getByText("12 sélectionnés, 2 choix rares")).toBeVisible();
    const forgotten = within(canvas.getByRole("region", { name: "Les 7 points oubliés" }));
    await expect(forgotten.getByText("3e du lancer du disque")).toBeVisible();
    await expect(forgotten.getByText("8e du décathlon")).toBeVisible();
    await expect(canvas.queryByText(/relais/i)).toBeNull();
    await expect(canvas.getByRole("link", { name: "Voir le classement" })).toHaveAttribute(
      "href",
      "/competitions/mondiaux/selection/classement",
    );
  },
};

/** The championship runs: the ranking is provisional. */
export const Running: Story = {
  args: { team: { ...team, over: false, finals: team.finals.slice(0, 1) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("provisoire")).toBeVisible();
    await expect(canvas.queryByRole("region", { name: /oublié/ })).toBeNull();
  },
};

/** No French finalist, nobody selected yet known. */
export const NoPoints: Story = {
  args: {
    team: { ...team, announcement: null, finals: [] },
    podium: { ranking: { players: 0, lines: [] }, league: null },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("La France n'a marqué aucun point en finale.")).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "Tes points" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Voir le classement" })).toBeNull();
  },
};

export const RankingError: Story = {
  args: { podium: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeVisible();
  },
};

/** One point for France, not from a pick. */
export const OnlyPoint: Story = {
  args: { team: { ...team, finals: [finalist("Luc Weber", 8)] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Tes 15 n'ont rapporté aucun des points de la France (1)."),
    ).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Le point oublié" })).toBeVisible();
  },
};

/** Many forgotten athletes: the list is cut, then « Voir plus ». Long names at 320 px. */
export const LongText: Story = {
  args: {
    team: {
      ...team,
      finals: [
        ...team.finals,
        ...Array.from({ length: 12 }, (_, i) =>
          finalist(`Marie-Emmanuelle Vandenbroucke-Delacroix ${i + 1}`, 1, "3000 m steeple"),
        ),
      ],
    },
    podium: {
      ...podium!,
      league: { ...podium!.league!, name: "Une ligue au nom vraiment très très long" },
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
    const forgotten = within(
      within(canvasElement).getByRole("region", { name: "Les 103 points oubliés" }),
    );
    await expect(forgotten.getAllByRole("listitem")).toHaveLength(8);
    await userEvent.click(forgotten.getByRole("button", { name: "Voir plus" }));
    await expect(forgotten.getAllByRole("listitem")).toHaveLength(14);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
