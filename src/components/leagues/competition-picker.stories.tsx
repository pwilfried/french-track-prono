import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { CompetitionPicker, type CompetitionChoice } from "./competition-picker";

const text = messages.leagues.pronos;
const choice = (key: string, name: string, sub: string): CompetitionChoice => ({
  key,
  name,
  sub,
  href: `/ligues/l1?onglet=pronos&competition=${key}`,
});
const now = choice("", text.now, text.nowSub(2));
// 24 competitions: the sheet stays usable with 20+.
const coming = Array.from({ length: 20 }, (_, i) =>
  choice(`meeting-${i}`, `Meeting ${i + 1}`, `${i + 1} oct. 2026 · 8 finales`),
);

const meta = {
  title: "Leagues/CompetitionPicker",
  component: CompetitionPicker,
  args: {
    current: now,
    now,
    groups: {
      current: [choice("lisbonne", "Meeting de Lisbonne", "11–13 sept. 2026 · 2 podiums à faire")],
      coming: [choice("rome", "Golden Gala Rome", "20 sept. 2026 · 12 finales"), ...coming],
      finished: [
        choice("monaco", "Herculis Monaco", "1 sept. 2026 · 8 finales · +12 pts gagnés"),
        choice("paris", "Meeting de Paris", "20 juin 2026 · 9 finales · 0 pt gagnés"),
      ],
    },
  },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CompetitionPicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The button: « Tout ce qui se joue maintenant ». */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: text.changeLabel(text.now) })).toBeVisible();
  },
};

/** The sheet opens, the search filters, Escape closes it and the focus goes back to the button. */
export const SearchAndEscape: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: text.changeLabel(text.now) });
    await userEvent.click(button);
    const sheet = within(canvasElement.ownerDocument.body).getByRole("dialog", {
      name: text.sheetTitle,
    });
    const inSheet = within(sheet);
    await expect(inSheet.getByRole("heading", { name: text.groups.current })).toBeVisible();
    await expect(inSheet.getByRole("heading", { name: text.groups.finished })).toBeVisible();
    await userEvent.type(inSheet.getByRole("searchbox", { name: text.search }), "rome");
    await expect(inSheet.getByRole("link", { name: /Golden Gala Rome/ })).toBeVisible();
    await expect(inSheet.queryByRole("link", { name: /Monaco/ })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(button).toHaveFocus());
  },
};

/** A search that finds nothing says so. */
export const NothingFound: Story = {
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button"));
    const sheet = within(canvasElement.ownerDocument.body).getByRole("dialog");
    await userEvent.type(within(sheet).getByRole("searchbox"), "zzz");
    await expect(within(sheet).getByText(text.searchEmpty)).toBeVisible();
  },
};

/** A long competition chosen: the button keeps one line. */
export const LongText: Story = {
  args: {
    current: choice(
      "europe",
      "Championnats d'Europe d'athlétisme en salle de Torun",
      "6–9 mars 2027 · 26 finales",
    ),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};
