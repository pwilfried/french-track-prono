import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { messages } from "@/app/messages.fr";
import { REACTIONS } from "@/domain/reveal";

import { ReactionPicto } from "./reaction-picto";

const text = messages.reactions;

const meta = {
  title: "Game/ReactionPicto",
  component: ReactionPicto,
  args: { reaction: "clap" },
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-end gap-4 bg-game-page p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ReactionPicto>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One drawing, decorative: hidden from screen readers. */
export const Clap: Story = {
  play: async ({ canvasElement }) => {
    const svg = canvasElement.querySelector('svg[data-reaction="clap"]');
    await expect(svg).toHaveAttribute("aria-hidden", "true");
  },
};

/** The six moments of the stand, in their order, with the word under each. */
export const All: Story = {
  render: () => (
    <>
      {REACTIONS.map((reaction) => (
        <span key={reaction} className="flex w-20 flex-col items-center gap-1 text-center">
          <ReactionPicto reaction={reaction} size={32} />
          <span className="text-xs font-semibold">{text.words[reaction]}</span>
        </span>
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("svg[data-reaction]")).toHaveLength(6);
  },
};

/** On the scoreboard of « Tes réactions reçues »: white on the black panel, in both themes. */
export const OnTheScoreboard: Story = {
  render: () => (
    <span className="flex flex-wrap gap-4 rounded-lg bg-game-finish p-3 text-game-lane">
      {REACTIONS.map((reaction) => (
        <ReactionPicto key={reaction} reaction={reaction} />
      ))}
    </span>
  ),
};
