import type { Animal } from "@/domain/band";

/** The views of the rankings tab (#551). */
export const RANKING_VIEWS = ["ligue", "soir", "general"] as const;
export type RankingView = (typeof RANKING_VIEWS)[number];

/** The `ligue` of « Ce soir » for all players, not one league (#1132). */
export const ALL_PLAYERS = "tous";

/**
 * The address of a view of the ranking, with its league, competition or family of the band (#1342)
 * when there is one.
 */
export function rankingHref(
  view: RankingView,
  extra: { ligue?: string; competition?: string; clubs?: boolean; famille?: Animal } = {},
) {
  const query = new URLSearchParams({ vue: view });
  if (extra.ligue) query.set("ligue", extra.ligue);
  if (extra.competition) query.set("competition", extra.competition);
  if (extra.clubs) query.set("clubs", "1");
  if (extra.famille) query.set("famille", extra.famille);
  return `/classement?${query}`;
}
