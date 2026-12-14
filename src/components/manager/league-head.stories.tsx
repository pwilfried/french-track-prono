import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { LeagueHead } from "./league-head";

const meta = {
  title: "Manager/LeagueHead",
  component: LeagueHead,
  args: {
    name: "Les pointes du jeudi",
    subtitle: "Saison en cours, 10 joueurs, privée",
    back: { href: "/manager", label: messages.manager.back },
    place: { rank: 4, total: 10, points: 7 },
  },
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-game-night pb-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueHead>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The name in capitals and the white bib of the player's place. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Les pointes du jeudi" })).toBeVisible();
    await expect(canvas.getByLabelText(messages.manager.placeLabel(4, 10, 7))).toBeVisible();
    await expect(canvas.getByRole("link", { name: messages.manager.back })).toBeVisible();
  },
};

/** Before the first standing (mercato not over): no bib. */
export const NoPlace: Story = {
  args: { place: null, subtitle: "Mercato en cours, 3 joueurs, publique" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByLabelText(/Ta place/)).toBeNull();
  },
};

/** A long name with long words wraps and never pushes the bib out. */
export const LongName: Story = {
  args: {
    name: "Les perchistes anonymes du grand nord interminable",
    place: { rank: 1, total: 10, points: 12 },
  },
};
