/**
 * The admin log (#1299): what each kind of line is about, what changed between the values before
 * and after, and whether a line can still be undone.
 */

/** The categories of the log, as the type chips show them. */
export const ADMIN_LOG_CATEGORIES = ["security", "results", "settings", "moderation"] as const;
export type AdminLogCategory = (typeof ADMIN_LOG_CATEGORIES)[number];

const CATEGORY = {
  admin_sign_in: "security",
  add_admin: "security",
  remove_admin: "security",
  search_email: "security",
  export_personal_data: "security",
  sign_out_player: "security",
  set_start_list: "results",
  set_results: "results",
  run_scoring: "results",
  set_odds: "results",
  set_performances: "results",
  run_manager_scoring: "results",
  lock_event: "results",
  reopen_event: "results",
  cancel_event: "results",
  restore_event: "results",
  set_pentathlon_answer: "results",
  rank_pentathlon: "results",
  set_national_selection: "results",
  set_tolerance: "settings",
  set_rule: "settings",
  set_manager_rules: "settings",
  set_joker: "settings",
  cut_joker: "settings",
  cancel_joker_cut: "settings",
  restore_joker: "settings",
  set_season_cutover: "settings",
  set_club_min_players: "settings",
  set_race_history: "settings",
  apply_manager_prices: "settings",
  create_discipline: "settings",
  delete_discipline: "settings",
  edit_athlete: "settings",
  edit_competition: "settings",
  publish_competition: "settings",
  moderate_league: "moderation",
  moderate_player: "moderation",
  moderate_club: "moderation",
  review_suggestion: "moderation",
  exclude_from_ranking: "moderation",
  dismiss_podium_flag: "moderation",
} as const satisfies Record<string, AdminLogCategory>;

/** Every kind of line the database writes (`admin_actions.action`). */
export type AdminActionKind = keyof typeof CATEGORY;
export const ADMIN_ACTION_KINDS = Object.keys(CATEGORY) as AdminActionKind[];

export function categoryOf(kind: AdminActionKind): AdminLogCategory {
  return CATEGORY[kind];
}

export function kindsOf(category: AdminLogCategory): AdminActionKind[] {
  return ADMIN_ACTION_KINDS.filter((kind) => CATEGORY[kind] === category);
}

export function isAdminLogCategory(value: string): value is AdminLogCategory {
  return (ADMIN_LOG_CATEGORIES as readonly string[]).includes(value);
}

export type AdminLogValues = Record<string, unknown>;
/** One value that changed; `field` is its path (`rules.budget`). A list counts as one value. */
export type AdminLogChange = { field: string; before: unknown; after: unknown };

const isObject = (value: unknown): value is AdminLogValues =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The values that differ between before and after, in the order of their fields. */
export function changesOf(
  before: AdminLogValues | null,
  after: AdminLogValues | null,
): AdminLogChange[] {
  if (!before || !after) return [];
  const changes: AdminLogChange[] = [];
  const walk = (b: AdminLogValues, a: AdminLogValues, prefix: string) => {
    for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
      const field = prefix + key;
      if (isObject(b[key]) && isObject(a[key])) walk(b[key], a[key], `${field}.`);
      else if (JSON.stringify(b[key]) !== JSON.stringify(a[key])) {
        changes.push({ field, before: b[key], after: a[key] });
      }
    }
  };
  walk(before, after, "");
  return changes;
}

/** A reversible line can be undone once. */
export function canUndo(line: { reversible: boolean; undoneBy: string | null }): boolean {
  return line.reversible && line.undoneBy === null;
}
