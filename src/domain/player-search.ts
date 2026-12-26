/** The filters of the back-office list of players (#1323), counted and applied in the database. */
export const PLAYER_FILTERS = [
  "all",
  "reported",
  "blocked",
  "fresh",
  "idle",
  "no_prediction",
] as const;

export type PlayerFilter = (typeof PLAYER_FILTERS)[number];

/** How many players the list shows at first, and adds each time. */
export const PLAYERS_PAGE = 30;

/** One search field: an « @ » makes it a search by exact e-mail, logged; else, by pseudo. */
export const isEmailSearch = (text: string): boolean => text.includes("@");
