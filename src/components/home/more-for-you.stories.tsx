import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import type { EventSummary } from "@/domain/event";

import { MoreForYou } from "./more-for-you";

const text = messages.playerHome;

const event = {
  id: "e1",
  slug: "meeting-100mh-f",
  discipline: "100 m haies",
  gender: "F",
  round: "final",
  status: "finished",
  startsAt: "2026-11-14T19:00:00.000Z",
  lockAt: "2026-11-14T18:55:00.000Z",
} as EventSummary;

const meta = {
  title: "Home/MoreForYou",
  component: MoreForYou,
  args: { lastResult: { event, points: 12, exact: 2, onPodium: 1 }, mercatoOpen: true },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MoreForYou>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Folded: the last result and its points, the Manager and its mercato; a tap opens a row. */
export const Folded: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/^\+12/).textContent).toBe(text.lastResult.points(12));
    await expect(canvas.getByText(text.more.mercato)).toBeVisible();
    await expect(canvas.getByRole("link", { name: text.lastResult.see })).not.toBeVisible();
    const row = canvas.getByText(text.more.lastResult).closest("summary")!;
    await expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(52);
    await userEvent.click(row);
    await expect(canvas.getByRole("link", { name: text.lastResult.see })).toHaveAttribute(
      "href",
      `/epreuves/${event.slug}`,
    );
  },
};

/** Nothing scored yet, no mercato: only the Manager row. */
export const Empty: Story = {
  args: { lastResult: null, mercatoOpen: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(text.more.lastResult)).toBeNull();
    await userEvent.click(canvas.getByText(text.more.manager));
    await expect(canvas.getByText(messages.manager.slogan)).toBeVisible();
  },
};
