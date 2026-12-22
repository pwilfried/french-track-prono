import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import {
  NotPlayedSeason,
  SeasonPicker,
  SeasonWithoutPoints,
  type SeasonOption,
  type SeasonPlaces,
} from "./season-picker";

const text = messages.seasonChoice;

const option = (season: number, state: SeasonOption["state"]): SeasonOption => ({
  season,
  href: `/classement?vue=general&saison=${season}`,
  state,
});
const three = [option(2027, "current"), option(2026, "over"), option(2025, "over")];

const meta = {
  title: "Leaderboard/SeasonPicker",
  component: SeasonPicker,
  args: { seasons: three, shown: 2027 },
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="flex max-w-[390px] flex-col gap-4 bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SeasonPicker>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Several seasons: « Saison 2026-27 », a button of at least 44 px that opens the sheet. */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Saison 2026-27" });
    await expect(button).toHaveAttribute("aria-haspopup", "dialog");
    await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  },
};

/** The sheet: one line per season, the one shown ticked, each with its state. */
export const SheetOpen: Story = {
  args: { shown: 2026 },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Saison 2025-26" }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText(text.sheetIntro)).toBeVisible();
    const links = sheet.getAllByRole("link");
    await expect(links).toHaveLength(3);
    await expect(links[0]).toHaveTextContent("Saison 2026-27En cours");
    await expect(links[1]).toHaveAttribute("aria-current", "true");
    await expect(links[1]).toHaveAttribute("href", "/classement?vue=general&saison=2026");
  },
};

/**
 * « Général » and the profile: the last line of the sheet is the total of all seasons; picked, the
 * button names it.
 */
export const AllSeasons: Story = {
  args: { shown: "toutes", all: { href: "/classement?vue=general&saison=toutes" } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: text.all }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    const links = sheet.getAllByRole("link");
    await expect(links).toHaveLength(4);
    await expect(links[3]).toHaveTextContent(`${text.all}${text.allState}`);
    await expect(links[3]).toHaveAttribute("aria-current", "true");
    await expect(links[3]).toHaveAttribute("href", "/classement?vue=general&saison=toutes");
  },
};

const myPlaces: SeasonPlaces = {
  "2027": { rank: 412, points: 61, players: 1284 },
  "2026": { rank: 958, points: 214, players: 2010 },
  "2025": null,
  toutes: { rank: 655, points: 275, players: 2400 },
};

/** « Général » and the profile: my rank and points in each line, read when the sheet opens. */
export const MyPlaces: Story = {
  args: {
    all: { href: "/classement?vue=general&saison=toutes" },
    places: async () => myPlaces,
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Saison 2026-27" }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText(text.sheetIntroMine)).toBeVisible();
    const links = sheet.getAllByRole("link");
    await expect(links[0]).toHaveTextContent("412e61 pts");
    await expect(links[1]).toHaveTextContent("958e214 pts");
    await expect(links[2]).toHaveTextContent(text.notPlayed);
    await expect(links[3]).toHaveTextContent("655e275 pts");
  },
};

/** The places being read: each line says so, the seasons can be picked already. */
export const PlacesLoading: Story = {
  args: { places: () => new Promise<SeasonPlaces>(() => {}) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Saison 2026-27" }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getAllByText(text.placesLoading)).toHaveLength(3);
  },
};

/** The places cannot be read: the seasons alone, as without places. */
export const PlacesError: Story = {
  args: { places: () => Promise.reject(new Error("unavailable")) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Saison 2026-27" }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getAllByRole("link")).toHaveLength(3);
    await expect(sheet.queryByText(text.placesLoading)).toBeNull();
  },
};

/** « Général », a season the player did not play: where their rank is, and a link to it. */
export const NotPlayed: Story = {
  render: () => (
    <NotPlayedSeason
      shown={2025}
      elsewhere={{
        season: 2027,
        href: "/classement?vue=general&saison=2027",
        place: { rank: 412, points: 61, players: 1284 },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.notPlayedTitle("2024-25"))).toBeVisible();
    await expect(canvas.getByText("412e, 61 pts")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir la saison 2026-27" })).toHaveAttribute(
      "href",
      "/classement?vue=general&saison=2027",
    );
  },
};

/** In a league, the sheet says where the points of a season come from. */
export const LeagueNote: Story = {
  args: { note: text.leagueNote },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText(text.leagueNote)).toBeVisible();
  },
};

/** One season: its name alone, nothing to tap. */
export const OneSeason: Story = {
  args: { seasons: [option(2027, "current")] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Saison 2026-27")).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** No season to offer yet: the season of today, alone. */
export const Empty: Story = {
  args: { seasons: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};

/** A season without any point: where the points are, and a link to that season. */
export const WithoutPoints: Story = {
  render: () => (
    <SeasonWithoutPoints
      shown={2026}
      withPoints={{ season: 2027, href: "/ligues/demo?onglet=classement&saison=2027" }}
      body={text.noPointsLeague("2026-27")}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Aucun point en saison 2025-26")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir la saison 2026-27" })).toHaveAttribute(
      "href",
      "/ligues/demo?onglet=classement&saison=2027",
    );
  },
};

/** At 320 px, the button and the card stay inside the screen. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
