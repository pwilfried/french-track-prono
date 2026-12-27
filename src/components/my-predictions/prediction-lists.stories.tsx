import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { MyFinal, MyPlacedPrediction, MyScoredPrediction } from "@/application/my-predictions";
import { ErrorNotice } from "@/components/error-notice";
import { messages } from "@/app/messages.fr";

import { PlacedList, ScoredList } from "./prediction-lists";
import { storyFinal as final, storyNow as now } from "./stories-data";

const pending = (name: string | null) => ({ name, hit: "pending" as const, place: null });

const meta = {
  title: "MyPredictions/PredictionLists",
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-night p-4 text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const placed = (f: MyFinal, jokers: MyPlacedPrediction["jokers"] = []): MyPlacedPrediction => ({
  ...f,
  picks: [pending("Démo Gazelle"), pending("Démo Foulée"), pending(null)],
  jokers,
});

/**
 * « Posés »: tonight, one with « Double » played, editable until its lock; one already locked.
 * Compact cards: the animal, the event, « Modifier », the three steps of the podium.
 */
export const Placed: Story = {
  render: () => (
    <PlacedList
      now={now}
      evenings={[
        {
          day: "2027-06-25",
          lines: [
            placed(final("100m", "100 m", 42), ["double"]),
            placed(final("javelot", "Lancer du javelot", -5, "throws")),
          ],
        },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ce soir, Meeting Démo")).toBeVisible();
    await expect(canvas.getByText("Double joué, modifiable jusqu'à 19:42")).toBeVisible();
    await expect(canvas.getAllByText("1er : Démo Gazelle")).toHaveLength(2);
    await expect(canvasElement.querySelector('[data-animal="ours"]')).not.toBeNull();
    await expect(canvas.getByText("Verrouillé, en attente du résultat")).toBeVisible();
    const edit = canvas.getByRole("link", { name: "Modifier" });
    await expect(edit).toHaveAttribute("href", "/epreuves/100m");
    await expect(edit.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getAllByText("Autre athlète", { exact: true })).toHaveLength(2);
    await expect(canvas.queryAllByRole("link", { name: "Modifier" })).toHaveLength(1);
  },
};

/** « Posés » empty: a way to the events. */
export const PlacedEmpty: Story = {
  render: () => <PlacedList now={now} evenings={[]} />,
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole("link", { name: "Voir les épreuves" }),
    ).toHaveAttribute("href", "/competitions");
  },
};

const scoredLine = (
  f: MyFinal,
  points: number,
  picks: MyScoredPrediction["picks"],
  headline: MyScoredPrediction["headline"],
  jokers: MyScoredPrediction["jokers"] = [],
): MyScoredPrediction => ({ ...f, picks, points, headline, jokers });

/**
 * « Corrigés »: a perfect podium with « Double », two on the podium at the wrong step (real
 * places in grey), nobody on the podium with « Sabotage »; the total of the evening.
 */
export const Scored: Story = {
  render: () => (
    <ScoredList
      now={now}
      evenings={[
        {
          day: "2027-06-24",
          total: 31,
          lines: [
            scoredLine(
              final("100m", "100 m", -24 * 60),
              27,
              [
                { name: "Démo Sprint", hit: "exact", place: 1 },
                { name: "Démo Éclair", hit: "exact", place: 2 },
                { name: "Démo Fusée", hit: "exact", place: 3 },
              ],
              { kind: "perfect" },
              [{ joker: "double", points: 54 }],
            ),
            scoredLine(
              final("disque", "Lancer du disque", -23 * 60, "throws"),
              4,
              [
                { name: "Démo Gazelle", hit: "misplaced", place: 2 },
                { name: "Démo Foulée", hit: "misplaced", place: 1 },
                { name: "Démo Envol", hit: "missed", place: 6 },
              ],
              { kind: "podium", onPodium: 2, exact: 0 },
            ),
            scoredLine(
              final("hauteur", "Saut en hauteur", -22 * 60, "vertical_jumps"),
              0,
              [
                { name: "Démo Perche", hit: "missed", place: null },
                { name: null, hit: "missed", place: null },
                { name: "Démo Bond", hit: "missed", place: 9 },
              ],
              { kind: "none" },
              [{ joker: "sabotage", points: null }],
            ),
          ],
        },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Hier soir, Meeting Démo")).toBeVisible();
    await expect(canvas.getByText("+31 pts")).toBeVisible();
    await expect(canvas.getByText("Podium parfait")).toBeVisible();
    await expect(canvas.getByText("2 sur le podium, pas à la bonne marche")).toBeVisible();
    await expect(canvas.getByText("Personne sur le podium")).toBeVisible();
    await expect(canvas.getAllByText("bonne place")).toHaveLength(3);
    await expect(canvas.getAllByText("sur le podium, mauvaise place")).toHaveLength(2);
    await expect(canvas.getAllByText("absent du podium")).toHaveLength(4);
    await expect(canvas.getByText("Double joué : +54 pts dans ta ligue")).toBeVisible();
    await expect(canvas.getByText("Sabotage joué")).toBeVisible();
    // The points in a pill: green when won, grey otherwise; each line opens its event.
    await expect(canvas.getByText("+27 pts")).toHaveClass(/bg-game-win/);
    await expect(canvas.getByText("0 pt")).toHaveClass(/bg-game-tile/);
    await expect(canvas.getByRole("link", { name: /Saut en hauteur/ })).toHaveAttribute(
      "href",
      "/epreuves/hauteur",
    );
  },
};

/** A cancelled final (#2302): « annulée », why, and the joker back in the hand; never « 0 pt ». */
export const ScoredCancelled: Story = {
  render: () => (
    <ScoredList
      now={now}
      evenings={[
        {
          day: "2026-09-12",
          total: 0,
          lines: [
            scoredLine(
              {
                ...final("perche", "Saut à la perche", -60, "vertical_jumps"),
                cancellation: { reason: "weather", note: null },
              },
              0,
              [
                { name: "Démo Perche", hit: "pending", place: null },
                { name: "Démo Envol", hit: "pending", place: null },
                { name: "Démo Bond", hit: "pending", place: null },
              ],
              { kind: "none" },
              [{ joker: "double", points: null }],
            ),
          ],
        },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const line = within(within(canvasElement).getByRole("link", { name: /Saut à la perche/ }));
    await expect(line.getByText("annulée")).toBeVisible();
    await expect(line.getByText("Orage ou météo")).toBeVisible();
    await expect(line.getByText("Joker Double rendu")).toBeVisible();
    await expect(line.queryByText("0 pt")).toBeNull();
    await expect(line.queryByText("Personne sur le podium")).toBeNull();
  },
};

/** « Corrigés » empty. */
export const ScoredEmpty: Story = {
  render: () => <ScoredList now={now} evenings={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/Pas encore de points/)).toBeVisible();
  },
};

/** Error: a chip that cannot be read, with a way to try again. */
export const Failed: Story = {
  render: () => (
    <ErrorNotice retryHref="/mes-pronos?puce=poses" message={messages.myPredictions.unavailable} />
  ),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("alert")).toBeVisible();
  },
};

/** Long texts at 320 px: a long event, competition and athlete name wrap, nothing overflows. */
export const LongText: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <PlacedList
      now={now}
      evenings={[
        {
          day: "2027-06-25",
          lines: [
            {
              ...placed(
                final(
                  "relais",
                  "Relais 4 x 400 m haies sur piste couverte",
                  42,
                  "relay",
                  "Championnats du monde en salle de démonstration",
                ),
                ["all_or_nothing", "safety_net"],
              ),
              picks: [
                pending("Démo Athlète Au Nom Particulièrement Long Pour Voir"),
                pending("Démo Foulée"),
                pending("Démo Gazelle"),
              ],
            },
          ],
        },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const root = canvasElement.querySelector("ul")!;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};
