import type { DisciplineFamily } from "./discipline";
import { matchesWords } from "./list-view";
import { isRare, isRegular, participationRate } from "./athlete-list";
import {
  ALL_MANAGER_FAMILIES,
  inManagerFamily,
  MANAGER_SEXES,
  type ManagerFamily,
  type ManagerSex,
} from "./manager-rules";

/**
 * An athlete of the mercato catalogue of a league (v0.13, #421). Only athletes the admin gave a
 * price to are in it; the price is the lowest bid (#441).
 */
export type CatalogueAthlete = {
  athleteId: string;
  slug: string;
  name: string;
  countryCode: string;
  sex: ManagerSex;
  /** The athlete's main discipline and its family. */
  discipline: string;
  family: DisciplineFamily;
  pb: string | null;
  sb: string | null;
  price: number;
  /** Not yet in a team of the league. */
  available: boolean;
  /** Races and classed competitions of the reference season, all levels together (#1266). */
  races: number;
  scheduled: number;
};

/** « Tous / Réguliers / Courent rarement »: how often the athlete runs (#1266). */
export const PARTICIPATION_FILTERS = ["regular", "rare"] as const;
export type ParticipationFilter = (typeof PARTICIPATION_FILTERS)[number];

export type CatalogueFilter = {
  sex: ManagerSex | null;
  /** One of the Manager families of the league (#1017, #2099). */
  family: ManagerFamily | null;
  /** One discipline, e.g. « 200 m »; the page offers it once a family is chosen (#1087). */
  discipline: string | null;
  availableOnly: boolean;
  /** Only the regulars (50 % or more) or those who run rarely (under 25 %); null keeps all. */
  participation: ParticipationFilter | null;
  /** Only athletes priced at most this (what the player has left); null keeps all. */
  maxPrice: number | null;
  /** Only these athletes (the player's bids); null keeps all. */
  onlyIds: ReadonlySet<string> | null;
};

/** An athlete whose event was never on the programme has no rate: neither regular nor rare. */
const inParticipationFilter = (a: CatalogueAthlete, filter: ParticipationFilter | null) => {
  if (!filter) return true;
  const rate = participationRate(a.races, a.scheduled);
  return filter === "regular" ? isRegular(rate) : rate !== null && isRare(rate);
};

/** Whether an athlete passes the filters of the catalogue. */
export const inCatalogueFilter = (a: CatalogueAthlete, f: CatalogueFilter) =>
  (!f.sex || a.sex === f.sex) &&
  (!f.family || inManagerFamily(f.family, a.family)) &&
  (!f.discipline || a.discipline === f.discipline) &&
  (!f.availableOnly || a.available) &&
  inParticipationFilter(a, f.participation) &&
  (f.maxPrice === null || a.price <= f.maxPrice) &&
  (!f.onlyIds || f.onlyIds.has(a.athleteId));

/** How the catalogue is ordered: dearest first by default (#1087). */
export const CATALOGUE_SORTS = ["price_desc", "price_asc", "participation", "name"] as const;
export type CatalogueSort = (typeof CATALOGUE_SORTS)[number];
export const DEFAULT_CATALOGUE_SORT: CatalogueSort = "price_desc";

/** The participation as a number to sort on; an athlete without a rate goes last. */
const rateOf = (a: CatalogueAthlete) => participationRate(a.races, a.scheduled) ?? -1;

const byName = (a: CatalogueAthlete, b: CatalogueAthlete) =>
  a.name.localeCompare(b.name, "fr", { sensitivity: "base" });

/** The comparison of a sort; equal prices fall back to the name so the order is stable. */
export const compareCatalogue =
  (sort: CatalogueSort) => (a: CatalogueAthlete, b: CatalogueAthlete) =>
    sort === "price_desc"
      ? b.price - a.price || byName(a, b)
      : sort === "price_asc"
        ? a.price - b.price || byName(a, b)
        : sort === "participation"
          ? rateOf(b) - rateOf(a) || b.price - a.price || byName(a, b)
          : byName(a, b);

