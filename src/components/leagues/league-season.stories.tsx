import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { ClosedBanner, FinalPodium, NewSeasonCard, SeasonPicker } from "./league-season";

const text = messages.leagues.seasons;

const meta = {
  title: "Leagues/Season",
  decorators: [
    (Story) => (
      <div className="flex max-w-[390px] flex-col gap-4 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rows = [
  { userId: "a", pseudo: "Awa", points: 210, rank: 1 },
  { userId: "b", pseudo: "Boris", points: 180, rank: 2 },
  { userId: "c", pseudo: "Camille", points: 145, rank: 3 },
];

/** A league of one season shows no picker. */
export const OneSeason: Story = {
  render: () => (
    <SeasonPicker seasons={[{ name: "2026-27", href: "#", active: true, state: "current" }]} />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
  },
};

/** Two seasons: the current first, chips of at least 44 px. */
export const TwoSeasons: Story = {
  render: () => (
    <SeasonPicker
      seasons={[
        { name: "2026-27", href: "#a", active: false, state: "current" },
        { name: "2025-26", href: "#b", active: true, state: "finished" },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByRole("link", { name: text.chip("2025-26", "finished") });
    await expect(chip).toHaveAttribute("aria-current", "page");
    await expect(chip.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

/** A league closed, seen by a member in the ranking. */
export const ClosedMember: Story = {
  render: () => (
    <>
      <ClosedBanner mine={{ rank: 3, points: 145 }} />
      <FinalPodium season="2026-27" rows={rows} />
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.closedBanner)).toBeVisible();
    await expect(canvas.getByText("Camille")).toBeVisible();
  },
};

/** A league closed, seen by someone not in the ranking. */
export const ClosedNoPlace: Story = {
  render: () => <ClosedBanner mine={null} />,
};

/** The season is over and no competition of the next one: the creator adds one. */
export const SeasonFinishedOwner: Story = {
  render: () => (
    <NewSeasonCard nextSeason="2027-28" finishedSeason="2026-27" isOwner myRank={1}>
      <p>Ajouter une compétition</p>
    </NewSeasonCard>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.newSeasonOwner)).toBeVisible();
  },
};

/** The same, seen by a member. */
export const SeasonFinishedMember: Story = {
  render: () => (
    <NewSeasonCard nextSeason="2027-28" finishedSeason="2026-27" isOwner={false} myRank={3} />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/tu termines 3e/)).toBeVisible();
  },
};
