import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { DEFAULT_OUTFIT, type Outfit } from "@/domain/outfit";
import { rankPlayers } from "@/domain/ranking";

import { Leaderboard, type LeaderboardRow } from "./leaderboard";

// Invented players.
const players = rankPlayers([
  { userId: "1", pseudo: "Démo Gazelle", points: 58, perfectPodiums: 2, winnersFound: 4 },
  { userId: "2", pseudo: "Foulée_Bleue", points: 41, perfectPodiums: 1, winnersFound: 3 },
  { userId: "3", pseudo: "Démo Haie", points: 35, perfectPodiums: 0, winnersFound: 3 },
  { userId: "4", pseudo: "Démo Relais", points: 35, perfectPodiums: 0, winnersFound: 3 },
  { userId: "5", pseudo: "Démo Javelot", points: 9, perfectPodiums: 0, winnersFound: 0 },
  { userId: "6", pseudo: "Démo Sprint", points: 0, perfectPodiums: 0, winnersFound: 0 },
]);
const outfits: Outfit[] = [
  { ...DEFAULT_OUTFIT, number: 7, color: "blue" },
  { ...DEFAULT_OUTFIT, number: 42, color: "red" },
  { ...DEFAULT_OUTFIT, number: 110, color: "gold" },
  { ...DEFAULT_OUTFIT, number: 4, color: "green" },
  { ...DEFAULT_OUTFIT, number: 999, color: "white" },
  { ...DEFAULT_OUTFIT, number: 0, color: "night" },
];
const rows: LeaderboardRow[] = players.map((p) => ({
  ...p,
  outfit: outfits[Number(p.userId) - 1]!,
}));

const meta = {
  title: "Leaderboard/Leaderboard",
  component: Leaderboard,
  args: { rows, meId: "2", retryHref: "/classement" },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Leaderboard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Me highlighted, a tie for third, a player without points (#706: one « 0 », no sentence). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    await expect(items).toHaveLength(6);
    await expect(items[1]).toHaveAttribute("aria-current", "true");
    await expect(items[1]).toHaveTextContent("Toi, 1 podium parfait");
    await expect(items[2]).toHaveTextContent("3e");
    await expect(items[3]).toHaveTextContent("3e");
    await expect(canvas.getAllByText("ex æquo")).toHaveLength(2);
    // Said once, in the points column under its header (#706).
    await expect(canvas.getByText("Pts")).toBeInTheDocument();
    await expect(items[5]).toHaveTextContent("0 point");
    await expect(items[5]).not.toHaveTextContent("Pas encore de points");
  },
};

