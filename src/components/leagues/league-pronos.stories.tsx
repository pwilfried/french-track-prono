import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { LeaguePronos, type PronoFinal } from "./league-pronos";

const text = messages.leagues.pronos;
const card = messages.predictCard;
const now = new Date("2026-09-12T16:00:00Z");

const final = (id: string, name: string, minutes: number, extra: Partial<PronoFinal> = {}) => {
  const at = new Date(now.getTime() + minutes * 60_000).toISOString();
  return {
    id,
    slug: id,
    name,
    family: "sprint",
    competition: "Lisbonne",
    startsAt: at,
    lockAt: at,
    podium: null,
    ...extra,
  } satisfies PronoFinal;
};

const first = [
  final("f-200m", "200 m femmes", 134),
  final("m-long", "Longueur hommes", 159, {
    family: "horizontal_jumps",
    podium: ["Okafor", "Lindqvist", "Barret"],
    leagues: { others: 2, joker: "Double" },
  }),
];
const live = [
  final("f-1500", "1500 m femmes", -20, { podium: ["Duval", "Kiprop", "Moreau"] }),
  final("m-1500", "1500 m hommes", -10),
];
const finished = [
  final("f-pole", "Saut à la perche femmes", -1440, { winner: "Solène Marchal", points: 8 }),
  final("m-jav", "Javelot hommes", -1500, { winner: "Jonas Lehtonen", points: 0 }),
];

const meta = {
  title: "Leagues/LeaguePronos",
  component: LeaguePronos,
  args: {
    leagueId: "l1",
    now,
    picker: <p>{text.now}</p>,
    first,
    rest: [],
    live,
    finished,
  },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeaguePronos>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One final to do, one done, two under way, two finished (folded). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: text.toPredict })).toBeVisible();
    await expect(canvas.getByRole("link", { name: card.makePodium })).toHaveAttribute(
      "href",
      "/epreuves/f-200m?ligue=l1",
    );
    await expect(canvas.getByText(text.myPodium("Duval, Kiprop, Moreau"))).toBeVisible();
    await expect(canvas.getByText(text.noPodium)).toBeVisible();
    // « Terminées » opens on a touch, with the points of each final.
    await expect(canvas.getByText(text.winner("Solène Marchal"))).not.toBeVisible();
    await userEvent.click(canvas.getByText(text.finished(2)));
    await expect(canvas.getByText(text.gainLabel(8))).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /Javelot hommes/ })).toHaveAttribute(
      "href",
      "/ligues/l1/epreuves/m-jav",
    );
  },
};

/** A busy league: five cards tonight, then « Voir les 24 autres finales », by competition. */
export const ManyFinals: Story = {
  args: {
    first: Array.from({ length: 5 }, (_, i) => final(`t-${i}`, `Finale ${i + 1}`, 60 + i * 10)),
    rest: [
      {
        competition: "Lisbonne",
        events: Array.from({ length: 4 }, (_, i) =>
          final(`l-${i}`, `Finale de demain ${i + 1}`, 1500 + i * 10),
        ),
      },
      {
        competition: "Rome",
        events: Array.from({ length: 20 }, (_, i) =>
          final(`r-${i}`, `Finale de Rome ${i + 1}`, 10_000 + i * 10, { competition: "Rome" }),
        ),
      },
    ],
    live: [],
    finished: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The folded finals are in the page but not shown: only tonight's five are.
    const shown = canvas
      .getAllByRole("link", { name: card.makePodium })
      .filter((link) => link.checkVisibility());
    await expect(shown).toHaveLength(5);
    await userEvent.click(canvas.getByText(text.seeMore(24)));
    await expect(canvas.getByRole("region", { name: "Rome" })).toBeVisible();
  },
};

/** A cancelled final (#2302): why, « annulée », and the page of the event, which has no result. */
export const Cancelled: Story = {
  args: {
    finished: [
      final("m-pole", "Saut à la perche hommes", -60, {
        cancellation: { reason: "weather", note: null },
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText(text.finished(1)));
    await expect(canvas.getByText(messages.cancellation.label)).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Saut à la perche hommes/ })).toHaveAttribute(
      "href",
      "/epreuves/m-pole?ligue=l1",
    );
  },
};

/** Nothing to predict, nothing played: the tab says so. */
export const Empty: Story = {
  args: { first: [], live: [], finished: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.toPredictEmpty)).toBeVisible();
  },
};

/** Long names at 320 px. */
export const LongText: Story = {
  args: {
    first: [
      final("long", "3000 m steeple-chase hommes, finale des championnats d'Europe", 30, {
        competition: "Championnats d'Europe d'athlétisme",
      }),
    ],
    live: [
      final("long-live", "Heptathlon femmes, 800 m de clôture", -5, {
        podium: ["Katarina Johnson-Thompson", "Nafissatou Thiam", null],
      }),
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
