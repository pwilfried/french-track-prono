/**
 * Points in gold (#1546): gold is not readable as text on the cream, so in the light theme the
 * figure sits in a gold pill with night ink; on the night it stays a gold figure, as before.
 * Only for screens that follow the theme (not inside `game-night`, where `dark:` does not apply).
 */
export const GOLD_POINTS =
  "rounded-md bg-game-gold px-1.5 text-game-night dark:bg-transparent dark:px-0 dark:text-game-gold";
