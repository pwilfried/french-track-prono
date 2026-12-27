import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { gameMomentsView, type ShownGameMoment } from "@/domain/game-moments";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { GameMomentsSection } from "./game-moments-section";

const text = messages.community.game;
const DAY = "2027-02-14";

const moment = (
  over: Partial<ShownGameMoment> & Pick<ShownGameMoment, "key" | "kind">,
): ShownGameMoment => ({
  day: DAY,
  competitionName: "Meeting de Démo",
  competitionSlug: "demo",
  isMe: false,
  ...over,
});

const leader = moment({
  key: `new_leader:${DAY}`,
  kind: "new_leader",
  pseudo: "Agile Puma",
  outfit: { ...DEFAULT_OUTFIT, number: 7, color: "gold" },
  points: 412,
  otherPseudo: "Rapide Bison",
  otherPoints: 405,
});
const rare = moment({
  key: "rare_podium:e1",
  kind: "rare_podium",
  eventSlug: "demo-1500-h",
  discipline: "1500 m",
  gender: "M",
  finders: 12,
  predictions: 940,
});
const families = (["guepard", "chat", "ours"] as const).map((animal, i) =>
  moment({
    key: `family_leader:${animal}:${DAY}`,
    kind: "family_leader",
    animal,
    pseudo: ["Agile Puma", "Brave Héron", "Vive Loutre"][i],
    points: 120 - i,
  }),
);
const older = (n: number) =>
  moment({
    key: `new_leader:2027-02-0${n}`,
    kind: "new_leader",
    day: `2027-02-0${n}`,
    pseudo: `Joueur ${n}`,
    points: 300 - n,
  });

const meta = {
  title: "Community/GameMomentsSection",
  component: GameMomentsSection,
  args: {
    view: gameMomentsView([leader, rare, ...families]),
    today: DAY,
  },
} satisfies Meta<typeof GameMomentsSection>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An evening of a meeting: the new n° 1 on the screen, the rare podium, the families on one line. */
export const Evening: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ce soir, Meeting de Démo")).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.newLeader })).toHaveAttribute(
      "href",
      "/classement",
    );
    await expect(canvas.getByText(text.familiesChange(3))).toBeVisible();
    await expect(canvas.getByText(/Juste devant Rapide Bison/)).toBeVisible();
  },
};

/** No moment: no section at all. */
export const Empty: Story = {
  args: { view: null },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("section")).toBeNull();
  },
};

/** The reader is the new n° 1 and plays in no league. */
export const Me: Story = {
  args: { view: gameMomentsView([{ ...leader, isMe: true }]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("link", { name: text.youLeader })).toBeVisible();
    await expect(canvas.getByText(text.me)).toBeVisible();
  },
};

/** A rare podium leads, with long pseudos; the reader found it. */
export const LongText: Story = {
  args: {
    view: gameMomentsView([
      { ...rare, isMe: true },
      moment({
        key: `family_leader:kangourou:${DAY}`,
        kind: "family_leader",
        animal: "kangourou",
        pseudo: "LaFusée_de_Charléty_qui_ne_s_arrête_jamais",
        points: 2184,
      }),
    ]),
    today: "2027-02-20",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Dimanche 14 février, Meeting de Démo$/)).toBeVisible();
    await expect(canvas.getByText(text.youFound)).toBeVisible();
  },
};

/** Past evenings: three lines first, « Voir plus » opens the rest. */
export const SeeMore: Story = {
  args: { view: gameMomentsView([leader, older(1), older(2), older(3), older(4), older(5)]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(text.leaderLine("Joueur 1"))).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: text.seeMore }));
    await expect(canvas.getByText(text.leaderLine("Joueur 1"))).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.seeMore })).toBeNull();
  },
};

const seasonPodium: ShownGameMoment = {
  key: "season_podium:2026",
  kind: "season_podium",
  day: "2026-09-30",
  season: 2026,
  isMe: false,
  podium: [
    {
      pseudo: "Agile Puma",
      outfit: { ...DEFAULT_OUTFIT, number: 7, color: "gold" },
      points: 2184,
      rank: 1,
      isMe: false,
    },
    {
      pseudo: "LaFusée_de_Charléty",
      outfit: { ...DEFAULT_OUTFIT, number: 1048, color: "red" },
      points: 2170,
      rank: 2,
      isMe: false,
    },
    {
      pseudo: "Rapide Bison",
      outfit: { ...DEFAULT_OUTFIT, number: 31, color: "blue" },
      points: 2098,
      rank: 3,
      isMe: false,
    },
  ],
};
const seasonClub: ShownGameMoment = {
  key: "season_club:2026",
  kind: "season_club",
  day: "2026-09-30",
  season: 2026,
  isMe: false,
  clubName: "Démo Club du jeudi",
  points: 61.5,
};

/** The end of the season: its podium on the screen, the club of the season below. */
export const EndOfSeason: Story = {
  args: { view: gameMomentsView([seasonPodium, seasonClub]), today: "2026-10-02" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^Mercredi 30 septembre, fin de la saison$/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.seasonPodium("2025-26") })).toHaveAttribute(
      "href",
      "/classement?vue=general&saison=2026",
    );
    await expect(canvas.getByText("Agile Puma")).toBeVisible();
    await expect(canvas.getByText(text.seasonClubLine("Démo Club du jeudi"))).toBeVisible();
  },
};

/** The reader is on the podium of the season. */
export const OnSeasonPodium: Story = {
  args: {
    view: gameMomentsView([
      {
        ...seasonPodium,
        isMe: true,
        podium: seasonPodium.podium?.map((s, i) => (i === 1 ? { ...s, isMe: true } : s)),
      },
    ]),
    today: "2026-10-02",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.youOnPodium)).toBeVisible();
    await expect(canvas.getByText(text.me)).toBeVisible();
  },
};
