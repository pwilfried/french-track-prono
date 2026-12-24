/**
 * The page a suggestion is about, as a name a player understands (#2097). The address stays what
 * is sent; this only picks the words. It never reads a league name or an id: only the shape of the
 * path counts, so nothing private can end up on screen.
 */
export const SUGGESTION_PAGE_KEYS = [
  "home",
  "leagues",
  "league",
  "event",
  "competitions",
  "competition",
  "leaderboard",
  "predictions",
  "points",
  "athletes",
  "athlete",
  "manager",
  "rules",
  "profile",
  "settings",
  "community",
  "other",
] as const;
export type SuggestionPageKey = (typeof SUGGESTION_PAGE_KEYS)[number];

/** First segment of the path (before `/`, `?` or `#`) to the name; a deeper path may refine it. */
const BY_ROOT: Record<string, SuggestionPageKey> = {
  ligues: "leagues",
  epreuves: "event",
  competitions: "competitions",
  classement: "leaderboard",
  "mes-pronos": "predictions",
  "mes-points": "points",
  athletes: "athletes",
  manager: "manager",
  regles: "rules",
  communaute: "community",
};

const PROFILE_SETTINGS = new Set(["reglages", "rappels", "consentements", "email"]);

/** Which page an address is; null when there is none (empty), "other" when it is not known. */
export function suggestionPageKey(page: string): SuggestionPageKey | null {
  const path = page.trim().split(/[?#]/)[0]!;
  if (!path) return null;
  const [root, second] = path.split("/").filter(Boolean);
  if (!root) return "home";
  if (root === "profil") return second && PROFILE_SETTINGS.has(second) ? "settings" : "profile";
  const key = BY_ROOT[root] ?? "other";
  if (second && (key === "leagues" || key === "competitions" || key === "athletes")) {
    if (key === "leagues" && ["creer", "rejoindre"].includes(second)) return "leagues";
    return key === "leagues" ? "league" : key === "competitions" ? "competition" : "athlete";
  }
  return key;
}
