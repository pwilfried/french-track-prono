import { messages } from "@/app/messages.fr";
import type { SeasonStats } from "@/domain/player-season";

const text = messages.profile;
const eventName = (line: { discipline: string; gender: "F" | "M" | "X" }) =>
  messages.events.name(line.discipline, line.gender);
const heading = "text-xs font-bold uppercase tracking-wider text-muted-foreground";

/** « Mes stats »: six figures of the season (#384). */
export function SeasonTiles({ stats }: { stats: SeasonStats }) {
  const tiles = [
    [String(stats.predictions), text.stat.predictions],
    [String(stats.perfectPodiums), text.stat.perfect],
    [String(stats.winners), text.stat.winners],
    [`${stats.successRate} %`, text.stat.success],
    [String(stats.bestStreak), text.stat.streak],
    [String(stats.curve.at(-1)?.total ?? 0), text.stat.points],
  ];
  return (
    <section aria-labelledby="my-stats" className="flex flex-col gap-2">
      <h2 id="my-stats" className={heading}>
        {text.myStats}
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {tiles.map(([value, label]) => (
          <div
            key={label}
            className="flex flex-col items-center gap-0.5 rounded-card border border-border bg-card px-2 py-3 text-center"
          >
            <dd className="font-mono text-2xl font-bold tabular-nums">{value}</dd>
            <dt className="text-[11px] font-bold uppercase leading-tight tracking-wide text-muted-foreground">
              {label}
            </dt>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** « Mon meilleur coup »: the prediction that gave the most points. */
export function BestShot({ best }: { best: SeasonStats["bestShot"] }) {
  return (
    <section
      aria-labelledby="best-shot"
      className="flex flex-col gap-1 rounded-card border border-border bg-card p-4"
    >
      <h2 id="best-shot" className={heading}>
        {text.bestShot}
      </h2>
      {best ? (
        <>
          <p className="font-display text-lg font-extrabold">
            {best.perfect ? text.bestPerfect(eventName(best)) : text.bestEvent(eventName(best))}
          </p>
          <p className="text-sm text-muted-foreground">
            {best.odds ? `${text.bestOdds(best.odds.toFixed(2).replace(".", ","))} · ` : ""}
            <strong className="font-mono text-success-text">{text.bestPoints(best.points)}</strong>
          </p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{text.noBestShot}</p>
      )}
    </section>
  );
}
