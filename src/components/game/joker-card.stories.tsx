import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";

import { JOKER_ARTS } from "./joker-art";
import { JokerCard } from "./joker-card";

const meta = {
  title: "Game/JokerCard",
  component: JokerCard,
  args: { name: "Double", number: 1, total: 9, art: "batons", className: "w-24" },
  decorators: [
    (Story) => (
      <div className="bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof JokerCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Joker")).toBeInTheDocument();
    await expect(canvas.getByText("1/9")).toBeInTheDocument();
    await expect(canvasElement.querySelector('[data-art="batons"]')).not.toBeNull();
  },
};

const NAMES = [
  "Double",
  "Tout ou rien",
  "Filet",
  "Espion",
  "Outsider",
  "Sabotage",
  "Miroir",
  "Chrono",
  "Cocorico",
];

/** A hand of the nine at 320 px: touch a card to select it, touch it again to put it back. */
export const Hand: Story = {
  render: function Render() {
    const [selected, setSelected] = useState<number | null>(null);
    return (
      <div className="grid w-[288px] grid-cols-5 gap-2 pt-2">
        {JOKER_ARTS.map((art, i) => (
          <JokerCard
            key={art}
            name={NAMES[i]}
            number={i + 1}
            total={9}
            art={art}
            selected={selected === i}
            played={i === 4}
            onSelect={() => setSelected(selected === i ? null : i)}
          />
        ))}
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const spy = canvas.getByRole("button", { name: "Espion, joker 4 sur 9" });
    await userEvent.click(spy);
    await expect(spy).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(spy);
    await expect(spy).toHaveAttribute("aria-pressed", "false");
    await expect(canvas.getByRole("button", { name: "Outsider, joker 5 sur 9" })).toBeDisabled();
  },
};

export const Selected: Story = { args: { selected: true, onSelect: fn() } };

/** No drawing for this joker yet: the banner and the name only. */
export const Empty: Story = { args: { name: "Miroir", number: 6, total: 9, art: null } };

export const Loading: Story = {
  args: { loading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "Chargement du joker…" })).toBeInTheDocument();
  },
};

/** While the choice is sent, the card cannot be touched. */
export const Pending: Story = {
  args: { selected: true, pending: true, onSelect: fn() },
  play: async ({ canvasElement, args }) => {
    const card = within(canvasElement).getByRole("button");
    await expect(card).toBeDisabled();
    await userEvent.click(card, { pointerEventsCheck: 0 });
    await expect(args.onSelect).not.toHaveBeenCalled();
  },
};

/** A refusal shows under the card. */
export const Error: Story = {
  args: { error: "JOKER_LOCKED", onSelect: fn() },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeInTheDocument();
  },
};

/** A long name wraps inside the card, at the width of a hand of five on 320 px. */
export const LongText: Story = {
  args: { name: "Tout ou rien sur la finale", art: "pistol", number: 2, className: "w-[51px]" },
  play: async ({ canvasElement }) => {
    const card = within(canvasElement).getByRole("group");
    await expect(card.scrollHeight).toBeLessThanOrEqual(card.clientHeight + 1);
  },
};

/** « Transfert express » keeps its words whole in a hand of five, on 320 and 390 px. */
export const WholeWords: Story = {
  args: { name: "Transfert express", art: "batons", number: 3, total: 5 },
  render: (args) => (
    <div className="flex flex-col gap-3">
      {[51, 62].map((width) => (
        <div key={width} data-testid={`w-${width}`} style={{ width }}>
          <JokerCard {...args} />
        </div>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    for (const label of canvasElement.querySelectorAll<HTMLElement>('[role="group"]')) {
      const name = [...label.querySelectorAll("span")].find((s) =>
        /transfert/i.test(s.textContent ?? ""),
      )!;
      await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth + 1);
    }
  },
};
