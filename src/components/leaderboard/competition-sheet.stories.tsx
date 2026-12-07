import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { CompetitionSheet, type RankableCompetition } from "./competition-sheet";

// Invented competitions, the most recent first.
const competition = (n: number, name = `Meeting démo ${n}`): RankableCompetition => ({
  slug: `meeting-${n}`,
  name,
  href: `/classement?vue=general&competition=meeting-${n}`,
});
const season = [5, 4, 3, 2, 1].map((n) => competition(n));

const meta = {
  title: "Leaderboard/CompetitionSheet",
  component: CompetitionSheet,
  args: { competitions: season, chosen: null },
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompetitionSheet>;
export default meta;
type Story = StoryObj<typeof meta>;

/** No competition chosen: the chip invites to pick one. */
export const NoneChosen: Story = {
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole("button", { name: "🏟️ Une compétition ▾" });
    await expect(chip).not.toHaveAttribute("aria-current");
  },
};

/** One competition shown: its name in the chip, which looks chosen. */
export const Chosen: Story = {
  args: { chosen: season[1]! },
  play: async ({ canvasElement }) => {
    const chip = within(canvasElement).getByRole("button", { name: "🏟️ Meeting démo 4 ▾" });
    await expect(chip).toHaveAttribute("aria-current", "page");
  },
};

/** A long name stays on one line, cut, at 390 px. */
export const LongName: Story = {
  args: {
    competitions: [competition(1, "Championnats d'Europe d'athlétisme en salle de la jeunesse")],
    chosen: competition(1, "Championnats d'Europe d'athlétisme en salle de la jeunesse"),
  },
};

/** No competition with finals this season yet: the sheet says so. */
export const Empty: Story = {
  args: { competitions: [], chosen: competition(1) },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText(/Pas encore de compétition/)).toBeVisible();
  },
};

/** The sheet lists the season, the most recent first, the one shown outlined. */
export const SheetOpen: Story = {
  args: { chosen: season[2]! },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /Meeting démo 3/ }));
    const sheet = within(await within(document.body).findByRole("dialog"));
    await expect(sheet.getByText("Compétitions de la saison · 5")).toBeVisible();
    const links = sheet.getAllByRole("link");
    await expect(links).toHaveLength(5);
    await expect(links[0]).toHaveTextContent("Meeting démo 5");
    await expect(sheet.getByRole("link", { name: "Meeting démo 3" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  },
};
