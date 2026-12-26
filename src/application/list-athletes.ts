import type { Discipline } from "@/domain/discipline";
import {
  suggestManagerPrice,
  type ManagerPricing,
  type Participation,
  type PriceSuggestion,
} from "@/domain/manager-price";

import type {
  AthleteAdminRepository,
  AthleteSeasonParticipation,
  AthleteFile,
  AthleteListItem,
  AthleteSearch,
} from "./edit-athlete";
import { UseCaseError } from "./errors";

/** Every athlete, by name: for the bulk jobs only, the pages read one page with searchAthletesPage. */
export function listAthletes(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(): Promise<AthleteListItem[]> {
      return (await ports.athletes.list()).sort((a, b) => a.name.localeCompare(b.name));
    },
  };
}

/** One page of athletes for the back-office: the best matches, and how many there are in all. */
export function searchAthletesPage(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: AthleteSearch): Promise<{ items: AthleteListItem[]; total: number }> {
      return ports.athletes.search(input);
    },
  };
}

/** The countries to choose from in the athlete filters. */
export function listAthleteCountries(ports: { athletes: AthleteAdminRepository }) {
  return { execute: () => ports.athletes.countries() };
}

/** One athlete for the back-office, main discipline first. */
export function getAthleteFile(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { slug: string }): Promise<AthleteFile> {
      const file = await ports.athletes.find(input.slug);
      if (!file) throw new UseCaseError("ATHLETE_NOT_FOUND");
      return {
        ...file,
        disciplines: [...file.disciplines].sort(
          (a, b) =>
            Number(b.isPrimary) - Number(a.isPrimary) || a.discipline.localeCompare(b.discipline),
        ),
      };
    },
  };
}

/** An athlete's participation as the price reads it, from the rows of the database (#1265). */
export const participationOf = (
  rows: AthleteSeasonParticipation[],
  season: { currentSeason: number; gamesPlayed: number },
): Participation => ({
  seasons: rows.map(({ season, races, scheduled }) => ({ season, races, scheduled })),
  ...season,
});

/** The participation of one athlete, for the detail of their suggested price (#1265). */
export function getAthleteParticipation(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: { athleteId: string }): Promise<Participation> {
      const [rows, season] = await Promise.all([
        ports.athletes.participation(input.athleteId),
        ports.athletes.pricingSeason(),
      ]);
      return participationOf(
        rows.filter((r) => r.athleteId === input.athleteId),
        season,
      );
    },
  };
}

/**
 * The Manager price the back-office suggests for an athlete (#1028, #1265), from the PB and SB of
 * their main discipline and their participation; null when there is nothing to price them on.
 * The admin keeps their own price.
 */
export function athletePriceSuggestion(input: {
  file: AthleteFile;
  disciplines: Discipline[];
  pricing: ManagerPricing;
  participation: Participation;
  today: string;
}): PriceSuggestion | null {
  const { file } = input;
  const main = file.disciplines.find((d) => d.isPrimary)?.discipline;
  const discipline = input.disciplines.find((d) => d.name === main) ?? null;
  return suggestManagerPrice(
    {
      sex: file.gender,
      discipline,
      records: file.records.flatMap((r) =>
        r.discipline === main && (r.kind === "pr" || r.kind === "sb")
          ? [{ kind: r.kind, mark: r.mark, date: r.date }]
          : [],
      ),
      condition: file.condition,
      participation: input.participation,
      today: input.today,
    },
    input.pricing,
  );
}

export type PricingInput = { disciplines: Discipline[]; pricing: ManagerPricing; today: string };

/** One athlete on the back-office screen of the Manager prices (#1265). */
export type ManagerPriceRow = {
  athleteId: string;
  slug: string;
  name: string;
  /** The main discipline; null when the athlete has none. */
  discipline: string | null;
  gender: AthleteListItem["gender"];
  /** The price in the catalogue; null keeps them out of it. */
  current: number | null;
  /** Null when there is nothing to price them on (no mark), or when they are not `eligible`. */
  suggestion: PriceSuggestion | null;
  /** Bought in a Manager league still running: the bulk apply keeps their price. */
  frozen: boolean;
  /** Ran a Diamond League, a championship or a Tour Gold: without one, no price is suggested (#2520). */
  eligible: boolean;
};

