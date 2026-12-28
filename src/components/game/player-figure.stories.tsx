import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { ANIMALS } from "@/domain/band";
import { ACCESSORIES, type Outfit } from "@/domain/outfit";

import { PlayerFigure } from "./player-figure";

const OUTFIT: Outfit = {
  animal: "guepard",
  pattern: "diag",
  color: "blue",
  patternColor: "gold",
  number: 127,
  accessory: "none",
};

const meta = {
  title: "Game/PlayerFigure",
  component: PlayerFigure,
  args: { outfit: OUTFIT },
  decorators: [
    (Story) => (
      <div className="flex max-w-[390px] flex-wrap items-end gap-3 bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof PlayerFigure>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The bust of the profile, with its number. */
export const Bust: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("img", { name: "Guépard en maillot, dossard 127" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("127")).toBeInTheDocument();
  },
};

/** The seven animals. */
export const Animals: Story = {
  render: () => (
    <>
      {ANIMALS.map((animal) => (
        <PlayerFigure key={animal} outfit={{ ...OUTFIT, animal }} size={82} />
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("img")).toHaveLength(7);
  },
};

/** The four patterns, on the singlet alone: no number under 60 px. */
export const Patterns: Story = {
  render: () => (
    <>
      {(["plain", "band", "diag", "side"] as const).map((pattern) => (
        <PlayerFigure key={pattern} outfit={{ ...OUTFIT, pattern }} view="shirt" size={56} />
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Maillot à écharpe" })).toBeInTheDocument();
    await expect(canvas.queryByText("127")).toBeNull();
  },
};

/** The four accessories on each of the seven heads. */
export const Accessories: Story = {
  render: () => (
    <>
      {ANIMALS.map((animal) => (
        <div key={animal} className="flex gap-3">
          {ACCESSORIES.map((accessory) => (
            <PlayerFigure
              key={accessory}
              outfit={{ ...OUTFIT, animal, accessory }}
              view="head"
              size={76}
            />
          ))}
        </div>
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelectorAll("[data-accessory]")).toHaveLength(21);
  },
};

/** The round heads of the lists, 36 to 46 px, next to a name that says it all. */
export const Heads: Story = {
  render: () => (
    <>
      {[36, 40, 46].map((size) => (
        <PlayerFigure key={size} outfit={OUTFIT} view="head" size={size} decorative />
      ))}
    </>
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("img")).toBeNull();
    await expect(within(canvasElement).queryByText("127")).toBeNull();
  },
};

/** A new player: the hare in a plain singlet, nothing won yet. */
export const Empty: Story = {
  args: {
    outfit: { ...OUTFIT, animal: "lievre", pattern: "plain", color: "green", number: 42 },
  },
};

export const Loading: Story = {
  args: { loading: true },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("img", { name: "Chargement de l'athlète…" }),
    ).toBeInTheDocument();
  },
};

/** An accessory is named after the animal and the number. */
export const LongText: Story = {
  args: { outfit: { ...OUTFIT, animal: "kangourou", number: 999, accessory: "glasses" } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("img", {
        name: "Kangourou en maillot, dossard 999, avec lunettes",
      }),
    ).toBeInTheDocument();
  },
};

/** On a dark background: the figure keeps its colours. */
export const Dark: Story = {
  render: () => (
    <>
      <PlayerFigure outfit={{ ...OUTFIT, color: "night", patternColor: "white" }} />
      <PlayerFigure outfit={{ ...OUTFIT, animal: "renard", accessory: "laurel" }} />
      <PlayerFigure outfit={{ ...OUTFIT, animal: "chat" }} view="head" size={46} />
    </>
  ),
  decorators: [
    (Story) => (
      <div className="dark flex max-w-[390px] flex-wrap items-end gap-3 bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
};
