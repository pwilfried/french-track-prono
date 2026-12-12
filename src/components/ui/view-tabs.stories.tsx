import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import { ViewTabs } from "./view-tabs";

const meta = {
  title: "UI/ViewTabs",
  component: ViewTabs,
  args: {
    label: "Vue du classement",
    idPrefix: "vue",
    panelId: "panel",
    selected: "soir",
    tabs: [
      { id: "ligue", label: "Ma ligue", href: "/classement?vue=ligue" },
      { id: "soir", label: "Ce soir", href: "/classement?vue=soir" },
      { id: "general", label: "Général", href: "/classement?vue=general" },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ViewTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A view switch, not a button row: one tab selected, filled and bold (#708, #1473). */
export const Three: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tabs = canvas.getByRole("tablist", { name: "Vue du classement" });
    await expect(within(tabs).getAllByRole("tab")).toHaveLength(3);
    await expect(canvas.getByRole("tab", { name: "Ce soir" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(canvas.getByRole("tab", { name: "Ma ligue" })).toHaveAttribute(
      "aria-selected",
      "false",
    );
    // Not by colour alone: the selected tab is bold, the others are not.
    await expect(canvas.getByRole("tab", { name: "Ce soir" })).toHaveClass("font-bold");
    await expect(canvas.getByRole("tab", { name: "Général" })).not.toHaveClass("font-bold");
    // 44 px touch targets, although the game boards draw 40 px.
    for (const tab of within(tabs).getAllByRole("tab")) {
      await expect(tab.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** « Mes ligues / Découvrir » on the leagues tab, same control (#708). */
export const Two: Story = {
  args: {
    label: "Mes ligues ou découvrir",
    idPrefix: "onglet",
    selected: "mes-ligues",
    tabs: [
      { id: "mes-ligues", label: "Mes ligues", href: "/ligues" },
      { id: "decouvrir", label: "Découvrir", href: "/ligues?onglet=decouvrir" },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("tab", { name: "Mes ligues" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};

/** A switch with a single view is no switch: nothing shows (« Général » alone for a visitor). */
export const Single: Story = {
  args: {
    selected: "general",
    tabs: [{ id: "general", label: "Général", href: "/classement?vue=general" }],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("tablist")).toBeNull();
  },
};

/** A long label stays on one line, cut with an ellipsis rather than overflowing at 320 px. */
export const LongText: Story = {
  args: {
    selected: "a",
    tabs: [
      { id: "a", label: "Mes ligues privées et publiques", href: "/a" },
      { id: "b", label: "Découvrir les ligues publiques", href: "/b" },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("tab", { name: /Découvrir/ })).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

/** « Compétitions / Pronos 2 »: the red count is a figure on screen, words for a screen reader. */
export const WithCount: Story = {
  args: {
    label: "Jeu",
    idPrefix: "jeu",
    selected: "competitions",
    tabs: [
      { id: "competitions", label: "Compétitions", href: "/competitions" },
      {
        id: "pronos",
        label: "Pronos",
        href: "/mes-pronos",
        badge: { count: 2, srLabel: "2 à faire" },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = canvas.getByRole("tab", { name: "Pronos 2 à faire" });
    await expect(tab).toHaveAttribute("aria-selected", "false");
    await expect(getComputedStyle(within(tab).getByText("2")).fontFamily).toMatch(/Barlow/);
    await expect(within(tab).getByText("2")).toHaveAttribute("aria-hidden", "true");
    await expect(canvasElement.textContent).not.toContain("·");
  },
};

/** Nothing left to do: no dot at all, rather than a « 0 ». */
export const ZeroCount: Story = {
  args: {
    ...WithCount.args,
    tabs: [
      { id: "competitions", label: "Compétitions", href: "/competitions" },
      { id: "pronos", label: "Pronos", href: "/mes-pronos", badge: { count: 0, srLabel: "" } },
    ],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("tab", { name: "Pronos" })).toBeVisible();
    await expect(within(canvasElement).queryByText("0")).toBeNull();
  },
};

/** The count and a long label at 320 px: the label is cut, the dot stays whole. */
export const LongTextWithCount: Story = {
  args: {
    label: "Jeu",
    idPrefix: "jeu",
    selected: "a",
    tabs: [
      { id: "a", label: "Toutes les compétitions de la saison", href: "/a" },
      {
        id: "b",
        label: "Mes pronos à faire ce soir",
        href: "/b",
        badge: { count: 12, srLabel: "12 à faire" },
      },
    ],
  },
  decorators: LongText.decorators,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("12")).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};

/** At night, as on the game boards: the white tab on the card blue. */
export const Dark: Story = {
  args: WithCount.args,
  decorators: [
    (Story) => (
      <div className="dark max-w-[390px] bg-game-night p-4">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("tab", { name: "Compétitions" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  },
};
