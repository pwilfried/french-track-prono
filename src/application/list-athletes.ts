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
const participationOf = (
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

/**
 * The admin applies the suggested Manager price to every athlete at once (#1265). It overwrites
 * existing prices, except for an athlete bought in a league still running (counted in `frozen`);
 * an athlete without a suggestion keeps theirs and is named in `skipped`.
 */
export function applySuggestedPrices(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: {
      disciplines: Discipline[];
      pricing: ManagerPricing;
      today: string;
    }): Promise<{ updated: number; frozen: number; skipped: string[] }> {
      const [items, rows, season] = await Promise.all([
        listAthletes(ports).execute(),
        ports.athletes.participation(null),
        ports.athletes.pricingSeason(),
      ]);
      const prices: { athleteId: string; price: number }[] = [];
      const skipped: string[] = [];
      for (const item of items) {
        const file = await ports.athletes.find(item.slug);
        const participation = participationOf(
          rows.filter((r) => r.athleteId === item.athleteId),
          season,
        );
        const suggestion = file ? athletePriceSuggestion({ file, participation, ...input }) : null;
        if (!file || !suggestion) skipped.push(item.name);
        else prices.push({ athleteId: file.athleteId, price: suggestion.price });
      }
      const applied = await ports.athletes.applyPrices(prices);
      if (applied === "not_admin") throw new UseCaseError("NOT_ADMIN");
      return { ...applied, skipped };
    },
  };
}
