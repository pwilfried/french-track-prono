import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { competitionOpen, episode, NOW, poll } from "@/components/community/fixtures";

import { CommunityCard } from "./community-card";

const text = messages.community;

const meta = {
  title: "Home/CommunityCard",
  component: CommunityCard,
  args: { card: { kind: "poll", poll }, count: 7, now: NOW, vote: fn(async () => ({})) },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CommunityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An open poll first: one tap votes. « Tout voir (n) » leads to the community page. */
export const Poll: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: text.homeTitle })).toBeVisible();
    await expect(canvas.getByText(poll.question)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.seeAllCount(7) })).toHaveAttribute(
      "href",
      "/communaute",
    );
  },
};

/** Else the latest episode, with « Écouter l'épisode ». */
export const Episode: Story = {
  args: { card: { kind: "episode", announcement: episode } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(episode.title)).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Écouter l'épisode/ })).toHaveAttribute(
      "href",
      episode.link!,
    );
  },
};

/** Else the latest announcement. */
export const Announcement: Story = {
  args: { card: { kind: "announcement", announcement: competitionOpen } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(competitionOpen.title)).toBeVisible();
  },
};

/** Else the end of a league's season. */
export const SeasonEnd: Story = {
  args: {
    card: {
      kind: "season_end",
      moment: {
        key: "trophy:2026:league:L",
        kind: "trophy",
        happenedAt: "2026-11-14T21:00:00.000Z",
        pseudo: "Flèche du Nord",
        trophy: {
          kind: "league",
          animal: "guepard",
          podium: [
            { pseudo: "Flèche du Nord", metal: "gold" },
            { pseudo: "Gazelle", metal: "silver" },
            { pseudo: "Le Lièvre", metal: "bronze" },
          ],
        },
        leagueId: "l",
        leagueName: "Les amis du stade",
      },
    },
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Les amis du stade")).toBeVisible();
  },
};

/** Nothing of the kind: what will come. */
export const Empty: Story = {
  args: { card: null, count: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.empty)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.seeAll })).toBeVisible();
  },
};

/** It could not be read: the message and a retry. */
export const Error: Story = {
  args: { card: undefined, count: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toHaveTextContent(
      messages.errors.COMMUNITY_UNAVAILABLE,
    );
  },
};

/** A long title wraps at 390 px. */
export const LongText: Story = {
  args: {
    card: {
      kind: "announcement",
      announcement: {
        ...competitionOpen,
        title: "Les Championnats de France Élite d'athlétisme en salle sont ouverts aux pronos",
      },
    },
    count: 128,
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
