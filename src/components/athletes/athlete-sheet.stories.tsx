import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, userEvent, within } from "storybook/test";

import type { AthleteSeasons } from "@/application/browse-athletes";
import type { AthleteSheet, SheetRecord } from "@/domain/athlete";
import { participationBySeason } from "@/domain/athlete-list";

import { AthleteSheetView } from "./athlete-sheet";

const record = (
  discipline: string,
  kind: "pr" | "sb",
  mark: string,
  date: string,
  meeting: string | null = "Meeting de démo",
): SheetRecord => ({ discipline, kind, mark, date, meeting });

// A fictitious athlete: no real name in the stories.
const sheet: AthleteSheet = {
  athleteId: "a1",
  slug: "lea-fictive",
  name: "Léa Fictive",
  countryCode: "FRA",
  gender: "F",
  disciplines: ["100 m"],
  managerPrice: 18,
  records: [
    { ...record("100 m", "pr", "10.95", "2025-07-14", "Paris"), source: "wikidata" },
    { ...record("100 m", "sb", "11.02", "2026-06-20", "Rome"), source: "world_athletics" },
  ],
};

const participation: AthleteSeasons = {
  seasons: participationBySeason(
    [
      { season: 2024, level: "diamond_league", races: 4, scheduled: 13 },
      { season: 2025, level: "diamond_league", races: 5, scheduled: 14 },
      { season: 2025, level: "championship", races: 1, scheduled: 2 },
      { season: 2026, level: "diamond_league", races: 6, scheduled: 15 },
      { season: 2026, level: "championship", races: 2, scheduled: 2 },
      { season: 2026, level: "tour_gold", races: 3, scheduled: 4 },
      { season: 2026, level: "france_elite", races: 1, scheduled: 1 },
      { season: 2027, level: "diamond_league", races: 1, scheduled: 1 },
    ],
    [2024, 2025, 2026, 2027],
  ),
  currentSeason: 2027,
  gamesPlayed: 1,
  referenceSeason: 2026,
};

const meta = {
  title: "Athletes/AthleteSheet",
  component: AthleteSheetView,
  args: {
    sheet,
    season: 2026,
    back: { href: "/epreuves/f-100m#podium", to: "podium" },
    families: { "100 m": "sprint", "200 m": "sprint", "400 m": "sprint" },
    level: "high",
    participation,
    retryHref: "/athletes/lea-fictive",
  },
  decorators: [
    (Story) => (
      <div className="max-w-[390px] bg-game-page text-game-ink">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AthleteSheetView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Complete: singlet, price, Record and Saison tiles, participation by season, price factors. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Léa Fictive");
    await expect(canvasElement.querySelector("svg[data-country='FRA']")).not.toBeNull();
    await expect(canvas.getByText("Cote Manager : 18 crédits")).toBeInTheDocument();
    await expect(canvas.getByText("10.95")).toBeVisible();
    await expect(canvas.getByText("Source : Wikidata")).toBeVisible();
    // The source alone: no mark is said to be checked or not (#2500).
    await expect(canvas.getByText("Source : World Athletics")).toBeVisible();
    await expect(canvas.queryByText(/vérifi/)).toBeNull();
    // The reference season is open; « Régulière » from 50 %.
    await expect(canvas.getByRole("tab", { selected: true })).toHaveTextContent("2025-26");
    await expect(canvas.getByText("Régulière")).toBeVisible();
    await expect(canvas.getByText("6 sur 15")).toBeVisible();
    await expect(canvas.getByText("Haut")).toBeVisible();
    await expect(canvas.getByText("55 % en 2025-26")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Retour à mon podium" })).toHaveAttribute(
      "href",
      "/epreuves/f-100m#podium",
    );
    await expect(canvas.queryByText(/naissance|\d+ ans\b/)).toBeNull();
  },
};

/** The season tabs: four seasons; the current one says it does not count in the price yet. */
export const CurrentSeason: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tab = canvas.getByRole("tab", { name: "2026-27" });
    await userEvent.click(tab);
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getAllByRole("tab")).toHaveLength(4);
    await expect(
      canvas.getByText(
        /Saison en cours : 1 compétition jouée\. Elle ne compte pas encore dans la cote\./,
      ),
    ).toBeVisible();
  },
};

