import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { CatalogueFilterSheet } from "./catalogue-filter-sheet";
import { CatalogueFilters, type FilterChip } from "./catalogue-filters";
import { DEFAULT_CATALOGUE_PARAMS } from "@/domain/manager-catalogue";

const chip = (name: string, active = false): FilterChip => ({
  key: name,
  name,
  href: "#",
  active,
});

const base = {
  families: {
    label: "Famille",
    chips: [
      chip("Sprint 12", true),
      chip("Demi-fond/fond 8"),
      chip("Concours, 1 manquant 20"),
      chip("Lancers, 2 manquants 5"),
    ],
  },
  clear: null,
};

const meta = {
  title: "Manager/CatalogueFilters",
  parameters: { nextjs: { appDirectory: true } },
  component: CatalogueFilters,
  decorators: [
    (Story) => (
      <div className="w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CatalogueFilters>;

export default meta;
type Story = StoryObj<typeof meta>;

/** No filter beyond the default ones: no clear link, the family chips wrap. */
export const None: Story = {
  args: base,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.queryByText("Effacer les filtres")).toBeNull();
    await expect(c.getByText("Sprint 12")).toHaveAttribute("aria-current", "page");
  },
};

/** A filter that leaves the list empty: the clear link is the way out. */
export const WithClear: Story = {
  args: { ...base, clear: { name: "Effacer les filtres", href: "#" } },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText("Effacer les filtres")).toBeVisible();
  },
};

/** A long family label stays inside 320 px. */
export const LongLabel: Story = {
  args: {
    ...base,
    families: {
      label: "Famille",
      chips: [chip("Demi-fond/fond, 1 F et 1 H manquants, 3 sur 4 posés 120")],
    },
  },
  decorators: [
    (Story) => (
      <div className="w-[320px]">
        <Story />
      </div>
    ),
  ],
};

const sheet = {
  leagueId: "league",
  query: "",
  params: { ...DEFAULT_CATALOGUE_PARAMS, family: "sprint" as const },
  total: 12,
  disciplines: ["100 m", "200 m", "400 m"],
  showBudget: true,
  showBids: true,
  countAction: async (data: FormData) => (data.get("sexe") === "F" ? 4 : 12),
};

/** Picking in the sheet counts the athletes without leaving the page. */
export const Sheet: StoryObj<typeof CatalogueFilterSheet> = {
  render: (args) => (
    <div className="w-[390px] bg-background p-4">
      <CatalogueFilterSheet {...args} />
    </div>
  ),
  args: sheet,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Filtres" }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole("dialog");
    const d = within(dialog);
    await expect(d.getByText("200 m")).toBeVisible();
    await userEvent.click(d.getByLabelText("Femmes"));
    await expect(await d.findByRole("button", { name: "Voir les 4 athlètes" })).toBeVisible();
  },
};

/** Filters on: the button says how many. */
export const SheetWithFilters: StoryObj<typeof CatalogueFilterSheet> = {
  render: Sheet.render,
  args: { ...sheet, params: { ...sheet.params, sex: "F", inBudget: true } },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("button", { name: "Filtres, 2 actifs" }),
    ).toBeVisible();
  },
};

/** Dark theme: the chips that are off keep a visible outline (#2267). */
export const SheetWithFiltersDark: StoryObj<typeof CatalogueFilterSheet> = {
  ...SheetWithFilters,
  decorators: [
    (Story) => (
      <div className="dark game-night min-h-screen bg-game-page">
        <Story />
      </div>
    ),
  ],
};
