import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { NO_ATHLETE_FILTER, type AthleteListItem } from "@/domain/athlete-list";

import { AthleteFilters } from "./athlete-filters";
import { AthleteRow } from "./athlete-row";
import { AthletesEmpty } from "./athletes-empty";

// Fictitious athletes: no real name in the stories.
const athlete = (over: Partial<AthleteListItem>): AthleteListItem => ({
  athleteId: "a1",
  slug: "lea-fictive",
  name: "Léa Fictive",
  countryCode: "FRA",
  gender: "F",
  discipline: "400 m haies",
  family: "hurdles",
  pb: "52.40",
  sb: "53.10",
  price: 24,
  races: 6,
  scheduled: 11,
  ...over,
});

const list: AthleteListItem[] = [
  athlete({}),
  athlete({
    athleteId: "a2",
    slug: "jo-exemple",
    name: "Jo Exemple",
    countryCode: "KEN",
    gender: "M",
    discipline: "1500 m",
    family: "middle",
    pb: "3:29.10",
    sb: null,
    price: 12,
    races: 1,
    scheduled: 8,
  }),
  athlete({
    athleteId: "a3",
    slug: "ana-demo-longnom",
    name: "Anastasia Démonstration-Grandepiste",
    countryCode: "POL",
    discipline: "Lancer du marteau",
    family: "throws",
    pb: "79.10",
    sb: "77.30",
    price: 9,
    races: 0,
    scheduled: 0,
  }),
];

function Screen({
  items,
  filters = NO_ATHLETE_FILTER,
}: {
  items: AthleteListItem[];
  filters?: typeof NO_ATHLETE_FILTER;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="px-4">
        <AthleteFilters filters={filters} season="2025-26" />
      </div>
      {items.length === 0 ? (
        <AthletesEmpty
          query={filters.query}
          clearSearchHref="/athletes"
          removeFiltersHref={filters.level || filters.sex ? "/athletes" : null}
        />
      ) : (
        <ul>
          {items.map((a) => (
            <li key={a.athleteId}>
              <AthleteRow
                athlete={a}
                href={`/athletes/${a.slug}`}
                level={filters.level}
                season="2025-26"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const meta = {
  title: "Athletes/AthletesList",
  component: Screen,
  args: { items: list },
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page py-3 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Screen>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The list: singlet, name, event, record and season best, price and participation; « Régulière »
 * from 50 %, copper below 25 %, « pas encore » without a season best.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByRole("link", { name: /cote \d+ crédits/ });
    await expect(rows).toHaveLength(3);
    await expect(rows[0]).toHaveAccessibleName(
      "FRA, Léa Fictive, 400\u00a0m haies femmes, record perso 52.40, meilleure marque de la saison 53.10, cote 24 crédits, participation toutes compétitions 55 % en 2025-26",
    );
    await expect(rows[0]).toHaveTextContent("Régulière");
    await expect(rows[1]).toHaveTextContent("pas encore");
    await expect(within(rows[1]).getByText("13 %").parentElement!.className).toContain("copper");
    await expect(rows[2]).toHaveTextContent("participation inconnue");
    for (const row of rows) {
      await expect(row.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** The filters open in a sheet; « Filtres » turns gold with the number of filters on. */
export const ActiveFilters: Story = {
  args: {
    filters: { ...NO_ATHLETE_FILTER, sex: "F", level: "tour_gold" },
    items: [list[0]!],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Filtres, 2 actifs" });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // A level chosen sorts by the participation in it.
    await expect(canvas.getByLabelText("Trier par")).toHaveValue("participation");
    await expect(canvas.getByRole("link", { name: /Tour Gold 55 %/ })).toBeVisible();
    await userEvent.click(button);
    const sheet = within(canvasElement.ownerDocument.body).getByRole("dialog");
    const women = within(sheet).getByRole("button", { name: "Femmes" });
    await expect(women).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(women);
    await expect(women).toHaveAttribute("aria-pressed", "false");
    await expect(
      within(sheet).getByRole("group", { name: "Niveau couru en 2025-26" }),
    ).toBeVisible();
  },
};

/** Nobody at this name: the way out, never a dead end. */
export const NoResult: Story = {
  args: {
    items: [],
    filters: { ...NO_ATHLETE_FILTER, query: "zzz", sex: "M" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Personne à ce nom" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Effacer la recherche" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Retirer les filtres" })).toBeVisible();
  },
};
