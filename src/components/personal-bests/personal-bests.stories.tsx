import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { personalBestGroups, personalBests, type PbFinal } from "@/domain/personal-best";

import { PersonalBestBanner } from "./personal-best-banner";
import { PersonalBestDetail } from "./personal-best-detail";
import { PersonalBestList } from "./personal-best-list";

/** Invented finals: places and points made up. */
let id = 0;
const final = (
  discipline: string,
  family: PbFinal["family"],
  day: string,
  place: string,
  points: number,
): PbFinal => ({
  eventId: `f${++id}`,
  discipline,
  family,
  startsAt: `${day}T19:00:00.000Z`,
  competitionEndsOn: day,
  place,
  points,
});

const FINALS = [
  final("60 m", "sprint", "2026-12-12", "Lisbonne", 14),
  final("100 m", "sprint", "2026-07-10", "Monaco", 11),
  final("1500 m", "middle", "2026-05-31", "Rabat", 8),
  final("1500 m", "middle", "2026-12-22", "Liévin", 12),
  final("3000 m steeple", "middle", "2026-05-31", "Rabat", 4),
  final("Saut à la perche", "vertical_jumps", "2026-07-10", "Monaco", 9),
  final("110 m haies", "hurdles", "2026-08-27", "Zurich", 7),
  final("Lancer du disque", "throws", "2026-09-04", "Bruxelles", 5),
  final("Relais 4x100 m", "relay", "2026-08-13", "Birmingham", 3),
];

const meta = {
  title: "Personal bests/PersonalBestList",
  component: PersonalBestList,
  args: { groups: personalBestGroups(personalBests(FINALS)) },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PersonalBestList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** « Mes PB »: three families at once, the new 1500 m PB tagged, the others behind a button. */
export const Several: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Sprint" })).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: /^1500 m, PB 12\spts, nouveau PB$/ }),
    ).toHaveAttribute("href", "/profil/pb/discipline?nom=1500+m");
    await expect(canvas.queryByRole("heading", { name: "Lancers" })).not.toBeVisible();
    await userEvent.click(canvas.getByText("Voir les 3 autres familles"));
    await expect(canvas.getByRole("heading", { name: "Lancers" })).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "Relais et autres" })).toBeVisible();
  },
};

/** Before the first final: what makes a PB and the way to predict. */
export const Empty: Story = {
  args: { groups: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/Ton premier score dans une discipline/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Pronostiquer" })).toBeVisible();
  },
};

/** A long place and a long discipline wrap inside 390 px. */
export const LongText: Story = {
  args: {
    groups: personalBestGroups(
      personalBests([
        final(
          "Relais mixte 4x400 m des championnats",
          "relay",
          "2026-08-13",
          "Saint-Pierre-des-Corps-sur-Loire-et-Cher",
          28,
        ),
      ]),
    ),
  },
};

/** The page of one discipline: PB in gold, SB, then the finals cut after seven. */
export const Detail: StoryObj<typeof PersonalBestDetail> = {
  render: (args) => <PersonalBestDetail {...args} />,
  args: {
    pb: 12,
    sb: 12,
    season: "2026-27",
    shown: 7,
    moreHref: { pathname: "/profil/pb/discipline", query: { nom: "1500 m", plus: "14" } },
    finals: [12, 3, 7, 2, 6, 8, 1, 5, 4]
      // Latest first: September, then back to January.
      .map((points, i) => final("1500 m", "middle", `2026-0${9 - i}-10`, `Ville ${i + 1}`, points)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("listitem")).toHaveLength(7);
    await expect(canvas.getByRole("link", { name: "Voir plus" })).toBeVisible();
    await expect(
      canvas.getByText("Points du classement général, sans les jokers de ligue."),
    ).toBeVisible();
  },
};

/** No final of the discipline this season: no SB, a sentence instead of a dash. */
export const DetailNoSeasonBest: StoryObj<typeof PersonalBestDetail> = {
  render: (args) => <PersonalBestDetail {...args} />,
  args: {
    pb: 9,
    sb: null,
    season: "2026-27",
    shown: 7,
    moreHref: { pathname: "/profil/pb/discipline", query: { nom: "Perche", plus: "14" } },
    finals: [final("Perche", "vertical_jumps", "2026-07-10", "Monaco", 9)],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Pas encore de finale cette saison.")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Voir plus" })).toBeNull();
  },
};

/** « PB ! » on the result of a final. */
export const Beaten: StoryObj<typeof PersonalBestBanner> = {
  render: (args) => <PersonalBestBanner {...args} />,
  args: {
    points: 12,
    gain: 4,
    previous: { place: "Rabat", startsAt: "2026-05-31T19:00:00.000Z" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^12\spts, PB !$/)).toBeVisible();
    await expect(canvas.getByText(/^4\spts de mieux qu'à Rabat le 31 mai\.$/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir mes PB" })).toHaveAttribute(
      "href",
      "/profil/pb",
    );
  },
};