/** Places won and lost since yesterday (arrow up green, arrow down red, 0 same place); no streak badge (#489). */
export const WithChanges: Story = {
  args: {
    rows: rows.map((r, i) => ({ ...r, change: [2, -1, 0, 1, null, -3][i] ?? null })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    await expect(canvas.getByText("gagne 2 places")).toBeInTheDocument();
    await expect(canvas.getByText("perd 1 place")).toBeInTheDocument();
    await expect(items[0]).toHaveTextContent("2");
    await expect(items[2]).toHaveTextContent("0");
    await expect(items[4]).not.toHaveTextContent(/[▲▼=]/);
    await expect(canvasElement).not.toHaveTextContent("🔥");
  },
};

// 30 invented players, for a page of a long ranking (#1854).
const many: (LeaderboardRow & { line: number })[] = rankPlayers(
  Array.from({ length: 30 }, (_, i) => ({
    userId: `p${i + 1}`,
    pseudo: `Démo ${i + 1}`,
    points: 120 - i * 3,
    perfectPodiums: 0,
    winnersFound: 0,
  })),
).map((p, i) => ({ ...p, outfit: outfits[i % outfits.length]!, line: i + 1 }));

/** A page of a long ranking: the first ten, « N joueurs », then me and two neighbours on each side. */
export const APage: Story = {
  args: { rows: [...many.slice(0, 10), ...many.slice(17, 22)], total: 30, meId: "p20" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    await expect(items).toHaveLength(15);
    await expect(items[12]).toHaveAttribute("aria-current", "true");
    await expect(items[12]).toHaveAttribute("id", "moi");
    await expect(canvas.getByText("7 joueurs")).toBeInTheDocument();
    await expect(canvas.queryByText("Démo 15")).toBeNull();
  },
};

/** After the podium: the list starts at the 4th; the last of a league carries the lantern. */
export const AfterPodium: Story = {
  args: { rows: many.slice(0, 6), skip: 3, lantern: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    // The 4th, 5th and 6th.
    await expect(items).toHaveLength(3);
    await expect(items[0]).toHaveTextContent("4");
    await expect(items[2]).toHaveTextContent("Lanterne rouge");
    await expect(items[0]).not.toHaveTextContent("Lanterne");
  },
};

/** Touching a pseudo opens the player's card under the row (#342). */
export const OpensPlayerCard: Story = {
  args: {
    rows: rows.map((r) => ({ ...r, club: r.userId === "1" ? "Foulées de Fictiville" : null })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const name = canvas.getByRole("button", { name: "Voir la fiche de Démo Gazelle" });
    await expect(name).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(name);
    await expect(name).toHaveAttribute("aria-expanded", "true");
    const card = canvas.getByRole("region", { name: "Fiche de Démo Gazelle" });
    await expect(card).toHaveTextContent("Foulées de Fictiville");
    await expect(card).toHaveTextContent("1er sur 6 joueurs");
    await userEvent.click(name);
    await expect(canvas.queryByRole("region")).toBeNull();
  },
};

/** Equal players share the place and the next place is skipped. */
export const Ties: Story = {
  args: {
    rows: rankPlayers([
      { userId: "a", pseudo: "Ana", points: 10, perfectPodiums: 0, winnersFound: 1 },
      { userId: "b", pseudo: "Bob", points: 10, perfectPodiums: 0, winnersFound: 1 },
      { userId: "c", pseudo: "Cleo", points: 4, perfectPodiums: 0, winnersFound: 0 },
    ]).map((p, i) => ({ ...p, outfit: outfits[i]! })),
    meId: undefined,
  },
  play: async ({ canvasElement }) => {
    const items = within(canvasElement).getAllByRole("listitem");
    await expect(items.map((i) => i.querySelector("span")?.textContent?.slice(0, 3))).toEqual([
      "1er",
      "1er",
      "3e3",
    ]);
  },
};

/** A very long pseudo wraps instead of pushing the points out. */
export const LongPseudo: Story = {
  args: {
    rows: [
      {
        userId: "x",
        pseudo: "Maximilienne-Augustine_du_Stade_de_France_Saint-Denis",
        points: 22,
        perfectPodiums: 0,
        winnersFound: 2,
        rank: 1,
        outfit: { ...DEFAULT_OUTFIT, number: 999, color: "white" },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const item = within(canvasElement).getByRole("listitem");
    await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
    await expect(item).toHaveTextContent("22");
  },
};

/** Nothing scored yet. */
export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Pas encore de classement/)).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: { status: "loading" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveAccessibleName(
      "Chargement du classement…",
    );
  },
};

export const Error: Story = {
  args: { status: "error" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent("classement");
  },
};

/** A league member gone keeps their place, greyed, with the reason, and a note under the list (#1202). */
export const WithMembersGone: Story = {
  args: {
    rows: rows.map((r) =>
      r.userId === "3"
        ? { ...r, departure: "left" as const }
        : r.userId === "5"
          ? { ...r, departure: "removed" as const }
          : r,
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const items = canvas.getAllByRole("listitem");
    await expect(items[2]).toHaveTextContent("a quitté la ligue, points gardés");
    await expect(items[4]).toHaveTextContent("retiré de la ligue, points gardés");
    await expect(canvas.getByText(/Un membre parti garde sa place/)).toBeVisible();
  },
};
