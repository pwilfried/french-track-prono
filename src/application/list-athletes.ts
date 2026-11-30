import type { Discipline } from "@/domain/discipline";
import {
  suggestManagerPrice,
  type ManagerPricing,
  type PriceSuggestion,
} from "@/domain/manager-price";

import type {
  AthleteAdminRepository,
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

/**
 * The Manager price the back-office suggests for an athlete (#1028), from the PB and SB of their
 * main discipline; null when there is nothing to price them on. The admin keeps their own price.
 */
export function athletePriceSuggestion(input: {
  file: AthleteFile;
  disciplines: Discipline[];
  pricing: ManagerPricing;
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
      presence: file.presence,
      today: input.today,
    },
    input.pricing,
  );
}

/**
 * The admin applies the suggested Manager price to every athlete at once. It overwrites existing
 * prices; an athlete without a suggestion keeps theirs and is named in `skipped`.
 */
export function applySuggestedPrices(ports: { athletes: AthleteAdminRepository }) {
  return {
    async execute(input: {
      disciplines: Discipline[];
      pricing: ManagerPricing;
      today: string;
    }): Promise<{ updated: number; skipped: string[] }> {
      let updated = 0;
      const skipped: string[] = [];
      for (const item of await listAthletes(ports).execute()) {
        const file = await ports.athletes.find(item.slug);
        const suggestion = file ? athletePriceSuggestion({ file, ...input }) : null;
        if (!file || !suggestion) {
          skipped.push(item.name);
          continue;
        }
        if ((await ports.athletes.setPrice(file.athleteId, suggestion.price)) === "not_admin") {
          throw new UseCaseError("NOT_ADMIN");
        }
        updated += 1;
      }
      return { updated, skipped };
    },
  };
}
