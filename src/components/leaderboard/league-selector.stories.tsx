import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { LeagueSelector, type SelectableLeague } from "./league-selector";

// Invented leagues.
const league = (n: number, name = `Ligue ${n}`): SelectableLeague => ({
  id: `l${n}`,
  name,
  memberCount: 4 + n * 3,
  isPublic: n % 2 === 0,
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

/** My place in leagues 1 to `count`, the place of league n being n. */
const placesOf = (count: number): Record<string, number> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`l${i + 1}`, i + 1]));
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
  args: {
    leagues: [1, 2, 3, 4, 5].map((n) => league(n)),
    selectedId: "l2",
    places: Promise.resolve(placesOf(5)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Changer/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText("Mes ligues, 5")).toBeVisible();
    await expect(sheet.getAllByRole("link", { name: /Ligue/ })).toHaveLength(5);
    await expect(sheet.getByRole("link", { name: /Ligue 2/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  },
};

/** « Ce soir » (#1435): « Tous les joueurs » chosen, the last choice of the sheet. */
export const TonightEveryone: Story = {
  args: {
    leagues: [1, 2, 3].map((n) => league(n)),
    selectedId: null,
    everyone: { href: "/classement?vue=soir&ligue=tous", selected: true },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Tous les joueurs.*Changer/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    const links = sheet.getAllByRole("link", { name: /Ligue|Tous les joueurs/ });
    await expect(links).toHaveLength(4);
    await expect(links[3]).toHaveAttribute("aria-current", "true");
  },
};

/** « Ce soir » on one league: « Tous les joueurs » stays one touch away. */
export const TonightLeague: Story = {
  args: {
    leagues: [1, 2].map((n) => league(n)),
    selectedId: "l2",
    everyone: { href: "/classement?vue=soir&ligue=tous", selected: false },
  },
};

/**
 * The places come after the sheet (#1953): reading them in every league is long, so the page
 * streams them. Until then the sheet lists the leagues without a place.
 */
export const PlacesStreamed: Story = {
  args: {
    leagues: [1, 2, 3].map((n) => league(n)),
    places: new Promise((resolve) => setTimeout(() => resolve(placesOf(3)), 600)),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Changer/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getAllByRole("link", { name: /Ligue/ })).toHaveLength(3);
    await expect(await sheet.findByText("3e", {}, { timeout: 3000 })).toBeVisible();
  },
};

/** Places still being read: the leagues can already be chosen. */
export const PlacesLoading: Story = {
  args: { leagues: [1, 2].map((n) => league(n)), places: new Promise(() => {}) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: /Changer/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getAllByRole("link", { name: /Ligue/ })).toHaveLength(2);
    await expect(sheet.queryByText("1er")).toBeNull();
  },
};
