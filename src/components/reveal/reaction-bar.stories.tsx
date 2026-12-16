import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { messages } from "@/app/messages.fr";

import { ReactionBar, ReactionSummary } from "./reaction-bar";

const text = messages.reactions;

const meta = {
  title: "Reveal/ReactionBar",
  component: ReactionBar,
  args: {
    slug: "100m-hommes",
    predictionId: "p1",
    pseudo: "Gazelle",
    counts: {},
    mine: null,
    react: fn(async () => ({})),
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-card p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ReactionBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody reacted yet: the group names whose podium it is, then the six moments, no count. */
export const Empty: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole("group", { name: "Réagir au prono de Gazelle" });
    await expect(within(group).getAllByRole("button")).toHaveLength(6);
    await userEvent.click(
      within(group).getByRole("button", { name: text.label("Clap rythmé", 0) }),
    );
    await waitFor(() => expect(args.react).toHaveBeenCalled());
  },
};

/** Counts, and my reaction pressed. */
export const WithReactions: Story = {
  args: { counts: { photo_finish: 3, clap: 1 }, mine: "photo_finish" },
  play: async ({ canvasElement }) => {
    const group = within(canvasElement).getByRole("group", {
      name: "Réagir au prono de Gazelle",
    });
    const photo = within(group).getByRole("button", { name: "Photo-finish, 3" });
    await expect(photo).toHaveAttribute("aria-pressed", "true");
    await expect(within(group).getByRole("button", { name: "Clap rythmé, 1" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};

/** The reaction failed: the error shows under the stand. */
export const Error: Story = {
  args: { react: fn(async () => ({ error: "REACTION_NOT_ALLOWED" as const })) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: text.label("Faux départ", 0) }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      messages.errors.REACTION_NOT_ALLOWED,
    );
  },
};

/** A long pseudo still names the group. */
export const LongText: Story = {
  args: { pseudo: "Supercalifragilistique-du-400-mètres-haies" },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("group", {
        name: "Réagir au prono de Supercalifragilistique-du-400-mètres-haies",
      }),
    ).toBeVisible();
  },
};

/** On my own podium: the reactions received on the scoreboard, only those received. */
export const Received: Story = {
  render: () => (
    <ReactionSummary
      counts={[
        { reaction: "clap", count: 2 },
        { reaction: "photo_finish", count: 6 },
        { reaction: "record", count: 1 },
        { reaction: "on_the_line", count: 3 },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const list = within(canvasElement).getByRole("list", { name: text.received });
    await expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    await expect(within(list).getByText("Photo-finish, 6")).toBeInTheDocument();
  },
};

/** Nobody reacted to my podium: nothing shows. */
export const ReceivedNone: Story = {
  render: () => <ReactionSummary counts={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("list")).toBeNull();
  },
};