/** Several disciplines: the main one in the tiles, the others in quieter lines. */
export const SeveralDisciplines: Story = {
  args: {
    back: { href: "/athletes?tri=nom", to: "athletes" },
    sheet: {
      ...sheet,
      disciplines: ["100 m", "200 m", "400 m"],
      records: [
        ...sheet.records,
        record("200 m", "pr", "22.30", "2024-08-02", "Lyon"),
        record("200 m", "sb", "22.41", "2026-07-10", "Marseille"),
        {
          discipline: "400 m",
          kind: "pr",
          mark: "51.20",
          date: null,
          meeting: null,
          source: "world_athletics",
        },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const others = canvas.getByRole("region", { name: "Ses autres épreuves" });
    await expect(within(others).getAllByRole("listitem")).toHaveLength(2);
    await expect(within(others).getByText("Lyon, 2024")).toBeVisible();
    // Neither place nor date: the source.
    await expect(within(others).getByText("Source : World Athletics")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Retour aux athlètes" })).toHaveAttribute(
      "href",
      "/athletes?tri=nom",
    );
  },
};

/** Outdoor and indoor marks of the main discipline, both visible at once (#1968). */
export const OutdoorAndIndoor: Story = {
  args: {
    back: { href: "/athletes", to: "athletes" },
    sheet: {
      ...sheet,
      records: [
        ...sheet.records,
        { ...record("100 m", "pr", "11.20", "2026-02-10", "Metz"), surface: "indoor" },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Plein air")).toBeVisible();
    await expect(canvas.getByText("Salle")).toBeVisible();
    await expect(canvas.getByLabelText("record perso salle : 11.20")).toBeVisible();
    await expect(canvas.getByLabelText("record perso plein air : 10.95")).toBeVisible();
    await expect(canvas.getAllByText(/PB : record perso/)).toHaveLength(1);
  },
};

/** Empty: no mark nor race known; the price tiles say « Inconnu ». */
export const Empty: Story = {
  args: {
    sheet: { ...sheet, managerPrice: 6, records: [] },
    level: "unknown",
    participation: {
      ...participation,
      seasons: participationBySeason([], [2024, 2025, 2026, 2027]),
    },
    back: { href: "/manager/l1/catalogue", to: "mercato" },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Aucune marque enregistrée")).toBeVisible();
    await expect(
      canvas.getByText(/Aucune course connue sur les quatre dernières saisons/),
    ).toBeVisible();
    await expect(canvas.getByText("Inconnu")).toBeVisible();
    await expect(canvas.getByText("aucune course connue")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Retour au mercato" })).toBeVisible();
  },
};

export const Loading: Story = {
  args: { sheet: undefined, status: "loading" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("status")).toHaveAccessibleName(
      "Chargement de la fiche…",
    );
  },
};

export const Error: Story = {
  args: { sheet: undefined, status: "error" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Fiche indisponible");
    await expect(canvas.getByRole("link", { name: "Réessayer" })).toHaveAttribute(
      "href",
      "/athletes/lea-fictive",
    );
  },
};

/** A long name and a long meeting wrap instead of overflowing at 390 px. */
export const LongText: Story = {
  args: {
    sheet: {
      ...sheet,
      name: "Vandenbroucke-Kerguelen de la Grande Piste",
      disciplines: ["3000 m steeple"],
      records: [
        record(
          "3000 m steeple",
          "pr",
          "9:05.12",
          "2025-08-30",
          "Meeting international de démonstration de la Grande Piste",
        ),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { level: 1 })).toHaveTextContent("Grande Piste");
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

/** The season best of a start list PDF: its source, never the day the PDF was read (#3342). */
export const SeasonBestOfAStartList: Story = {
  args: {
    sheet: {
      ...sheet,
      records: [{ ...record("100 m", "sb", "11.02", "2026-06-20", null), source: "start_list" }],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText("Source : liste de départ")).toBeVisible();
    await expect(canvas.queryByText(/20 juin/)).toBeNull();
  },
};
