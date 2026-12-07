import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { OtherFamilySheet } from "./other-family-sheet";

const text = messages.familyRanking;

const meta = {
  title: "Leaderboard/OtherFamilySheet",
  component: OtherFamilySheet,
  args: {
    families: [
      { animal: "impala", players: 7, href: "/classement?vue=general&famille=impala" },
      { animal: "lievre", players: 12, href: "/classement?vue=general&famille=lievre" },
      { animal: "chat", players: 1, href: "/classement?vue=general&famille=chat" },
      { animal: "ours", players: 0, href: "/classement?vue=general&famille=ours" },
      { animal: "renard", players: 3, href: "/classement?vue=general&famille=renard" },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OtherFamilySheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The dashed chip opens the sheet: the other families two by two, with their players. */
export const Opened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.other }));
    await waitFor(() =>
      expect(canvas.getByRole("dialog", { name: text.sheetTitle })).toBeVisible(),
    );
    const sheet = within(canvas.getByRole("dialog", { name: text.sheetTitle }));
    const fox = sheet.getByRole("link", { name: /Renard.*Épreuves combinées.*3 joueurs/ });
    await expect(fox).toHaveAttribute("href", "/classement?vue=general&famille=renard");
    await expect(sheet.getByRole("link", { name: /Chat.*1 joueur$/ })).toBeVisible();
    await userEvent.click(sheet.getByRole("button", { name: messages.competitions.sheet.close }));
    await waitFor(() => expect(canvas.queryByRole("dialog")).toBeNull());
  },
};

/** Every family already a chip: no button. */
export const Empty: Story = {
  args: { families: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("button")).toBeNull();
  },
};
