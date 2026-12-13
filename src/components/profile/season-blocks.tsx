import { messages } from "@/app/messages.fr";
import type { SeasonStats } from "@/domain/player-season";
import { Animal } from "@/components/band/animal";
import type { Animal as AnimalName } from "@/domain/band";

const text = messages.profile;
const eventName = (line: { discipline: string; gender: "F" | "M" | "X" }) =>
  messages.events.name(line.discipline, line.gender);

/** « Mes stats »: six figures of the season (#384). */
export function SeasonTiles({ stats }: { stats: SeasonStats }) {
  const tiles = [
    [String(stats.predictions), text.stat.predictions],
    [String(stats.perfectPodiums), text.stat.perfect],
    [String(stats.winners), text.stat.winners],
    [String(stats.bestStreak), text.stat.streak],
  ];
  return (
    <section aria-labelledby="my-stats" className="flex flex-col gap-2">
      <h2 id="my-stats" className="sr-only">
        {text.myStats}
      </h2>
      <dl className="grid grid-cols-4 gap-2">
        {tiles.map(([value, label]) => (
          <div
            key={label}
            className="flex flex-col items-center gap-0.5 rounded-card bg-game-card px-1 py-3 text-center ring-1 ring-game-line"
          >
            <dd className="font-game text-3xl leading-none font-black tabular-nums">{value}</dd>
            <dt className="text-xs leading-tight break-words text-game-ink-soft">{label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** « Ton meilleur coup »: the prediction that gave the most points, with the animal of the player. */
export function BestShot({
  best,
  animal = null,
}: {
  best: SeasonStats["bestShot"];
  animal?: AnimalName | null;
}) {
  return (
    <section
      aria-labelledby="best-shot"
      className="flex items-center gap-3 rounded-card bg-game-card p-4 ring-1 ring-game-line"
    >
      {best && <Animal kind={animal ?? "lievre"} size="small" className="size-12" />}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id="best-shot" className="text-xs text-game-ink-soft">
          {text.bestShot}
        </h2>
        {best ? (
          <>
            <p className="font-bold [overflow-wrap:anywhere]">
              {best.perfect ? text.bestPerfect(eventName(best)) : text.bestEvent(eventName(best))}
            </p>
            {best.odds ? (
              <p className="text-xs text-game-ink-soft">
                {text.bestOdds(best.odds.toFixed(2).replace(".", ","))}
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-game-ink-soft">{text.noBestShot}</p>
        )}
      </div>
      {best && (
        <strong className="shrink-0 font-game text-3xl leading-none font-black text-game-win-text tabular-nums">
          {text.bestPoints(best.points)}
        </strong>
      )}
    </section>
  );
}
