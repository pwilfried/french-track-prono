import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { ChampionshipRankedLine } from "@/application/championship-ranking";
import type { FollowedQuestion } from "@/application/pentathlon";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { PentathlonFollow } from "./pentathlon-follow";

const question = (n: number, over: Partial<FollowedQuestion>): FollowedQuestion => ({
  id: `q${n}`,
  label: "Une question ?",
  answerType: "yes_no",
  help: null,
  choices: null,
  points: 1000,
  pointsPerGap: null,
  answer: null,
  athlete: null,
  rightAnswers: null,
  awarded: null,
  lead: null,
  ...over,
});
/** Day 4 (boards/1833 overview 5): only the first French medal is known. */
const RUNNING = [
  question(1, {
    label: "Combien de médailles pour la France ?",
    answerType: "number",
    pointsPerGap: 200,
    answer: "6",
    lead: ["3"],
  }),
  question(2, {
    label: "Quel pays en tête des médailles ?",
    answerType: "country",
    answer: "USA",
    lead: ["USA"],
  }),
  question(3, {
    label: "Combien de records du monde ?",
    answerType: "choice",
    choices: ["Aucun", "Un seul", "Deux", "Trois ou plus"],
    answer: "Deux",
  }),
  question(4, {
    label: "Qui repart avec le plus de médailles ?",
    answerType: "athlete",
    answer: "a1",
    athlete: { name: "Démo Tavi Robinson", countryCode: "JAM" },
    lead: ["a1", "a2"],
  }),
  question(5, {
    label: "Quelle famille offre sa première médaille à la France ?",
    answerType: "family",
    answer: "impala",
    rightAnswers: ["impala"],
    awarded: 1000,
  }),
];
/** The end (overview 6): five right answers. */
const OVER = RUNNING.map((q, i) => ({
  ...q,
  lead: null,
  rightAnswers: [["5"], ["USA"], ["Un seul"], ["a1", "a2"], ["impala"]][i]!,
  awarded: [800, 1000, 0, 1000, 1000][i]!,
}));
const line = (over: Partial<ChampionshipRankedLine>): ChampionshipRankedLine => ({
  line: 1,
  rank: 1,
  pseudo: "Agile Puma",
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "gold" },
  points: 1000,
  isMe: false,
  ...over,
});
const ME = {
  pseudo: "Moi Même",
  outfit: { ...DEFAULT_OUTFIT, number: 88, color: "red" as const },
  isMe: true,
};

