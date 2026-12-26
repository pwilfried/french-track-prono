import { isEmailSearch, PLAYER_FILTERS, type PlayerFilter } from "@/domain/player-search";

/** What the list shows, kept in the address so that « Retour » finds it again (#1324). */
export type ListState = { query: string; filter: PlayerFilter };

export const FILE_TABS = ["activite", "support", "moderation"] as const;
export type FileTab = (typeof FILE_TABS)[number];

const QUERY_MAX = 60;

type Search = Record<string, string | string[] | undefined>;

/** Only a pseudo and a known filter: an e-mail address is never read from the address. */
export function listStateOf(search: Search): ListState {
  const { pseudo, filtre } = search;
  return {
    query: typeof pseudo === "string" && !isEmailSearch(pseudo) ? pseudo.slice(0, QUERY_MAX) : "",
    filter: PLAYER_FILTERS.find((filter) => filter === filtre) ?? "all",
  };
}

function href(path: string, { query, filter }: ListState, tab?: FileTab): string {
  const search = new URLSearchParams();
  if (query && !isEmailSearch(query)) search.set("pseudo", query);
  if (filter !== "all") search.set("filtre", filter);
  if (tab) search.set("onglet", tab);
  return search.size > 0 ? `${path}?${search}` : path;
}

export const listHref = (state: ListState) => href("/admin/joueurs", state);

export const fileHref = (playerId: string, state: ListState, tab?: FileTab) =>
  href(`/admin/joueurs/${playerId}`, state, tab);

/** The moderation tab of a player, from elsewhere than the list. */
export const moderationHref = (playerId: string) =>
  fileHref(playerId, { query: "", filter: "all" }, "moderation");
