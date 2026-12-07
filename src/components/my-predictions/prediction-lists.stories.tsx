import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, within } from "storybook/test";

import type { MyFinal, MyPlacedPrediction, MyScoredPrediction } from "@/application/my-predictions";
import { ErrorNotice } from "@/components/error-notice";
import { messages } from "@/app/messages.fr";

import { PlacedList, ScoredList, ToDoList } from "./prediction-lists";

// Invented athletes and competitions. 19:00 Paris on the evening of the stories.
const now = new Date("2027-06-25T17:00:00Z");
const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000).toISOString();

const final = (
  id: string,
  discipline: string,
  minutes: number,
  competition = "Meeting Démo",
): MyFinal => ({
  eventId: id,
  eventSlug: id,
  competitionSlug: competition.toLowerCase().replace(/\W+/g, "-"),
  competitionName: competition,
  discipline,
  gender: "F",
  startsAt: at(minutes + 10),
  lockAt: at(minutes),
});

const pending = (name: string | null) => ({ name, hit: "pending" as const, place: null });

const meta = {
  title: "MyPredictions/PredictionLists",
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** « À faire »: two finals locking tonight (one in 42 min, in red), one in three days, compact. */
export const ToDo: Story = {
  render: () => (
    <ToDoList
      now={now}
      tick={false}
      finals={[
        final("100m", "100 m", 42),
        final("hauteur", "Saut en hauteur", 150),
        final("800m", "800 m", 3 * 24 * 60),
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("timer")[0]).toHaveTextContent("42 min");
    const predict = canvas.getAllByRole("link", { name: "Pronostiquer" });
    await expect(predict).toHaveLength(2);
    await expect(predict[0]).toHaveAttribute("href", "/epreuves/100m");
    await expect(predict[0]!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getByText("Plus tard")).toBeVisible();
    await expect(canvas.getByRole("link", { name: /800\s+m femmes/ })).toHaveAttribute(
      "href",
      "/epreuves/800m",
    );
  },
};

/** « À faire » empty: everything is posed. */
export const ToDoEmpty: Story = {
  render: () => <ToDoList now={now} finals={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByText(/tous tes podiums sont posés/)).toBeVisible();
  },
};

const placed = (f: MyFinal, jokers: MyPlacedPrediction["jokers"] = []): MyPlacedPrediction => ({
  ...f,
  picks: [pending("Démo Gazelle"), pending("Démo Foulée"), pending(null)],
  jokers,
});

/** « Posés »: tonight, one with « Double » played, editable until its lock; one already locked. */
export const Placed: Story = {
  render: () => (
    <PlacedList
      now={now}
      evenings={[
        {
          day: "2027-06-25",
          lines: [
            placed(final("100m", "100 m", 42), ["double"]),
            placed(final("400m", "400 m", -5)),
          ],
        },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ce soir · Meeting Démo")).toBeVisible();
    await expect(canvas.getByText("🔥 Double joué")).toBeVisible();
    await expect(canvas.getByText("Modifiable jusqu'à 19:42")).toBeVisible();
    await expect(canvas.getByText("Verrouillé, en attente du résultat")).toBeVisible();
    const edit = canvas.getByRole("link", { name: "Modifier" });
    await expect(edit).toHaveAttribute("href", "/epreuves/100m");
    await expect(edit.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(canvas.getAllByText("Autre athlète")).toHaveLength(2);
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
              final("400m", "400 m", -23 * 60),
              4,
              [
                { name: "Démo Gazelle", hit: "misplaced", place: 2 },
                { name: "Démo Foulée", hit: "misplaced", place: 1 },
                { name: "Démo Envol", hit: "missed", place: 6 },
              ],
              { kind: "podium", onPodium: 2, exact: 0 },
            ),
            scoredLine(
              final("hauteur", "Saut en hauteur", -22 * 60),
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
    await expect(canvas.getByText("Hier soir · Meeting Démo")).toBeVisible();
    await expect(canvas.getByText("+31 pts")).toBeVisible();
    await expect(canvas.getByText("Podium parfait 🎯")).toBeVisible();
    await expect(canvas.getByText("2 sur le podium, pas à la bonne marche")).toBeVisible();
    await expect(canvas.getByText("Personne sur le podium")).toBeVisible();
    await expect(canvas.getAllByText("bonne place")).toHaveLength(3);
    await expect(canvas.getAllByText("sur le podium, mauvaise place")).toHaveLength(2);
    await expect(canvas.getAllByText("absent du podium")).toHaveLength(4);
    await expect(canvas.getByText("· 2e")).toBeVisible();
    await expect(canvas.getByText("🔥 Double joué : +54 pts dans ta ligue")).toBeVisible();
    await expect(canvas.getByText("💣 Sabotage joué")).toBeVisible();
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
