import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import type { Announcement, CommunityMoment, Poll } from "@/domain/community";
import { leagueEvenings } from "@/domain/community";

import { CommunityFeed } from "./community-feed";

const now = new Date("2026-12-01T10:00:00Z");
const day = (iso: string) => iso.slice(0, 10);
const vote = async () => ({});

const moment = (over: Partial<CommunityMoment> & { key: string }): CommunityMoment => ({
  kind: "new_leader",
  happenedAt: "2026-11-30T21:00:00Z",
  pseudo: "Démo Foulée",
  leagueId: "a",
  leagueName: "Démos du Dimanche",
  ...over,
});
const seasonEnd = moment({
  key: "end",
  kind: "trophy",
  trophy: {
    kind: "league",
    animal: "guepard",
    podium: [
      { pseudo: "Démo Foulée", metal: "gold" },
      { pseudo: "Démo Sprint", metal: "silver" },
      { pseudo: "Démo Haie", metal: "bronze" },
    ],
  },
});
const awards = [
  moment({ key: "b1", kind: "badge", pseudo: "Démo Sprint" }),
  moment({
    key: "t1",
    kind: "trophy",
    pseudo: "Démo Haie",
    trophy: { kind: "chrono", points: 40 },
  }),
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
    evenings: leagueEvenings(
      [seasonEnd, ...awards, moment({ key: "m", leagueId: "b", leagueName: "Les copains" })],
      day,
    ),
    announcements: [episode, announcement],
    polls: [poll],
    now,
    vote,
  },
} satisfies Meta<typeof CommunityFeed>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "FrenchTrack" }));
    await expect(canvas.queryByText("Démos du Dimanche")).toBeNull();
    await expect(canvas.getByText("Épisode 42 : le bilan")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Mes ligues" }));
    await expect(canvas.getByText("Démos du Dimanche")).toBeVisible();
    await expect(canvas.queryByText("Épisode 42 : le bilan")).toBeNull();
  },
};

export const AwardsUnfolded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const summary = canvas.getByText("2 trophées et badges de la soirée");
    await userEvent.click(summary);
    await expect(canvas.getAllByText("Démo Haie", { exact: false })[0]).toBeVisible();
  },
};

export const SimpleMomentsOnly: Story = {
  args: {
    evenings: leagueEvenings([moment({ key: "m" })], day),
    announcements: [],
    polls: [],
  },
};

export const ClosedPoll: Story = {
  args: { polls: [{ ...poll, closesAt: "2026-11-20T20:00:00Z", myChoice: 0, votes: [3, 1] }] },
};

export const Empty: Story = { args: { evenings: [], announcements: [], polls: [] } };
