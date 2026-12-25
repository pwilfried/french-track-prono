import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { Announcement } from "@/application/national-team";

import { NationalTeamAnnounced } from "./national-team-announced";
import { ATHLETES, teamOf } from "./story-team";

const team = teamOf(7, 8);
const absent = team.picks[6]!;

/** Everyone but the picks at these places is selected; Elsa Garnier's place is a rare pick. */
const announced = (out: number[], rare: number[] = []): Announcement => ({
  announcedOn: "2027-08-02",
  nextOn: "2027-08-23",
  selected: team.picks.flatMap(({ athleteId }, i) =>
    out.includes(i)
      ? []
      : [{ athleteId, points: rare.includes(i) ? 3 : 1, rare: rare.includes(i) }],
  ),
  greatAbsent: { ...absent, percent: 64 },
});

const meta = {
  title: "Ma sélection/NationalTeamAnnounced",
  component: NationalTeamAnnounced,
  args: {
    team,
    announcement: announced([6, 7, 11, 14], [3, 13]),
    path: "/competitions/mondiaux/selection",
    competition: "Mondiaux de Pékin",
  },
  decorators: [
    (Story) => (
      <div className="game-surface flex max-w-[390px] flex-col gap-4 p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof NationalTeamAnnounced>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstWave: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "11 sur 15 partent" })).toBeVisible();
    await expect(
      canvas.getByText("15 points : 11 sélectionnés, et 4 pour 2 choix rares."),
    ).toBeVisible();
    await expect(canvas.getAllByText("choix rare")).toHaveLength(2);
    await expect(canvas.getAllByText(/^pas retenue?$/)).toHaveLength(4);
    await expect(canvas.getByText(/Tes 4 autres .* lundi 23 août\./)).toBeVisible();
    await expect(
      within(canvas.getByRole("region", { name: "Le grand absent" })).getByText(
        "64 % des joueurs l'auraient emmenée. Toi aussi.",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir le classement" })).toBeVisible();
  },
};
/** Nobody goes, no other announcement, and the great absent is not one of theirs. */
export const NobodyGoes: Story = {
  args: {
    announcement: {
      ...announced(team.picks.map((_, i) => i)),
      nextOn: null,
      greatAbsent: { ...ATHLETES.at(-1)!, percent: 31 },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "0 sur 15 part" })).toBeVisible();
    await expect(canvas.getByText("0 point pour l'instant.")).toBeVisible();
    await expect(canvas.queryByText(/peuvent encore/)).toBeNull();
    await expect(canvas.queryByText(/Toi aussi/)).toBeNull();
  },
};
export const EveryoneGoes: Story = {
  args: { announcement: { ...announced([]), greatAbsent: null } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("15 points : 15 sélectionnés.")).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "Le grand absent" })).toBeNull();
  },
};
export const LongNames: Story = {
  args: {
    announcement: {
      ...announced([6]),
      greatAbsent: { ...absent, name: "Marie-Emmanuelle Vandenbroucke-Delacroix", percent: 64 },
    },
  },
};
