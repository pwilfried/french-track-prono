import { SEARCH_MAX_LENGTH } from "@/domain/list-view";

/** What the list shows, kept in the address so that « Retour » finds it again (#1326). */
export const LEAGUE_FILTERS = ["all", "idle", "reported"] as const;
export type LeagueFilter = (typeof LEAGUE_FILTERS)[number];
export type ListState = { query: string; filter: LeagueFilter };

type Search = Record<string, string | string[] | undefined>;

export function listStateOf({ nom, filtre }: Search): ListState {
  return {
    query: typeof nom === "string" ? nom.slice(0, SEARCH_MAX_LENGTH) : "",
    filter: LEAGUE_FILTERS.find((filter) => filter === filtre) ?? "all",
  };
}

function href(path: string, { query, filter }: ListState): string {
  const search = new URLSearchParams();
  if (query.trim()) search.set("nom", query);
  if (filter !== "all") search.set("filtre", filter);
  return search.size > 0 ? `${path}?${search}` : path;
}

export const listHref = (state: ListState) => href("/admin/ligues", state);

export const fileHref = (leagueId: string, state: ListState) =>
  href(`/admin/ligues/${leagueId}`, state);
