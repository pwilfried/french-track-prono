import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { LeagueHeader } from "./league-header";

const text = messages.leagues.page;

const meta = {
  title: "Leagues/LeagueHeader",
  component: LeagueHeader,
  args: {
    name: "Les Démos du Dimanche",
    isPublic: false,
    players: 7,
    rank: 7,
    points: 9,
    toPlay: 2,
    toPlayHref: "/ligues/l1?onglet=pronos",
    back: { href: "/ligues", label: messages.leagues.back },
  },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] pb-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** My place, my points, two podiums to do that open « Pronos ». */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.overline(false, 7))).toBeVisible();
    await expect(canvas.getByText(text.placeLabel(7, 7))).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: text.toPlayLabel(2) })).toHaveAttribute(
      "href",
      "/ligues/l1?onglet=pronos",
    );
  },
};

/** A new public league: not ranked yet, nothing to play. */
export const Empty: Story = {
  args: { isPublic: true, players: 1, rank: null, points: 0, toPlay: 0 },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.placeLabel(null, 1))).toBeInTheDocument();
  },
};

/** A long name wraps at 320 px; a name with HTML stays plain text. */
export const LongText: Story = {
  args: { name: "<b>Les Inoxydables du Stade Charléty et de la Porte de Gentilly</b>" },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const title = within(canvasElement).getByRole("heading", { level: 1 });
    await expect(title.textContent).toContain("<b>");
    await expect(title.querySelector("b")).toBeNull();
  },
};
