import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { DEFAULT_JOKER_VALUES } from "@/domain/joker-values";

import { LeagueJokerGrid } from "./league-joker-grid";

const text = messages.leagues.jokersTab;
const names = messages.leagueJokers;

const meta = {
  title: "Leagues/LeagueJokerGrid",
  component: LeagueJokerGrid,
  args: {
    values: DEFAULT_JOKER_VALUES,
    jokers: [
      { joker: "double", played: false },
      { joker: "all_or_nothing", played: false },
      { joker: "safety_net", played: false },
      { joker: "spy", played: false },
      { joker: "outsider", played: false },
    ],
  },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof LeagueJokerGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Five to play; touching « Filet » shows its whole rule and where it is played. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.intro(5))).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /Filet/ }));
    await expect(canvas.getByRole("button", { name: /Filet/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByText(names.explain(DEFAULT_JOKER_VALUES).safety_net)).toBeVisible();
    await expect(canvas.getByText(text.where)).toBeVisible();
  },
};

/** Two played: hatched, the rule shown is the first one left. */
export const SomePlayed: Story = {
  args: {
    jokers: [
      { joker: "double", played: true },
      { joker: "all_or_nothing", played: false },
      { joker: "spy", played: true },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.intro(1))).toBeVisible();
    await expect(
      canvas.getByText(names.explain(DEFAULT_JOKER_VALUES).all_or_nothing),
    ).toBeVisible();
  },
};

/** No joker in the league. */
export const Empty: Story = {
  args: { jokers: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(text.none)).toBeVisible();
  },
};

/** Nine jokers, some without a drawing, at 320 px. */
export const LongText: Story = {
  args: {
    jokers: (
      [
        "double",
        "all_or_nothing",
        "safety_net",
        "spy",
        "outsider",
        "sabotage",
        "mirror",
        "chrono",
        "cocorico",
      ] as const
    ).map((joker) => ({ joker, played: false })),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
};

/** The nine jokers: the four newer ones (Sabotage, Miroir, Chrono, Cocorico) have a drawing too. */
export const AllNine: Story = {
  args: {
    jokers: [
      { joker: "double", played: false },
      { joker: "all_or_nothing", played: true },
      { joker: "safety_net", played: false },
      { joker: "spy", played: false },
      { joker: "outsider", played: false },
      { joker: "sabotage", played: false },
      { joker: "mirror", played: false },
      { joker: "chrono", played: false },
      { joker: "cocorico", played: false },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const art of ["sabotage", "mirror", "chrono", "cocorico"])
      await expect(canvasElement.querySelector(`[data-art="${art}"]`)).not.toBeNull();
    await expect(canvas.getByRole("button", { name: /Cocorico/ })).toBeVisible();
  },
};
