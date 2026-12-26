import {
  deduceDisciplines,
  MAX_DEDUCED_ATHLETES,
  type DisciplineProposal,
} from "@/domain/athlete-discipline-deduction";
import type { AthleteAdminRepository, AthleteQuality } from "./edit-athlete";
import { safeWikidataLinks, type SafeLink } from "@/domain/wikidata-safe-link";
import { UseCaseError } from "./errors";
import {
  athletePriceSuggestion,
  listAthletes,
  participationOf,
  type PricingInput,
} from "./list-athletes";

/** The most athletes one "apply the proposed prices" action may touch (#2010). */
export const MAX_PRICED_ATHLETES = 200;

type Ports = { athletes: AthleteAdminRepository };

/** The data quality counters and the next possible duplicate, for the athlete list (#1318). */
export function readAthleteQuality(ports: Ports) {
  return {
    async execute() {
      const [counts, duplicate] = await Promise.all([
        ports.athletes.qualityCounts(),
        ports.athletes.nextDuplicate(),
      ]);
      return { counts, duplicate };
    },
  };
}

/** The athletes behind one counter. */
export function listAthletesByQuality(ports: Ports) {
  return {
    execute: (input: { kind: AthleteQuality; limit: number }) =>
      ports.athletes.searchByQuality(input.kind, input.limit),
  };
}

/** "Pas un doublon" (or its undo): the pair is not offered again. */
export function reviewDuplicate(ports: Ports) {
  return {
    async execute(input: { aId: string; bId: string; undo?: boolean }): Promise<void> {
      if (input.aId === input.bId) throw new UseCaseError("ATHLETE_MERGE_SAME");
      const outcome = await ports.athletes.markNotDuplicate(input.aId, input.bId, input.undo);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
    },
  };
}

/** The disciplines the race history shows for athletes without one (#1318); nothing is written. */
export function proposeDeducedDisciplines(
  ports: Ports & { disciplines: { list(): Promise<{ name: string }[]> } },
) {
  return {
    async execute(): Promise<DisciplineProposal[]> {
      const [evidence, disciplines] = await Promise.all([
        ports.athletes.disciplineEvidence(MAX_DEDUCED_ATHLETES),
        ports.disciplines.list(),
      ]);
      return deduceDisciplines(
        evidence,
        disciplines.map((d) => d.name),
      );
    },
  };
}

/**
 * "Prendre les n disciplines déduites": the proposals are worked out again here, never taken from
 * the caller. The batch is what "Annuler" takes back.
 */
export function takeDeducedDisciplines(
  ports: Ports & { disciplines: { list(): Promise<{ name: string }[]> } },
) {
  return {
    async execute(): Promise<{ batch: string | null; applied: number }> {
      const proposals = await proposeDeducedDisciplines(ports).execute();
      if (proposals.length === 0) return { batch: null, applied: 0 };
      const outcome = await ports.athletes.applyDeducedDisciplines(proposals);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_DEDUCE_BUSY");
      if (outcome === "too_many") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return outcome;
    },
  };
}

/** "Annuler" after the deduced disciplines. */
export function undoDeducedDisciplines(ports: Ports) {
  return {
    async execute(input: { batch: string }): Promise<number> {
      const outcome = await ports.athletes.undoDeducedDisciplines(input.batch);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_DEDUCE_BUSY");
      return outcome;
    },
  };
}

/**
 * The prices proposed for the athletes without one (#2010), at most MAX_PRICED_ATHLETES of them,
 * and only those who ran a Diamond League, a championship or a Tour Gold (#2520): the others are
 * left out before the limit, or they would fill it. Those with nothing to price them on (no mark)
 * are counted in `withoutMark` and stay to fix by hand. Nothing is written.
 */
export function proposePrices(ports: Ports) {
  return {
    async execute(
      input: PricingInput,
    ): Promise<{ prices: { athleteId: string; price: number }[]; withoutMark: number }> {
      const [everyone, eligibleIds, rows, season] = await Promise.all([
        listAthletes(ports).execute(),
        ports.athletes.priceEligible(),
        ports.athletes.participation(null),
        ports.athletes.pricingSeason(),
      ]);
      const eligible = new Set(eligibleIds);
      const items = everyone
        .filter((a) => a.managerPrice === null && !a.team && eligible.has(a.athleteId))
        .slice(0, MAX_PRICED_ATHLETES);
      const prices: { athleteId: string; price: number }[] = [];
      let withoutMark = 0;
      for (const item of items) {
        const file = await ports.athletes.find(item.slug);
        const suggestion = file
          ? athletePriceSuggestion({
              file,
              participation: participationOf(
                rows.filter((r) => r.athleteId === item.athleteId),
                season,
              ),
              ...input,
            })
          : null;
        if (suggestion) prices.push({ athleteId: item.athleteId, price: suggestion.price });
        else withoutMark += 1;
      }
      return { prices, withoutMark };
    },
  };
}

/** The links that need no choice (#2009); nothing is written. */
export function proposeSafeWikidataLinks(ports: Ports) {
  return {
    async execute(): Promise<SafeLink[]> {
      return safeWikidataLinks(await ports.athletes.listToReview());
    },
  };
}

/**
 * "Appliquer les n prix proposés": the prices are worked out again here, never taken from the
 * caller. The batch is what "Annuler" takes back.
 */
export function applyProposedPrices(ports: Ports) {
  return {
    async execute(input: PricingInput): Promise<{ batch: string | null; applied: number }> {
      const { prices } = await proposePrices(ports).execute(input);
      if (prices.length === 0) return { batch: null, applied: 0 };
      const outcome = await ports.athletes.applyProposedPrices(prices);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_PRICE_BUSY");
      if (outcome === "too_many") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return outcome;
    },
  };
}

/**
 * "Relier les n liens sûrs": the links are worked out again here, never taken from the caller.
 * The batch is what "Annuler" takes back.
 */
export function linkSafeWikidata(ports: Ports) {
  return {
    async execute(): Promise<{ batch: string | null; applied: number }> {
      const links = await proposeSafeWikidataLinks(ports).execute();
      if (links.length === 0) return { batch: null, applied: 0 };
      const outcome = await ports.athletes.linkSafeWikidata(links);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_LINK_BUSY");
      if (outcome === "too_many") throw new UseCaseError("ATHLETES_UNAVAILABLE");
      return outcome;
    },
  };
}

/** "Annuler" after the proposed prices. */
export function undoProposedPrices(ports: Ports) {
  return {
    async execute(input: { batch: string }): Promise<number> {
      const outcome = await ports.athletes.undoProposedPrices(input.batch);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_PRICE_BUSY");
      return outcome;
    },
  };
}

/** "Annuler" after the safe links. */
export function undoSafeWikidataLinks(ports: Ports) {
  return {
    async execute(input: { batch: string }): Promise<number> {
      const outcome = await ports.athletes.undoSafeWikidata(input.batch);
      if (outcome === "not_admin") throw new UseCaseError("NOT_ADMIN");
      if (outcome === "busy") throw new UseCaseError("ATHLETE_LINK_BUSY");
      return outcome;
    },
  };
}
