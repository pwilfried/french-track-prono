import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import { myToPlay, type MyFinal } from "@/application/my-predictions";

import { storyFinal as final, storyNow as now } from "./stories-data";
import { PodiumGaps, ToPlayList } from "./to-play";

const meta = {
  title: "MyPredictions/ToPlay",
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

// Tonight in Lisbon (demo): six finals, from 19:30 to 21:30.
const tonight = [
  final("longueur", "Saut en longueur", 30, "horizontal_jumps", "Lisbonne Démo"),
  final("javelot", "Lancer du javelot", 60, "throws", "Lisbonne Démo"),
  final("400mh", "400 m haies", 90, "hurdles", "Lisbonne Démo"),
  final("hauteur", "Saut en hauteur", 100, "vertical_jumps", "Lisbonne Démo"),
  final("800m", "800 m", 120, "middle", "Lisbonne Démo"),
  final("heptathlon", "Heptathlon", 150, "combined", "Lisbonne Démo"),
];
const day = 24 * 60;
const later = [
  final("lis-100m", "100 m", 3 * day, "sprint", "Lisbonne Démo"),
  final("lis-200m", "200 m", 3 * day + 30, "sprint", "Lisbonne Démo"),
  final("mon-perche", "Saut à la perche", 6 * day, "vertical_jumps", "Monaco Démo"),
  final("rome-5000", "5 000 m", 9 * day, "long", "Rome Démo"),
  final("oslo-marteau", "Lancer du marteau", 12 * day, "throws", "Oslo Démo"),
];

const inLeagues = { free: false, leagueNames: ["Les Potes"], outside: 0, waiting: 0 };
const noLeague = { free: true, leagueNames: [], outside: 0, waiting: 0 };
const manyLeagues = {
  free: false,
  leagueNames: Array.from({ length: 30 }, (_, i) => `Ligue ${i + 1} `.padEnd(40, "x")),
  outside: 0,
  waiting: 0,
};
const view = (toDo: MyFinal[], placed: MyFinal[] = [], scope = inLeagues) =>
  myToPlay(toDo, placed, now, scope);

/** Finals after midnight (#3054): the true date, Sunday 27, in the title and on each line. */
export const NightFinals: Story = {
  render: () => <ToPlayList now={now} view={view([final("nuit-100m", "100 m", 34 * 60 - 10)])} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/dim\. 27 juin/)).toBeVisible();
    await expect(canvas.getByText(/^Finale dim\. 27 05:00, ferme dans/)).toBeVisible();
    await expect(canvas.queryByText(/Demain/)).toBeNull();
  },
};

/** An athlete left a podium tonight, another one later (#3050): each line says who to replace. */
const incomplete = [tonight[0]!, later[2]!].map((f, i): MyFinal => ({
  ...f,
  gaps: [
    {
      eventId: f.eventId,
      athleteId: `a${i}`,
      name: ["Léa Fictive", "Ana-Maria Exemple-Très-Longuement-Nommée"][i]!,
      reason: i === 0 ? "withdrawn" : "not_qualified",
    },
  ],
}));
export const PodiumsToComplete: Story = {
  render: () => <ToPlayList now={now} view={view(incomplete, tonight.slice(1))} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Léa Fictive est forfait, remplace-la.")).toBeVisible();
    await expect(canvas.getByText("À compléter")).toBeVisible();
    await expect(canvas.getByRole("img", { name: "5 podiums posés sur 6" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: /, podium à compléter$/ })).toBeVisible();
    await userEvent.click(canvas.getByText("Monaco Démo"));
    await expect(canvas.getByText(/est non qualifiée, remplace-la\.$/)).toBeVisible();
  },
};

/** The same on the home: two podiums at most, then a link to « Mes pronos ». */
export const GapsOnHome: Story = {
  render: () => <PodiumGaps finals={[...incomplete, { ...incomplete[0]!, eventId: "third" }]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText(/: podium incomplet$/)).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: "1 autre podium à compléter" })).toBeVisible();
  },
};

/** Without a league (#1842): open finals, free predictions, no ring, an invitation to a league. */
export const FreePredictions: Story = {
  render: () => <ToPlayList now={now} view={view(tonight, [], noLeague)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "6 finales ouvertes" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Choisir mes finales" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Créer ma ligue" })).toBeVisible();
    await expect(canvas.queryByRole("img", { name: /podium/ })).toBeNull();
  },
};

/** Nothing placed tonight: the ring at 0/6, « Faire mes 6 podiums » to the first final. */
export const Tonight: Story = {
  render: () => <ToPlayList now={now} view={view([...tonight, ...later])} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Ce soir, Lisbonne Démo")).toBeVisible();
    await expect(canvas.getByRole("heading", { name: "6 podiums à faire" })).toBeVisible();
    await expect(canvas.getByRole("img", { name: "0 podium posé sur 6" })).toBeVisible();
    await expect(canvas.getByText("Première fermeture dans 30 min")).toBeVisible();
    const start = canvas.getByRole("link", { name: /Faire mes 6 podiums/ });
    await expect(start).toHaveAttribute(
      "href",
      `/epreuves/longueur?soiree=${encodeURIComponent(tonight.map((f) => f.eventSlug).join(","))}`,
    );
    await expect(start.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    const line = canvas.getByRole("link", { name: "Lancer du javelot femmes, podium à faire" });
    await expect(line).toHaveAttribute("href", "/epreuves/javelot");
    await expect(line.getBoundingClientRect().height).toBeGreaterThanOrEqual(52);
    await expect(canvas.getByText("Finale 20:10, ferme dans 1 h")).toBeVisible();
    // Each final wears the animal of its family.
    for (const animal of ["kangourou", "ours", "impala", "chat", "lievre", "renard"]) {
      await expect(canvasElement.querySelector(`[data-animal="${animal}"]`)).not.toBeNull();
    }
    await expect(
      canvas.getByRole("link", { name: /Voir toutes les finales ouvertes/ }),
    ).toHaveAttribute("href", "/competitions");
  },
};