/** The disciplines of a family in the catalogue, in alphabetical order, each once. */
export const catalogueDisciplines = (athletes: CatalogueAthlete[], family: ManagerFamily) =>
  [
    ...new Set(athletes.filter((a) => inManagerFamily(family, a.family)).map((a) => a.discipline)),
  ].sort((a, b) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" }));

/**
 * A priced athlete the catalogue still leaves out: it lists athletes by their main discipline, so
 * one without it never shows (#594). The admin sees the gap; without a price, it is on purpose.
 */
export const missesCatalogueForMainDiscipline = (a: {
  managerPrice: number | null;
  mainDiscipline: string | null;
}) => a.managerPrice !== null && a.mainDiscipline === null;

/** The search looks at the name, the country and the discipline. */
export const matchesCatalogueSearch = (a: CatalogueAthlete, normalizedQuery: string) =>
  matchesWords(`${a.name} ${a.countryCode} ${a.discipline}`, normalizedQuery);

/** The filters of the catalogue as the address carries them (#2067). */
export type CatalogueParams = {
  sex: ManagerSex | null;
  family: ManagerFamily | null;
  discipline: string | null;
  availableOnly: boolean;
  participation: ParticipationFilter | null;
  inBudget: boolean;
  myBids: boolean;
  sort: CatalogueSort;
};

export const DEFAULT_CATALOGUE_PARAMS: CatalogueParams = {
  sex: null,
  family: null,
  discipline: null,
  availableOnly: true,
  participation: null,
  inBudget: false,
  myBids: false,
  sort: DEFAULT_CATALOGUE_SORT,
};

/** Reads the filters from the address: anything unknown falls back to the default. */
export function parseCatalogueParams(search: {
  sexe?: string;
  famille?: string;
  epreuve?: string;
  libres?: string;
  participation?: string;
  tri?: string;
  budget?: string;
  encheres?: string;
}): CatalogueParams {
  const family = ALL_MANAGER_FAMILIES.find((f) => f === search.famille) ?? null;
  return {
    sex: MANAGER_SEXES.find((s) => s === search.sexe) ?? null,
    family,
    // A discipline belongs to a family.
    discipline: family ? (search.epreuve?.slice(0, 60) ?? null) : null,
    // Available athletes show by default; « libres=0 » shows the taken ones too (#1087).
    availableOnly: search.libres !== "0",
    participation: PARTICIPATION_FILTERS.find((p) => p === search.participation) ?? null,
    inBudget: search.budget === "1",
    myBids: search.encheres === "1",
    sort: CATALOGUE_SORTS.find((t) => t === search.tri) ?? DEFAULT_CATALOGUE_SORT,
  };
}

/** The query string of the catalogue: only what differs from the default; page 1 has no page. */
export function catalogueQuery(query: string, params: CatalogueParams, page = 1): string {
  return new URLSearchParams({
    ...(query && { q: query }),
    ...(params.sex && { sexe: params.sex }),
    ...(params.family && { famille: params.family }),
    ...(params.family && params.discipline && { epreuve: params.discipline }),
    ...(!params.availableOnly && { libres: "0" }),
    ...(params.participation && { participation: params.participation }),
    ...(params.inBudget && { budget: "1" }),
    ...(params.myBids && { encheres: "1" }),
    ...(params.sort !== DEFAULT_CATALOGUE_SORT && { tri: params.sort }),
    ...(page > 1 && { page: String(page) }),
  }).toString();
}

/**
 * How many filters of the « Filtres » sheet are on (#2067): discipline, sex, participation, and
 * each toggle away from its default. Search, family and sort are not counted.
 */
export const activeCatalogueFilters = (p: CatalogueParams) =>
  [p.discipline, p.sex, p.participation, !p.availableOnly, p.inBudget, p.myBids].filter(Boolean)
    .length;
