import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { LeagueRows, LeagueSheetContent, type LeagueSheetView } from "./league-rows";

const sheet: LeagueSheetView = {
  favourite: { name: "Démo Portal", count: 2, total: 4, right: true },
  perfect: { count: 1, total: 4 },
  lines: [
    {
      key: "1",
      rank: 1,
      pseudo: "Démo Direct",
      mine: false,
      points: 30,
      picks: [
        { name: "Portal", hit: "exact" },
        { name: "Tamaro", hit: "exact" },
        { name: "Harrow", hit: "exact" },
      ],
    },
    {
      key: "2",
      rank: 2,
      pseudo: "Moi",
      mine: true,
      points: 15,
      picks: [
        { name: "Harrow", hit: "misplaced" },
        { name: "Tamaro", hit: "exact" },
        { name: "Portal", hit: "misplaced" },
      ],
    },
    {
      key: "3",
      rank: 3,
      pseudo: "Démo Sprint au pseudo vraiment très long",
      mine: false,
      points: 0,
      picks: [
        { name: "Okoro", hit: "missed" },
        { name: "Lenz", hit: "missed" },
        { name: "Ruiz", hit: "missed" },
      ],
    },
  ],
};

const meta = {
  title: "FinalResult/LeagueRows",
  component: LeagueRows,
  args: {
    rows: [
      {
        id: "l1",
        name: "Les Démos du Dimanche",
        rank: 2,
        count: 7,
        best: { pseudo: "Démo Direct", points: 30 },
        mineBest: false,
      },
      {
        id: "l2",
        name: "Démo Club du jeudi",
        rank: 1,
        count: 2,
        best: { pseudo: "Moi", points: 15 },
        mineBest: true,
      },
      {
        id: "l3",
        name: "Démo Solo",
        rank: 1,
        count: 1,
        best: { pseudo: "Moi", points: 15 },
        mineBest: true,
      },
      {
        id: null,
        name: "Tous les joueurs",
        rank: 4,
        count: 4,
        best: { pseudo: "Démo Direct", points: 30 },
        mineBest: false,
      },
    ],
    load: async (): Promise<LeagueSheetView | "error"> => sheet,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-night p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueRows>;

export default meta;
type Story = StoryObj<typeof meta>;

/** 1st, in the middle, alone; a league opens its sheet, « Tous les joueurs » does not. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The league and all the players tell their best prediction.
    await expect(canvas.getAllByText("Meilleur prono : Démo Direct, +30 pts")).toHaveLength(2);
    await expect(canvas.getByText("Tu as le meilleur prono de la ligue")).toBeVisible();
    await expect(canvas.getByText("Tu es le seul prono de la ligue")).toBeVisible();
    await expect(canvas.getAllByRole("button")).toHaveLength(3);
    const row = canvas.getByRole("button", { name: /^Les Démos du Dimanche : 2e sur 7/ });
    await expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(row);
    const dialog = within(canvasElement.ownerDocument.body).getByRole("dialog");
    await expect(await within(dialog).findByText("Démo Portal 1er")).toBeVisible();
    await expect(within(dialog).getByText("Toi")).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Fermer" }));
    await expect(canvasElement.ownerDocument.querySelector("dialog[open]")).toBeNull();
  },
};

/** The sheet cannot be read: it says so. */
export const SheetError: Story = {
  args: { load: async () => "error" as const },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /^Les Démos du Dimanche/ }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByRole("alert")).toBeVisible();
  },
};

/** While the sheet is read. */
export const SheetLoading: Story = {
  args: { load: () => new Promise(() => {}) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Démo Club/ }));
    const body = within(canvasElement.ownerDocument.body);
    await expect(body.getByRole("status")).toHaveTextContent("Chargement des pronos…");
  },
};

/** The sheet of a league with a favourite for the first place. */
export const SheetFavourite: Story = {
  render: () => (
    <div className="bg-game-night p-4 text-game-ink">
      <LeagueSheetContent sheet={sheet} />
    </div>
  ),
};

/** Long names and a long nickname at 320 px: picks wrap, points stay on their column. */
export const SheetLongNames: Story = {
  render: () => (
    <div className="w-[320px] bg-game-night p-4 text-game-ink">
      <LeagueSheetContent
        sheet={{
          ...sheet,
          lines: [
            {
              key: "1",
              rank: 1,
              pseudo: "Démo Sprint au pseudo vraiment très très long",
              mine: false,
              points: 50,
              picks: [
                { name: "Melissa Jefferson-Wooden", hit: "exact" },
                { name: "Leyanis Perez Hernandez", hit: "exact" },
                { name: "Sha'Carri Richardson-Jefferson", hit: "exact" },
              ],
            },
          ],
        }}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const item = within(canvasElement).getAllByRole("listitem")[0];
    await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth);
  },
};

/** The first place shared: no favourite. */
export const SheetShared: Story = {
  render: () => (
    <div className="bg-game-night p-4 text-game-ink">
      <LeagueSheetContent sheet={{ ...sheet, favourite: null }} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Partagés")).toBeVisible();
  },
};
