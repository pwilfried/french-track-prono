import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { DisciplineFamily } from "@/domain/discipline";
import { lineupPlaces, type LineupPlace } from "@/domain/manager-lineup";
import type { ManagerFamilyCount } from "@/domain/manager-rules";

import { EmptySpot, PlacedSpot, StadiumMap } from "./stadium";

/** A discipline of each family, for invented athletes with long names. */
const DISCIPLINE: Record<LineupPlace, { name: string; family: DisciplineFamily }> = {
  sprint: { name: "110 m haies", family: "hurdles" },
  distance: { name: "3000 m steeple", family: "long" },
  field: { name: "Lancer du marteau", family: "throws" },
  jumps: { name: "Saut à la perche", family: "vertical_jumps" },
  throws: { name: "Lancer du marteau", family: "throws" },
};

/** Six layouts of #2099: three or four families, one to three places each. */
const LAYOUTS = ([3, 4] as ManagerFamilyCount[]).flatMap((families) =>
  [1, 2, 3].map((perFamily) => ({ families, perFamily })),
);

/** The stadium on a 320 px and a 390 px screen, less the margins of the page. */
const WIDTHS = [288, 358];

function Layout({
  families,
  perFamily,
  width,
}: {
  families: ManagerFamilyCount;
  perFamily: number;
  width: number;
}) {
  const places = lineupPlaces({ families, perFamily });
  return (
    <div style={{ width }} data-layout={`${families}x${perFamily}-${width}`}>
      <p className="pb-1 text-sm font-semibold">{`${families} × ${perFamily}, ${width} px`}</p>
      <StadiumMap
        label={`${families} × ${perFamily}`}
        places={places}
        spots={places.map((place, i) =>
          i % 3 === 2 ? (
            <EmptySpot key={i} fillable={i % 2 === 0} />
          ) : (
            <PlacedSpot
              key={i}
              label={`Athlète ${i}`}
              note={i === 0 ? "R Démo Maximilienne T 13,40" : undefined}
              form={
                i % 3 === 0
                  ? undefined
                  : i % 3 === 1
                    ? { average: 87, form: [null, 40, 120, null, 95] }
                    : { average: 0, form: [null, null, null, null, null] }
              }
              athlete={{
                name: `Démo Anne-Charlotte Vandenberghe-Okonkwo ${i}`,
                discipline: DISCIPLINE[place].name,
                family: DISCIPLINE[place].family,
                countryCode: i % 2 ? "FRA" : "KEN",
              }}
            />
          ),
        )}
      />
    </div>
  );
}

const meta = {
  title: "Manager/Stadium",
  component: StadiumMap,
  parameters: { layout: "padded" },
} satisfies Meta<typeof StadiumMap>;

export default meta;
type Story = StoryObj<typeof meta>;

const overlap = (a: DOMRect, b: DOMRect) =>
  a.left < b.right - 0.5 &&
  b.left < a.right - 0.5 &&
  a.top < b.bottom - 0.5 &&
  b.top < a.bottom - 0.5;

/**
 * The stadium built from the families and their places (#2099): every layout, at 320 and 390 px,
 * long names included. No card overlaps another or leaves the stadium.
 */
export const EveryLayout: Story = {
  args: { label: "", places: [], spots: [] },
  render: () => (
    <div className="flex flex-wrap gap-6">
      {WIDTHS.flatMap((width) =>
        LAYOUTS.map((l) => (
          <Layout key={`${l.families}-${l.perFamily}-${width}`} {...l} width={width} />
        )),
      )}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const { families, perFamily } of LAYOUTS) {
      const stadiums = canvas.getAllByRole("list", { name: `${families} × ${perFamily}` });
      await expect(stadiums).toHaveLength(WIDTHS.length);
      for (const stadium of stadiums) {
        const blocks = within(stadium).getAllByRole("list", {
          name: /^(Sprint et haies|Demi-fond et fond|Concours|Sauts|Lancers)$/,
        });
        await expect(blocks).toHaveLength(families);
        const cards = blocks.flatMap((f) =>
          [...f.children].map((li) => li.getBoundingClientRect()),
        );
        await expect(cards).toHaveLength(families * perFamily);
        const box = stadium.getBoundingClientRect();
        for (const [i, a] of cards.entries()) {
          await expect(a.left).toBeGreaterThanOrEqual(box.left);
          await expect(a.right).toBeLessThanOrEqual(box.right);
          for (const b of cards.slice(i + 1)) await expect(overlap(a, b)).toBe(false);
        }
      }
    }
  },
};

/** Four families of three places: twelve starters, the stadium grows taller. */
export const TwelvePlaces: Story = {
  args: { label: "", places: [], spots: [] },
  render: () => <Layout families={4} perFamily={3} width={358} />,
};

/** Every place empty, as the preview of the back-office shows it. */
export const Empty: Story = {
  args: {
    label: "Aperçu du stade",
    places: lineupPlaces({ families: 3, perFamily: 2 }),
    spots: lineupPlaces({ families: 3, perFamily: 2 }).map((_, i) => (
      <EmptySpot key={i} fillable />
    )),
  },
};
