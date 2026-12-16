/** The red action button of the game direction (#1624): a lip underneath that sinks when pressed. */
export const GAME_ACTION_BUTTON =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-game-action px-4 text-lg font-extrabold text-white shadow-[0_4px_0_var(--game-action-shadow)] hover:bg-game-action focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none active:translate-y-0.5 active:shadow-[0_2px_0_var(--game-action-shadow)] disabled:opacity-60 motion-reduce:active:translate-y-0";

/** The quiet button: an outline on the card colour. */
export const GAME_OUTLINE_BUTTON =
  "inline-flex min-h-12 w-full items-center justify-center rounded-xl border-2 border-game-edge-strong bg-transparent px-4 text-base font-extrabold text-game-ink hover:bg-game-card focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-60";

/** The destructive outline (leave, remove): the alert colour, never the action red. */
export const GAME_DANGER_BUTTON =
  "inline-flex min-h-12 items-center justify-center rounded-xl border-2 border-game-alert-text bg-transparent px-4 text-base font-extrabold text-game-alert-text focus-visible:ring-4 focus-visible:ring-game-gold focus-visible:outline-none disabled:opacity-60";
