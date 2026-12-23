import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import type { DisciplineSheetView } from "@/application/discipline-sheets";
import { diagramOf } from "@/domain/discipline-sheet";
import { keepUnits } from "@/domain/event-label";
import type { EventGender } from "@/domain/event";

import { DisciplineDiagram } from "./discipline-diagram";
import { DisciplineSheetButton, DisciplineSheetContent } from "./discipline-sheet";

// Invented athletes and records (#1352): the real records come from the base, with their date.
const hundred: DisciplineSheetView = {
  discipline: "100 m",
  gender: "F",
  description:
    "Une ligne droite de 100 mètres, sans virage. Les meilleures la courent en 10 à 11 secondes, et un seul faux départ suffit pour être éliminée.",
  tip: "Le podium se joue souvent en quelques centièmes. Prends les trois meilleurs temps de la saison et ne passe pas des heures sur l'ordre.",
  records: [
    {
      scope: "world",
      mark: "10.49",
      holder: "Une Recordwoman (USA)",
      year: 1988,
      updatedOn: "2026-12-22",
    },
    {
      scope: "france",
      mark: "10.73",
      holder: "Une Française",
      year: 1998,
      updatedOn: "2026-12-22",
    },
  ],
  favourites: [
    {
      athleteId: "a",
      slug: "a",
      name: "Lina Moreau",
      countryCode: "FRA",
      mark: "10.96",
      odds: null,
    },
    {
      athleteId: "b",
      slug: "b",
      name: "Abena Mensah",
      countryCode: "GHA",
      mark: "10.99",
      odds: null,
    },
    {
      athleteId: "c",
      slug: "c",
      name: "Talia Brooks",
      countryCode: "USA",
      mark: "11.02",
      odds: null,
    },
  ],
};

const meta = {
  title: "Events/DisciplineSheet",
  component: DisciplineSheetContent,
  args: { discipline: "100 m", gender: "F", state: hundred },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-card p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DisciplineSheetContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The 100 m women: drawing, what it is, the records, the tip, the favourites. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("img", { name: `Schéma : ${keepUnits("100 m femmes")}` }),
    ).toBeVisible();
    await expect(canvas.getByText("Record du monde")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Mon conseil de prono" })).toBeVisible();
    await expect(
      canvas.getByRole("heading", { name: "Les favorites de cette finale" }),
    ).toBeVisible();
  },
};

/** Nothing written yet: only the drawing, no empty section. */
export const Empty: Story = {
  args: {
    discipline: "400 m haies",
    gender: "M",
    state: {
      discipline: "400 m haies",
      gender: "M",
      description: null,
      tip: null,
      records: [],
      favourites: [],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("img", { name: `Schéma : ${keepUnits("400 m haies hommes")}` }),
    ).toBeVisible();
    await expect(canvas.queryByRole("heading")).toBeNull();
    await expect(canvas.queryByText("Record du monde")).toBeNull();
  },
};

/** A discipline added later, without drawing nor text: one line, nothing else. */
export const NoSheet: Story = {
  args: { discipline: "Course en sac", gender: "X", state: null },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByText("Pas encore de fiche pour cette discipline."),
    ).toBeVisible();
  },
};

/** While the texts are read, the drawing is already there. */
export const Loading: Story = {
  args: { state: "loading" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveTextContent("Chargement");
  },
};

/** The sheet cannot be read: a message and « Réessayer ». */
export const Failed: Story = {
  args: { state: "error", onRetry: () => {} },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("La fiche n'a pas pu être chargée.");
    await expect(canvas.getByRole("button", { name: "Réessayer" })).toBeVisible();
  },
};

/** The longest texts the base allows, a long name and odds: nothing overflows at 390 px. */
export const LongText: Story = {
  args: {
    discipline: "Relais mixte 4x400 m",
    gender: "X",
    state: {
      ...hundred,
      discipline: "Relais mixte 4x400 m",
      gender: "X",
      description: "Deux hommes et deux femmes font chacun un tour de piste. ".repeat(7).trim(),
      tip: "Fie-toi au niveau de l'équipe entière, pas au classement à mi-course. "
        .repeat(4)
        .trim(),
      records: [
        {
          scope: "world",
          mark: "3:07.41",
          holder: "Une équipe nationale au nom très long qui ne tient pas sur une ligne (USA)",
          year: 2026,
          updatedOn: "2026-12-22",
        },
      ],
      favourites: hundred.favourites.map((f, i) => ({
        ...f,
        name: `${f.name} et une équipe au nom très long ${i}`,
        odds: 1.8 + i,
      })),
    },
  },
};

/** The button opens the sheet over the page; Escape closes it. */
export const OpensAndCloses: StoryObj<typeof DisciplineSheetButton> = {
  render: () => (
    <DisciplineSheetButton
      discipline="100 m"
      gender="F"
      family="sprint"
      load={async () => hundred}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: `C'est quoi ? ${keepUnits("100 m femmes")}` }),
    );
    const dialog = await within(document.body).findByRole("dialog", {
      name: keepUnits("100 m femmes"),
    });
    await expect(await within(dialog).findByText("Une Française, 1998")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(within(document.body).queryByRole("dialog")).toBeNull());
    await expect(
      canvas.getByRole("button", { name: `C'est quoi ? ${keepUnits("100 m femmes")}` }),
    ).toHaveFocus();
  },
};

const GALLERY: [string, EventGender][] = [
  ["100 m", "F"],
  ["110 m haies", "M"],
  ["60 m haies", "F"],
  ["200 m", "M"],
  ["400 m", "F"],
  ["400 m haies", "M"],
  ["1500 m", "F"],
  ["Mile", "M"],
  ["3000 m steeple", "M"],
  ["Relais 4x100 m", "F"],
  ["Relais mixte 4x400 m", "X"],
  ["Saut en longueur", "F"],
  ["Triple saut", "M"],
  ["Saut en hauteur", "F"],
  ["Saut à la perche", "M"],
  ["Lancer du poids", "F"],
  ["Lancer du marteau", "M"],
  ["Javelot", "F"],
  ["Marathon", "M"],
  ["Heptathlon", "M"],
  ["Décathlon", "M"],
];

/** The 18 kinds of drawing (#1352), as validated by Prince on 22 Dec 2026. */
export const Drawings: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      {GALLERY.map(([name, gender]) => {
        const diagram = diagramOf(name, gender);
        return diagram ? (
          <DisciplineDiagram key={name} diagram={diagram} label={`${name} ${gender}`} />
        ) : null;
      })}
    </div>
  ),
};
