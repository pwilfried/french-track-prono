import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { LeagueSelector, type SelectableLeague } from "./league-selector";

// Invented leagues.
const league = (n: number, name = `Ligue ${n}`): SelectableLeague => ({
  id: `l${n}`,
  name,
  memberCount: 4 + n * 3,
  isPublic: n % 2 === 0,
  place: n,
  href: `/classement?vue=ligue&ligue=l${n}`,
});

const meta = {
  title: "Leaderboard/LeagueSelector",
  component: LeagueSelector,
  args: { selectedId: "l1", namedInUrl: true, createHref: "/ligues", leagues: [league(1)] },
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueSelector>;
export default meta;
type Story = StoryObj<typeof meta>;

export const OneLeague: Story = {};

export const FiveLeagues: Story = {
  args: { leagues: [1, 2, 3, 4, 5].map((n) => league(n)), selectedId: "l3" },
};

export const LongName: Story = {
  args: {
    leagues: [league(1, "Les anciens du club d'athlétisme de la ville et leurs cousins éloignés")],
  },
};

export const SheetOpen: Story = {
  args: { leagues: [1, 2, 3, 4, 5].map((n) => league(n)), selectedId: "l2" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Changer/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText("Mes ligues · 5")).toBeVisible();
    await expect(sheet.getAllByRole("link", { name: /Ligue/ })).toHaveLength(5);
    await expect(sheet.getByRole("link", { name: /Ligue 2/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  },
};
