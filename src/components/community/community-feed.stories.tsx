import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { Announcement, LeagueNews, Poll } from "@/domain/community";

import { messages } from "@/app/messages.fr";

import { CommunityFeed } from "./community-feed";

const now = new Date("2026-12-01T10:00:00Z");
const vote = async () => ({});

const leagueNews: LeagueNews[] = [
  { leagueId: "a", leagueName: "Démos du Dimanche", count: 3, at: "2026-12-01T08:00:00Z" },
  { leagueId: "b", leagueName: "Les copains", count: 1, at: "2026-12-01T07:00:00Z" },
];
const poll: Poll = {
  id: "p1",
  question: "Qui gagne le 100 m ?",
  options: ["Alpha", "Bravo"],
  closesAt: "2026-12-05T20:00:00Z",
  myChoice: null,
  votes: null,
};
const episode: Announcement = {
  id: "e1",
  kind: "episode",
  title: "Épisode 42 : le bilan",
  subtitle: null,
  link: "https://example.test/ep42",
  publishedAt: "2026-11-30T08:00:00Z",
};
const announcement: Announcement = {
  id: "a1",
  kind: "schedule",
  title: "Le programme est publié",
  subtitle: null,
  link: null,
  publishedAt: "2026-11-29T08:00:00Z",
};

const meta = {
  title: "Community/CommunityFeed",
  component: CommunityFeed,
  args: {
    leagueNews,
    announcements: [episode, announcement],
    polls: [poll],
    now,
    vote,
  },
} satisfies Meta<typeof CommunityFeed>;
export default meta;
type Story = StoryObj<typeof meta>;

/** An open poll first, then one line per league with news, then FrenchTrack; no filter. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Ligues" })).toBeNull();
    await expect(canvas.getByText("Démos du Dimanche")).toBeVisible();
    await expect(canvas.getByText("3 nouveautés")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Les copains : 1 nouveauté/ })).toHaveAttribute(
      "href",
      "/ligues/b?onglet=fil",
    );
    await expect(canvas.getByText("Épisode 42 : le bilan")).toBeVisible();
  },
};

/** Four leagues moved: three lines, then « Voir mes ligues ». */
export const ManyLeagues: Story = {
  args: {
    leagueNews: [
      ...leagueNews,
      { leagueId: "c", leagueName: "Troisième", count: 1, at: "2026-12-01T06:00:00Z" },
      { leagueId: "d", leagueName: "Quatrième", count: 1, at: "2026-12-01T05:00:00Z" },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(/Quatrième/)).toBeNull();
    await expect(canvas.getByRole("link", { name: "Voir mes ligues" })).toBeVisible();
  },
};

/** A long league name wraps at 390 px. */
export const LongLeagueName: Story = {
  args: {
    leagueNews: [
      {
        leagueId: "a",
        leagueName: "Les Pointes Dorées du Dimanche Soir de la Section Athlétisme du Quartier",
        count: 12,
        at: "2026-12-01T08:00:00Z",
      },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** No league, or nothing new: no « Dans tes ligues » section, no empty block. */
export const NoLeagueNews: Story = {
  args: { leagueNews: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(messages.community.feed.leaguesTitle)).toBeNull();
    await expect(canvas.getByText("Épisode 42 : le bilan")).toBeVisible();
  },
};

export const ClosedPoll: Story = {
  args: { polls: [{ ...poll, closesAt: "2026-11-20T20:00:00Z", myChoice: 0, votes: [3, 1] }] },
};

export const Empty: Story = { args: { leagueNews: [], announcements: [], polls: [] } };