const meta = {
  title: "Pentathlon/PentathlonFollow",
  component: PentathlonFollow,
  args: {
    questions: RUNNING,
    people: {
      a1: { name: "Démo Tavi Robinson", countryCode: "JAM" },
      a2: { name: "Démo Ada Brennan", countryCode: "USA" },
    },
    final: false,
    ranking: {
      players: 940,
      lines: [
        line({}),
        line({ line: 2, ...ME }),
        line({
          line: 3,
          rank: 3,
          pseudo: "Rapide Bison",
          outfit: { ...DEFAULT_OUTFIT, number: 31, color: "blue" },
          points: 0,
        }),
      ],
    },
    path: "/competitions/mondiaux/pentathlon",
    competition: "Mondiaux de Pékin",
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PentathlonFollow>;

export default meta;
type Story = StoryObj<typeof meta>;

const answers = (canvasElement: HTMLElement) =>
  within(within(canvasElement).getByRole("list", { name: "Tes cinq réponses" })).getAllByRole(
    "listitem",
  );

/** During the championship: the points won so far, and where each question stands. */
export const During: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("4 questions encore en jeu")).toBeVisible();
    const rows = answers(canvasElement);
    await expect(rows[0]).toHaveTextContent("3 pour l'instant");
    await expect(rows[1]).toHaveTextContent("États-UnisEn tête pour l'instant");
    await expect(rows[2]).toHaveTextContent("Encore en jeu");
    await expect(rows[3]).toHaveTextContent("En tête à égalité pour l'instant");
    await expect(rows[4]).toHaveTextContent("Juste");
    await expect(canvas.getByText("provisoire")).toBeVisible();
    await expect(canvas.getByText("Toi").closest("li")).toHaveAttribute("aria-current", "true");
    await expect(canvas.getByRole("link", { name: "Voir le classement" })).toHaveAttribute(
      "href",
      "/competitions/mondiaux/pentathlon/classement",
    );
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** Others are in front: who, or how many on a tie. */
export const Behind: Story = {
  args: {
    questions: RUNNING.map((q, i) =>
      i === 1 ? { ...q, lead: ["KEN"] } : i === 3 ? { ...q, lead: ["a2", "a3"] } : q,
    ),
  },
  play: async ({ canvasElement }) => {
    const rows = answers(canvasElement);
    await expect(rows[1]).toHaveTextContent("Kenya en tête pour l'instant");
    await expect(rows[3]).toHaveTextContent("2 à égalité en tête pour l'instant");
  },
};

/** The end: the score, the place, what was right, the podium with the player's own line. */
export const Final: Story = {
  args: {
    questions: OVER,
    final: true,
    ranking: {
      players: 940,
      lines: [
        line({ pseudo: "LaFusée_de_Charléty", points: 4800 }),
        line({ line: 2, rank: 2, points: 4600 }),
        line({ line: 3, rank: 2, pseudo: "Rapide Bison", points: 4600 }),
        line({ line: 12, rank: 12, points: 3800, ...ME }),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^3\s800 \/ 5\s000$/)).toBeVisible();
    await expect(canvas.getByText("12e sur 940 joueurs")).toBeVisible();
    const rows = answers(canvasElement);
    await expect(rows[0]).toHaveTextContent(/Tu as dit 6Résultat : 5800/);
    await expect(rows[2]).toHaveTextContent(/Tu as dit DeuxRésultat : Un seul0/);
    await expect(rows[3]).toHaveTextContent("Démo Tavi RobinsonJuste");
    await expect(canvas.getByRole("heading", { name: "Podium" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Partager mon pentathlon" })).toBeVisible();
  },
};

/** One answer missing: its result is told, without points. */
export const Incomplete: Story = {
  args: {
    ...Final.args,
    questions: OVER.map((q, i) =>
      i === 3 ? { ...q, answer: null, athlete: null, awarded: null } : q,
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(answers(canvasElement)[3]).toHaveTextContent(
      /Pas de réponseRésultat : Démo Tavi Robinson, Démo Ada Brennan0/,
    );
  },
};

/** No answer at all: no empty score, only the ranking. */
export const NotPlayed: Story = {
  args: {
    final: true,
    questions: OVER.map((q) => ({ ...q, answer: null, athlete: null, awarded: null })),
    ranking: { players: 1, lines: [line({})] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Tu n'as pas répondu à ce pentathlon.")).toBeVisible();
    await expect(canvas.queryByText(/5\s000/)).toBeNull();
    await expect(canvas.queryByRole("list", { name: "Tes cinq réponses" })).toBeNull();
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.queryByRole("link")).toBeNull();
    await expect(canvas.getByText("Agile Puma")).toBeVisible();
  },
};

/** Just locked: nothing validated yet, so no ranking. */
export const JustLocked: Story = {
  args: {
    questions: RUNNING.map((q) => ({ ...q, lead: null, rightAnswers: null, awarded: null })),
    ranking: { players: 0, lines: [] },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("5 questions encore en jeu")).toBeVisible();
    await expect(canvas.queryByRole("heading", { name: "Classement" })).toBeNull();
  },
};

/** The ranking cannot be read: the answers stay. */
export const RankingError: Story = {
  args: { ranking: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeVisible();
    await expect(answers(canvasElement)).toHaveLength(5);
  },
};

/** Long names at 320 px. */
export const LongText: Story = {
  args: {
    ...Final.args,
    people: {
      a1: { name: "Maximilienne-Alexandrine de la Rochefoucauld-Montmorency", countryCode: "FRA" },
      a2: { name: "Démo Ada Brennan", countryCode: "USA" },
    },
    questions: OVER.map((q, i) =>
      i === 3
        ? {
            ...q,
            answer: "a3",
            athlete: { name: "Un-Nom-Vraiment-Interminable-Du-Stade", countryCode: "FRA" },
            awarded: 0,
          }
        : q,
    ),
    ranking: {
      players: 12940,
      lines: [
        line({
          pseudo: "UnPseudoTrèsTrèsLong",
          outfit: { ...DEFAULT_OUTFIT, number: 999, color: "night" },
          points: 50000,
        }),
        line({ line: 10412, rank: 10412, points: 3800, ...ME }),
      ],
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