/** Two podiums placed: the ring moves on, their lines say « Posé », the button counts four. */
export const PartlyPlaced: Story = {
  render: () => (
    <ToPlayList now={now} view={view([...tonight.slice(2), ...later], tonight.slice(0, 2))} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("img", { name: "2 podiums posés sur 6" })).toBeVisible();
    await expect(canvas.getAllByText("Posé")).toHaveLength(2);
    await expect(canvas.getByRole("link", { name: /Faire mes 4 podiums/ })).toHaveAttribute(
      "href",
      `/epreuves/400mh?soiree=${encodeURIComponent("400mh,hauteur,800m,heptathlon")}`,
    );
  },
};

/** Everything placed tonight: « Tout est posé », no button. */
export const AllPlaced: Story = {
  render: () => <ToPlayList now={now} view={view(later, tonight)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Tout est posé" })).toBeVisible();
    await expect(canvas.queryByRole("link", { name: /Faire mes/ })).not.toBeInTheDocument();
    await expect(canvas.getAllByText("Posé")).toHaveLength(6);
  },
};

/** Everything open is placed, three finals wait for their rounds (#3145): not « Tout est posé ». */
export const PlacedSoFar: Story = {
  render: () => <ToPlayList now={now} view={view([], tonight, { ...inLeagues, waiting: 3 })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Posé pour l'instant" })).toBeVisible();
    await expect(
      canvas.getByText("3 finales ouvrent quand les tours précédents sont terminés."),
    ).toBeVisible();
    await expect(canvas.queryByText("Tout est posé")).toBeNull();
  },
};

/** Only a final still closed (#3145): nothing to play for now, and why. */
export const OnlyWaiting: Story = {
  render: () => <ToPlayList now={now} view={view([], [], { ...inLeagues, waiting: 1 })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText(
        "Rien à jouer pour l'instant. 1 finale ouvre quand les tours précédents sont terminés.",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir les épreuves" })).toBeVisible();
  },
};

/** Under one hour: the tag of that final turns red, the others stay gold. */
export const Urgent: Story = {
  render: () => (
    <ToPlayList now={now} view={view([final("100m", "100 m", 8), final("200m", "200 m", 120)])} />
  ),
  play: async ({ canvasElement }) => {
    const tags = within(canvasElement).getAllByText("À faire");
    await expect(tags[0]).toHaveClass(/bg-game-action/);
    await expect(tags[1]).toHaveClass(/bg-game-gold/);
  },
};

/**
 * « Plus tard » folded: two competitions, then « 2 autres compétitions »; a tap unfolds one, its
 * finals with their day and hour, another folds it again.
 */
export const Later: Story = {
  render: () => <ToPlayList now={now} view={view([...tonight, ...later])} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lisbon = canvas.getByText("Lisbonne Démo", { selector: "summary span" });
    const card = lisbon.closest("details")!;
    await expect(card).not.toHaveAttribute("open");
    await expect(within(card).getByText("2 finales")).toBeVisible();
    await expect(canvas.getByText("Monaco Démo")).toBeVisible();
    await expect(
      canvas.getByRole("link", { name: /2 autres compétitions, 2 finales/ }),
    ).toHaveAttribute("href", "/mes-pronos?puce=a-jouer&tout=1");
    await userEvent.click(lisbon);
    await expect(card).toHaveAttribute("open");
    const line = within(card).getByRole("link", { name: /100\s+m femmes/ });
    await expect(line).toHaveAttribute("href", "/epreuves/lis-100m");
    await expect(line.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(lisbon);
    await expect(card).not.toHaveAttribute("open");
  },
};

/** « Plus tard » with every competition (`?tout=1`). */
export const LaterAll: Story = {
  render: () => <ToPlayList now={now} view={view([...tonight, ...later])} all />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Oslo Démo")).toBeVisible();
    await expect(canvas.queryByText(/autres compétitions/)).not.toBeInTheDocument();
  },
};

/** Empty: no open final, a way to the events. */
export const Empty: Story = {
  render: () => <ToPlayList now={now} view={view([])} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/tous tes podiums sont posés/)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Voir les épreuves" })).toHaveAttribute(
      "href",
      "/competitions",
    );
  },
};

/** Long texts at 320 px: long events and competitions wrap, nothing overflows. */
export const LongText: Story = {
  decorators: [
    (Story) => (
      <div className="max-w-[320px]">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <ToPlayList
      now={now}
      view={view(
        [
          final(
            "relais",
            "Relais 4 x 400 m mixte sur piste couverte",
            30,
            null,
            "Championnats du monde en salle de démonstration",
          ),
          final(
            "lointain",
            "3 000 m steeple",
            5 * day,
            "long",
            "Grand Prix international de démonstration de Lisbonne",
          ),
        ],
        [],
        manyLeagues,
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const root = canvasElement.firstElementChild!.firstElementChild!;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
    // A relay wears the hare, the mascot.
    await expect(canvasElement.querySelector('[data-animal="lievre"]')).not.toBeNull();
  },
};
