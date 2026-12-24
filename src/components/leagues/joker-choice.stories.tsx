import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { PUBLIC_LEAGUE_JOKERS } from "@/domain/league-joker-choice";
import { PREDICTION_JOKERS } from "@/domain/league-jokers";

import { JokerChoicePicker, LeagueJokerList } from "./joker-choice";

const text = messages.leagueJokers;

const meta = {
  title: "Leagues/JokerChoicePicker",
  component: JokerChoicePicker,
  args: { available: PREDICTION_JOKERS },
  decorators: [
    (Story) => (
      <div className="game-night max-w-[390px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JokerChoicePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** On arrival: « Classique » chosen, its 5 cards shown, the 9 cards folded. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.classic) }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: text.choose.open })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await expect(canvas.queryByRole("checkbox")).toBeNull();
    await expect(canvasElement.querySelectorAll('input[name="joker"]')).toHaveLength(5);
  },
};

/** Unfolded, a sixth card is refused on the card; taking one back makes room. */
export const SixthCardRefused: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.choose.count(5))).toBeVisible();
    await expect(canvas.getByText(text.effect.chrono)).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: /Chrono/ }));
    await expect(canvas.getByRole("alert")).toHaveTextContent(text.choose.full);
    await expect(canvas.getByRole("checkbox", { name: /Chrono/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    await userEvent.click(canvas.getByRole("checkbox", { name: /Double/ }));
    await userEvent.click(canvas.getByRole("checkbox", { name: /Chrono/ }));
    await expect(canvas.getByRole("checkbox", { name: /Chrono/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(canvas.queryByRole("alert")).toBeNull();
  },
};

/** « Chaos » in one tap: its 5 cards replace the others. */
export const Chaos: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.chaos) }),
    );
    await expect(
      canvas.getByRole("button", { name: new RegExp(text.choose.setName.chaos) }),
    ).toHaveAttribute("aria-pressed", "true");
    const sent = [...canvasElement.querySelectorAll<HTMLInputElement>('input[name="joker"]')];
    await expect(sent.map((i) => i.value)).toEqual([
      "double",
      "all_or_nothing",
      "sabotage",
      "mirror",
      "chrono",
    ]);
  },
};

/** Fewer than 5 cards (the league's, one turned off since): no ready-made set is pressed. */
export const Missing: Story = {
  args: { initial: ["double", "spy", "outsider"] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.choose.count(3))).toBeVisible();
    for (const name of [text.choose.setName.classic, text.choose.setName.chaos]) {
      await expect(canvas.getByRole("button", { name: new RegExp(name) })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
  },
};

/** A public league: its 4 fixed cards, nothing to choose. */
export const PublicLeague: Story = {
  args: { isPublic: true, publicJokers: PUBLIC_LEAGUE_JOKERS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.choose.publicText)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.choose.open })).toBeNull();
    await expect(canvas.getByText(text.effect.cocorico)).toBeVisible();
  },
};

/** At 320 px, each card's sentence wraps, never cut. */
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="game-night w-[320px] p-2">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.choose.open }));
    await expect(canvas.getByText(text.effect.spy)).toBeVisible();
  },
};

/** The list read only: before joining, for the members. */
export const ReadOnlyList: StoryObj<typeof LeagueJokerList> = {
  render: () => <LeagueJokerList jokers={["sabotage", "mirror", "double"]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(text.effect.sabotage)).toBeVisible();
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};