const FILES_AT_ONCE = 20;

/** Every athlete by name, priced on their own page and participation (#1265). */
async function priceEveryAthlete(
  athletes: AthleteAdminRepository,
  input: PricingInput,
  frozen: string[],
): Promise<ManagerPriceRow[]> {
  const [items, rows, season, eligibleIds] = await Promise.all([
    listAthletes({ athletes }).execute(),
    athletes.participation(null),
    athletes.pricingSeason(),
    athletes.priceEligible(),
  ]);
  const kept = new Set(frozen);
  const priceable = new Set(eligibleIds);
  const files: (AthleteFile | null)[] = [];
  // A few pages at a time: the screen reads every athlete without waiting for each in turn.
  for (let i = 0; i < items.length; i += FILES_AT_ONCE) {
    files.push(
      ...(await Promise.all(
        items.slice(i, i + FILES_AT_ONCE).map((item) => athletes.find(item.slug)),
      )),
    );
  }
  const priced: ManagerPriceRow[] = [];
  for (const [index, item] of items.entries()) {
    const file = files[index];
    const eligible = priceable.has(item.athleteId);
    const participation = participationOf(
      rows.filter((r) => r.athleteId === item.athleteId),
      season,
    );
    priced.push({
      athleteId: item.athleteId,
      slug: item.slug,
      name: item.name,
      discipline: item.mainDiscipline,
      gender: item.gender,
      current: file?.managerPrice ?? item.managerPrice,
      suggestion:
        file && eligible ? athletePriceSuggestion({ file, participation, ...input }) : null,
      frozen: kept.has(item.athleteId),
      eligible,
    });
  }
  return priced;
}

/** The Manager prices of every athlete, current and suggested, for the admin (#1265). */
export function listManagerPrices(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: PricingInput): Promise<ManagerPriceRow[]> {
      return priceEveryAthlete(ports.athletes, input, await ports.athletes.frozen());
    },
  };
}

/** The athletes the bulk apply would change: a suggestion other than their price, not kept. */
export const changedPrices = (rows: ManagerPriceRow[]) =>
  rows.filter((r) => !r.frozen && r.suggestion !== null && r.suggestion.price !== r.current);

/** The lists of the back-office screen: the athletes who are not eligible have their own (#2520). */
export type PriceView = "all" | "changing" | "frozen" | "missing" | "ineligible";

/** The athletes of one list of the screen. */
export function pricesInView(rows: ManagerPriceRow[], view: PriceView): ManagerPriceRow[] {
  const eligible = rows.filter((r) => r.eligible);
  switch (view) {
    case "changing":
      return changedPrices(eligible);
    case "frozen":
      return eligible.filter((r) => r.frozen);
    case "missing":
      return eligible.filter((r) => r.suggestion === null);
    case "ineligible":
      return rows.filter((r) => !r.eligible);
    case "all":
      return eligible;
  }
}

/**
 * The admin applies the suggested Manager price to every athlete at once (#1265). It overwrites
 * existing prices, except for an athlete bought in a league still running (counted in `frozen`);
 * an athlete without a suggestion keeps theirs and is named in `skipped`.
 */
export function applySuggestedPrices(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(
      input: PricingInput,
    ): Promise<{ updated: number; frozen: number; skipped: string[] }> {
      // The database keeps the frozen athletes itself: they are sent like the others.
      const rows = await priceEveryAthlete(ports.athletes, input, []);
      const prices = rows.flatMap((r) =>
        r.suggestion ? [{ athleteId: r.athleteId, price: r.suggestion.price }] : [],
      );
      const skipped = rows.filter((r) => !r.suggestion).map((r) => r.name);
      const applied = await ports.athletes.applyPrices(prices);
      if (applied === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return { ...applied, skipped };
    },
  };
}
