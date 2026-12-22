import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { SeasonPicker, SeasonWithoutPoints, type SeasonOption } from "./season-picker";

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
