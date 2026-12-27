import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { managerRoundStatus } from "@/application/manager-round-status";
import { DEFAULT_OUTFIT } from "@/domain/outfit";

import { RoundStatusList } from "./round-status";

const participants = ["Gazelle", "Fusée", "Moi", "Comète", "Éclair"].map((pseudo, i) => ({
  userId: `u${i}`,
  pseudo,
  outfit: DEFAULT_OUTFIT,
}));
const players = (finishedBy: string[], list = participants) =>
  managerRoundStatus({ participants: list, finishedBy, me: "u2" }).players;

const meta = {
  title: "Manager/RoundStatusList",
  component: RoundStatusList,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof RoundStatusList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody finished the round yet. */
export const NoneFinished: Story = {
  args: { round: 1, players: players([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("0/5")).toBeVisible();
    await expect(canvas.getAllByText("en cours")).toHaveLength(5);
    await expect(canvas.getByText(/, toi/)).toBeVisible();
  },
};

/** Two finished: they come first; the bids never show. */
export const SomeFinished: Story = {
  args: { round: 2, players: players(["u3", "u2"]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Tour 2 : qui a fini ?")).toBeVisible();
    const rows = canvas.getAllByRole("listitem");
    await expect(rows[0]).toHaveTextContent(/Moi.*toi.*a fini/);
    await expect(rows[1]).toHaveTextContent(/Comète.*a fini/);
    await expect(rows[2]).toHaveTextContent(/Gazelle.*en cours/);
    await expect(canvasElement).not.toHaveTextContent(/cr\.|enchère/);
  },
};

/** Everyone finished. */
export const AllFinished: Story = {
  args: { round: 3, players: players(participants.map((p) => p.userId)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("5/5")).toBeVisible();
    await expect(canvas.queryByText("en cours")).toBeNull();
  },
};

/** A long pseudo at 320 px: it wraps, the state stays in view. */
export const LongPseudo: Story = {
  decorators: [
    (Story) => (
      <div className="w-[320px] bg-background p-2">
        <Story />
      </div>
    ),
  ],
  args: {
    round: 1,
    players: players(
      ["u0"],
      [
        { userId: "u0", pseudo: "Supersoniquedelapiste2026", outfit: DEFAULT_OUTFIT },
        ...participants.slice(1),
      ],
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Supersoniquedelapiste2026")).toBeVisible();
    const list = canvasElement.querySelector("ul")!;
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  },
};
