import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { EveningRecap } from "@/domain/ranking";

import { FriendsBlock, type FriendsChallenge, type FriendsLeague } from "./friends-block";

const text = messages.playerHome.friends;

const recap = (over: Partial<EveningRecap> = {}): EveningRecap => ({
  day: "2026-11-23",
  rank: 7,
  points: 9,
  players: 7,
  rankBefore: 6,
  passedBy: [{ pseudo: "Démo Foulée", rank: 6 }],
  above: [
    { pseudo: "Démo Direct", rank: 5, points: 17 },
    { pseudo: "Démo Foulée", rank: 6, points: 14 },
  ],
  gap: 5,
  ...over,
});

const passed: FriendsLeague = {
  id: "l1",
  name: "Les Démos du Dimanche",
  recap: recap(),
  news: { kind: "passed", pseudo: "Démo Foulée", others: 0, gap: 5, when: "yesterday" },
};

const gained: FriendsLeague = {
  id: "l2",
  name: "Le bureau",
  recap: recap({
    rank: 2,
    points: 31,
    rankBefore: 5,
    passedBy: [],
    above: [{ pseudo: "Flèche du Nord", rank: 1, points: 34 }],
    gap: 3,
  }),
  news: { kind: "gained", places: 3, when: "yesterday" },
};

const challenge: FriendsChallenge = {
  slug: "meeting-100mh-f",
  discipline: "100 m haies",
  gender: "F",
  open: false,
  points: 4,
  mine: 6,
  verdict: "won",
};

const meta = {
  title: "Home/FriendsBlock",
  component: FriendsBlock,
  args: { leagues: [passed, gained], initialId: "l1", challenge },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FriendsBlock>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Passed last night: who, the points to take back, my two neighbours ahead and me. */
export const Passed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: text.title })).toBeVisible();
    await expect(canvasElement.querySelector("[data-evening-news]")?.textContent).toBe(
      text.news.passed("Démo Foulée", 0, 5, "yesterday"),
    );
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
    const me = canvasElement.querySelector('li[aria-current="true"]')!;
    await expect(me).toHaveTextContent(text.me);
    await expect(
      canvas.getByRole("link", { name: new RegExp(text.challenge.name) }),
    ).toHaveAttribute("href", `/epreuves/${challenge.slug}`);
    await expect(canvas.getByText(/6 points contre 4, gagné/)).toBeVisible();
  },
};

/** Another league picked: its place and its evening. */
export const Gained: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByLabelText(text.pick), "l2");
    await expect(canvasElement.querySelector("[data-evening-news]")?.textContent).toBe(
      text.news.gained(3, "yesterday"),
    );
    await expect(canvas.getByRole("link", { name: text.ranking })).toHaveAttribute(
      "href",
      "/ligues/l2",
    );
  },
};

/** Alone in a league: no neighbours, an invitation. */
export const Alone: Story = {
  args: {
    leagues: [
      {
        id: "solo",
        name: "Ma ligue à moi",
        recap: recap({ rank: 1, points: 12, players: 1, passedBy: [], above: [], gap: null }),
        news: { kind: "alone" },
      },
    ],
    initialId: "solo",
    challenge: null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.news.alone)).toBeVisible();
    await expect(canvas.queryByRole("listitem")).toBeNull();
    await expect(canvas.queryByLabelText(text.pick)).toBeNull();
  },
};

/** No league: create one or join a public one. */
export const WithoutLeague: Story = {
  args: { leagues: null, initialId: null, challenge: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("link", { name: messages.playerHome.league.create }),
    ).toHaveAttribute("href", "/ligues/creer");
  },
};

/** The ranking could not be read. */
export const Error: Story = {
  args: { leagues: [], initialId: null, challenge: null },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.unavailable)).toBeVisible();
  },
};

/** Long names wrap or cut at 390 px, nothing overflows. */
export const LongText: Story = {
  args: {
    leagues: [
      {
        ...passed,
        name: "La ligue des fans de demi-fond du club de la vallée de la Loire",
        news: {
          kind: "passed",
          pseudo: "Le grand lièvre de la vallée",
          others: 2,
          gap: 120,
          when: "earlier",
        },
      },
      gained,
    ],
    challenge: { ...challenge, discipline: "3000 m steeple", open: true, verdict: null },
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
