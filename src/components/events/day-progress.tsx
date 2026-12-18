import { messages } from "@/app/messages.fr";

const text = messages.competitions.progress;

const tile =
  "rounded-[14px] bg-game-card p-2.5 text-game-ink shadow-[inset_0_0_0_1px_var(--game-edge)]";

/**
 * Where the player stands, as three tiles (#659, #1614): the events left to predict on the day
 * shown, the podiums posed in the whole competition (« 9/14 »), the points won in a gold pill.
 */
export function DayProgress({
  todo,
  posed,
  total,
  points,
  leagues = "in",
}: {
  todo: number;
  posed: number;
  total: number;
  points: number;
  /**
   * Whether the competition is in one of the player's leagues (#1842): « à faire pour tes
   * ligues »; outside them (« out »), the same count is « finales ouvertes », nothing to do;
   * when the leagues cannot be read (« unknown », #1882), a neutral « à faire ».
   */
  leagues?: "in" | "out" | "unknown";
}) {
  const caption = {
    in: text.leaguesCaption,
    out: text.openCaption,
    unknown: text.todoCaption,
  }[leagues];
  const label = {
    in: text.leaguesLabel(todo),
    out: text.openLabel(todo),
    unknown: text.todoLabel(todo),
  }[leagues];
  return (
    <section aria-label={text.label} className="grid grid-cols-3 gap-2">
      <p className={tile}>
        <span aria-hidden="true" className="block font-game text-[26px] font-black leading-none">
          {todo}
        </span>
        <span aria-hidden="true" className="mt-0.5 block text-xs text-game-ink-soft">
          {caption}
        </span>
        <span className="sr-only">{label}</span>
      </p>
      <p className={tile}>
        <span aria-hidden="true" className="block font-game text-[26px] font-black leading-none">
          {posed}
          <span className="text-lg text-game-ink-soft">/{total}</span>
        </span>
        <span aria-hidden="true" className="mt-0.5 block text-xs text-game-ink-soft">
          {text.posedCaption}
        </span>
        <span className="sr-only">{text.posedLabel(posed, total)}</span>
      </p>
      <p className={tile}>
        <span aria-hidden="true" className="block leading-none">
          <span className="inline-block rounded-lg bg-game-gold px-1.5 font-game text-2xl font-black leading-[1.1] text-game-night">
            {text.points(points)}
          </span>
        </span>
        <span aria-hidden="true" className="mt-0.5 block text-xs text-game-ink-soft">
          {text.pointsCaption}
        </span>
        <span className="sr-only">{text.pointsLabel(points)}</span>
      </p>
    </section>
  );
}
