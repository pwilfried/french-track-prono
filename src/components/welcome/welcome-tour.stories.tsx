import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent, fn, userEvent, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { WelcomeTour } from "./welcome-tour";

const text = messages.welcomeTour;

const meta = {
  title: "Welcome/WelcomeTour",
  component: WelcomeTour,
  args: { firstPredictionHref: "/epreuves/100-m-h-finale", skipTo: "/", exit: fn() },
  decorators: [
    (Story) => (
      <div className="flex min-h-[844px] w-[390px] flex-col bg-background">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof WelcomeTour>;

export default meta;
type Story = StoryObj<typeof meta>;

const heading = (title: string) => ({ name: new RegExp(title, "i") });

/** Card 1, the principle: a podium, « Passer », « Suivant » and no way back. */
export const Principle: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", heading(text.principle.title))).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.skipLabel })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.previous })).toBeNull();
    await expect(canvas.getAllByText(text.stepLabel(1, 5)).length).toBeGreaterThan(0);
  },
};

/** Card 2: an event card and its three steps. */
export const Predict: Story = {
  args: { initialStep: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", heading(text.predict.title))).toBeVisible();
    await expect(canvas.getByText(text.predict.lane(4))).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.previous })).toBeVisible();
  },
};

/** Card 3: the invitation code and the public leagues. */
export const Leagues: Story = {
  args: { initialStep: 2 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", heading(text.leagues.title))).toBeVisible();
    await expect(canvas.getByText(text.leagues.code)).toBeVisible();
  },
};

/** Card 4: two real jokers, their texts from the jokers' definitions. */
export const Jokers: Story = {
  args: { initialStep: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", heading(text.jokers.title))).toBeVisible();
    await expect(canvas.getByText(new RegExp(text.jokers.more))).toBeVisible();
    // Three cards in a fan, each with its drawing and no emoji.
    for (const joker of ["double", "spy", "safety_net"] as const)
      await expect(canvas.getByText(messages.leagueJokers.name[joker])).toBeInTheDocument();
  },
};

/** The last card: the first prediction, the leagues, the Manager tutorial; no « Suivant ». */
export const LastCard: Story = {
  args: { initialStep: 4 },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", heading(text.climb.title))).toBeVisible();
    await expect(canvas.queryByRole("button", { name: text.next })).toBeNull();
    await expect(canvas.getByRole("button", { name: text.firstPrediction })).toBeVisible();
    await expect(canvas.getByRole("button", { name: text.joinLeague })).toBeVisible();
    await expect(canvas.getByText(text.replayLater)).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: text.firstPrediction }));
    await expect(args.exit).toHaveBeenCalledTimes(1);
    const sent = (args.exit as ReturnType<typeof fn>).mock.calls[0]![0] as FormData;
    await expect(sent.get("to")).toBe("/epreuves/100-m-h-finale");
  },
};

/** No final to come: « Rejoindre une ligue » becomes the main button. */
export const LastCardWithoutFinal: Story = {
  args: { initialStep: 4, firstPredictionHref: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: text.firstPrediction })).toBeNull();
    await expect(canvas.getByRole("button", { name: text.joinLeague })).toHaveClass(
      "bg-game-action",
    );
  },
};

/** « Passer » leaves from any card, to the page the player came for. */
export const Skip: Story = {
  args: { initialStep: 2, skipTo: "/profil" },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.skipLabel }));
    await expect(args.exit).toHaveBeenCalledTimes(1);
    const sent = (args.exit as ReturnType<typeof fn>).mock.calls[0]![0] as FormData;
    await expect(sent.get("to")).toBe("/profil");
  },
};

/** « Suivant », « Carte précédente », the arrow keys and a swipe move between the cards. */
export const Navigation: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.next }));
    await expect(canvas.getByRole("heading", heading(text.predict.title))).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: text.previous }));
    await expect(canvas.getByRole("heading", heading(text.principle.title))).toBeVisible();

    const tour = canvas.getByRole("region", { name: text.label });
    tour.focus();
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    await expect(canvas.getByRole("heading", heading(text.leagues.title))).toBeVisible();
    await userEvent.keyboard("{ArrowLeft}");
    await expect(canvas.getByRole("heading", heading(text.predict.title))).toBeVisible();

    fireEvent.pointerDown(tour, { clientX: 300, clientY: 400 });
    fireEvent.pointerUp(tour, { clientX: 120, clientY: 410 });
    await expect(canvas.getByRole("heading", heading(text.leagues.title))).toBeVisible();
    fireEvent.pointerDown(tour, { clientX: 100, clientY: 400 });
    fireEvent.pointerUp(tour, { clientX: 280, clientY: 400 });
    await expect(canvas.getByRole("heading", heading(text.predict.title))).toBeVisible();
    await expect(args.exit).not.toHaveBeenCalled();
  },
};

/** Every button is at least 44 px high. */
export const TouchTargets: Story = {
  args: { initialStep: 4 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const button of canvas.getAllByRole("button")) {
      await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** The network cuts « Passer » (#2959): the tour stays and says so. */
export const ConnectionLost: Story = {
  args: {
    exit: fn(async () => {
      throw new TypeError("Failed to fetch");
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.skipLabel }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      messages.errors.CONNECTION_LOST,
    );
    await expect(canvas.getByRole("heading", heading(text.principle.title))).toBeVisible();
  },
};
