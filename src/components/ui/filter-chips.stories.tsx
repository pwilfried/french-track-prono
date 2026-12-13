import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import { FilterChips, type FilterChip } from "./filter-chips";

const chips: FilterChip[] = [
  { id: "a-jouer", label: "À jouer", count: 4 },
  { id: "poses", label: "Posés", count: 3 },
  { id: "corriges", label: "Corrigés" },
];

const meta = {
  title: "UI/FilterChips",
  component: FilterChips,
  args: {
    label: "Voir les pronos",
    chips,
    selected: "a-jouer",
    hrefOf: (id: string) => `/mes-pronos?vue=${id}`,
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof FilterChips>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Links: the active chip is gold, bold and `aria-current`; the count follows its label. */
export const Links: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = canvas.getByRole("navigation", { name: "Voir les pronos" });
    await expect(within(nav).getAllByRole("link")).toHaveLength(3);
    const active = canvas.getByRole("link", { name: "À jouer 4" });
    await expect(active).toHaveAttribute("aria-current", "page");
    await expect(active).toHaveClass("font-bold");
    await expect(active).toHaveAttribute("href", "/mes-pronos?vue=a-jouer");
    await expect(canvas.getByRole("link", { name: "Posés 3" })).not.toHaveAttribute("aria-current");
    await expect(getComputedStyle(canvas.getByText("4")).fontFamily).toMatch(/Barlow/);
    await expect(canvasElement.textContent).not.toContain("·");
    for (const link of within(nav).getAllByRole("link")) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

function Pressable() {
  const [selected, setSelected] = useState("tous");
  return (
    <FilterChips
      label="Ligues"
      chips={[
        { id: "tous", label: "Toutes", count: 12 },
        { id: "publiques", label: "Publiques", count: 8 },
        { id: "signalees", label: "Signalées", count: 0 },
      ]}
      selected={selected}
      onSelect={setSelected}
    />
  );
}

/** Buttons (back-office lists): pressing a chip makes it the pressed one. */
export const Buttons: Story = {
  render: () => <Pressable />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Toutes 12" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Publiques 8" }));
    await expect(canvas.getByRole("button", { name: "Publiques 8" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(canvas.getByRole("button", { name: "Toutes 12" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  },
};

/** No chip, no row. */
export const Empty: Story = {
  args: { chips: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("navigation")).toBeNull();
  },
};

/** Long labels at 320 px: the row scrolls sideways, no label is cut or wrapped. */
export const LongText: Story = {
  args: {
    selected: "b",
    chips: [
      { id: "a", label: "Toutes les épreuves de la soirée", count: 128 },
      { id: "b", label: "Les finales à pronostiquer", count: 12 },
      { id: "c", label: "Les podiums déjà corrigés", count: 3 },
    ],
  },
  decorators: [
    (Story) => (
      <div className="w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole("navigation");
    // The row scrolls inside its own box, the page does not.
    await expect(nav.scrollWidth).toBeGreaterThan(nav.clientWidth);
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    for (const link of within(nav).getAllByRole("link")) {
      // One line: the chip is as wide as its text, never squeezed.
      await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
      await expect(link.getBoundingClientRect().height).toBeLessThan(60);
    }
  },
};

/** At night, as on the game boards: gold for the active chip, a light outline for the others. */
export const Dark: Story = {
  decorators: [
    (Story) => (
      <div className="dark max-w-[390px] bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("link", { name: "À jouer 4" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  },
};
