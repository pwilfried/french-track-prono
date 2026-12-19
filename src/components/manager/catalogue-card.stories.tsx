import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { CatalogueCard } from "./catalogue-card";

const text = messages.catalogue;

const meta = {
  title: "Manager/CatalogueCard",
  component: CatalogueCard,
  args: {
    athlete: {
      athleteId: "1",
      slug: "athlete-fictive",
      name: "Léa Fictive",
      countryCode: "FRA",
      sex: "F",
      discipline: "100 m",
      family: "sprint",
      pb: "11.02",
      sb: "11.18",
      price: 12,
      available: true,
      races: 0,
      scheduled: 0,
    },
    href: "/athletes/athlete-fictive",
    season: "2025-26",
  },
  decorators: [
    (Story) => (
      <div className="w-80 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CatalogueCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Who, discipline, the price, then both records. */
export const Available: Story = {
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article", { name: "Léa Fictive" });
    await expect(card).toHaveTextContent("12 cr.");
    await expect(card).toHaveTextContent("100 m");
    await expect(card).toHaveTextContent("record 11.02");
    await expect(card).toHaveTextContent("saison 11.18");
    await expect(card).toHaveTextContent("participation inconnue");
    await expect(card).not.toHaveTextContent("Libre");
  },
};

/** The season best equals the PB: both records still show. */
export const SeasonBestIsPb: Story = {
  args: { athlete: { ...meta.args.athlete, sb: "11.02" } },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article");
    await expect(card).toHaveTextContent("record 11.02");
    await expect(card).toHaveTextContent("saison 11.02");
  },
};

/** Half of the races of the season or more: the « Régulière » tag and the rate (#1266). */
export const Regular: Story = {
  args: { athlete: { ...meta.args.athlete, races: 6, scheduled: 10 } },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article");
    await expect(card).toHaveTextContent("Régulière");
    await expect(card).toHaveTextContent("60 % participation");
  },
};

/** Under a quarter: no tag, the rate in copper. */
export const RunsRarely: Story = {
  args: { athlete: { ...meta.args.athlete, races: 1, scheduled: 10 } },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article");
    await expect(card).not.toHaveTextContent("Régulière");
    await expect(card).toHaveTextContent("10 % participation");
  },
};

/** Already in a team of the league (after the awards of #423): no price, dimmed. */
export const Taken: Story = {
  args: { athlete: { ...meta.args.athlete, available: false } },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article");
    await expect(card).toHaveTextContent(text.taken);
    await expect(card).not.toHaveTextContent("12 cr.");
  },
};

/** While the mercato is open, the page puts the player's bid at the bottom of the card (#422). */
export const WithMyBid: Story = {
  args: {
    children: <p className="text-sm font-bold text-primary">{text.myBid(25)}</p>,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("article")).toHaveTextContent(text.myBid(25));
  },
};

/** No PB nor SB known yet, and a long name. */
export const LongNameNoRecords: Story = {
  args: {
    athlete: {
      ...meta.args.athlete,
      name: "Marie-Charlotte de La Tour-Fictive-Longuenom",
      discipline: "3000 m steeple",
      pb: null,
      sb: null,
      price: 125,
    },
  },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("article");
    await expect(card).toHaveTextContent("record pas encore");
    await expect(card).toHaveTextContent("saison pas encore");
    await expect(card).toHaveTextContent("125 cr.");
  },
};
