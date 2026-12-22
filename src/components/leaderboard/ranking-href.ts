import type { Animal } from "@/domain/band";
import type { ALL_SEASONS } from "@/domain/season";

/** The views of the rankings tab (#551). */
export const RANKING_VIEWS = ["ligue", "soir", "general"] as const;
export type RankingView = (typeof RANKING_VIEWS)[number];

/** The `ligue` of « Ce soir » for all players, not one league (#1132). */
export const ALL_PLAYERS = "tous";

/**
 * The address of a view of the ranking, with its league, competition or family of the band (#1342)
 * when there is one, its season when chosen (#1963), and its page past the first (#1854).
 */
export function rankingHref(
  view: RankingView,
  extra: {
    ligue?: string;
    competition?: string;
    clubs?: boolean;
    famille?: Animal;
    page?: number;
    /** The season chosen in the picker, or the total of all seasons (#1963), kept to share it. */
    saison?: number | typeof ALL_SEASONS;
  } = {},
) {
  const query = new URLSearchParams({ vue: view });
  if (extra.ligue) query.set("ligue", extra.ligue);
  if (extra.competition) query.set("competition", extra.competition);
  if (extra.clubs) query.set("clubs", "1");
  if (extra.famille) query.set("famille", extra.famille);
  if (extra.saison) query.set("saison", String(extra.saison));
  if (extra.page && extra.page > 1) query.set("page", String(extra.page));
  return `/classement?${query}`;
}
