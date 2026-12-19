import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { RankingPages } from "./ranking-pages";

const meta = {
  title: "Leaderboard/RankingPages",
  component: RankingPages,
  args: {
    page: 1,
    pages: 20,
    players: 1000,
    size: 50,
    hrefOf: (page: number) => `/classement?vue=general&page=${page}`,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RankingPages>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The first page: « Voir plus » only. */
export const FirstPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^1–50 sur 1\s000$/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir plus" })).toHaveAttribute(
      "href",
      "/classement?vue=general&page=2",
    );
    await expect(canvas.queryByRole("link", { name: "Précédents" })).toBeNull();
  },
};

/** A page in the middle: both ways. */
export const MiddlePage: Story = {
  args: { page: 7 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^301–350 sur 1\s000$/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Précédents" })).toHaveAttribute(
      "href",
      "/classement?vue=general&page=6",
    );
  },
};

/** The last page, shorter than the others: « Précédents » only. */
export const LastPage: Story = {
  args: { page: 3, pages: 3, players: 123 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("101–123 sur 123")).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Voir plus" })).toBeNull();
  },
};

/** Huge numbers keep to one line at 390 px. */
export const LongNumbers: Story = {
  args: { page: 1999, pages: 2000, players: 99_999, size: 50 },
};
