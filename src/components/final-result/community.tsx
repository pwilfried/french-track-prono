import { messages } from "@/app/messages.fr";
import { CheckMark, gameNumber } from "@/components/my-predictions/format";
import { DISTRIBUTION_MIN } from "@/domain/final-result";
import type { PointRange } from "@/domain/event-result";
import { cn } from "@/lib/utils";

const text = messages.finalResult.community;

export type CommunityView = {
  total: number;
  /** The favourite of each place, its share, and whether it finished there. */
  places: { place: 1 | 2 | 3; name: string; percent: number; right: boolean }[];
  /** The share of perfect podiums. */
  perfectPercent: number;
  /** My most original pick; null without my prediction. */
  original: { name: string; place: 1 | 2 | 3; alone: boolean; percent: number } | null;
  /** The spread of the points; shown from {@link DISTRIBUTION_MIN} predictions. */
  ranges: PointRange[];
};

/**
 * « Ce qu'a joué la communauté » (#1453): what all the players predicted, as aggregates only: the
 * favourite of each place, the perfect podiums, my most original pick, and the spread of the points
 * once there are enough predictions for it to mean something.
 */
export function Community({ view }: { view: CommunityView }) {
  return (
    <section aria-labelledby="final-community" className="flex flex-col gap-2">
      <div>
        <h2 id="final-community" className="text-lg font-bold">
          {text.title}
        </h2>
        <p className="text-sm text-game-ink-soft">{text.count(view.total)}</p>
      </div>
      {view.total === 0 ? (
        <p className="rounded-[14px] bg-game-card p-4 text-sm text-game-ink-soft">{text.empty}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <p className="flex flex-col rounded-[14px] bg-game-card p-4 text-sm">
              <strong className={cn(gameNumber, "text-4xl font-black")}>
                {text.perfect(view.perfectPercent)}
              </strong>
              {text.perfectText}
            </p>
            {view.original && (
              <p className="flex flex-col rounded-[14px] bg-game-card p-4 text-sm">
                <strong className={cn(gameNumber, "text-4xl font-black text-game-gold-text")}>
                  {view.original.alone ? text.alone : text.percent(view.original.percent)}
                </strong>
                {view.original.alone
                  ? text.aloneText(view.original.name, view.original.place)
                  : text.sameText(view.original.name, view.original.place)}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-3 rounded-[14px] bg-game-card p-4">
            <ol className="flex flex-col gap-3">
              {view.places.map((p) => (
                <li key={p.place} className="flex flex-col gap-1.5">
                  <span className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0">
                      {text.favourite(p.place, p.name)}
                      {p.right && (
                        <span className="ml-1 inline-flex align-[-2px]">
                          <CheckMark className="text-game-win-text" />
                          <span className="sr-only">{text.right}</span>
                        </span>
                      )}
                    </span>
                    <span className={cn(gameNumber, "shrink-0 text-lg font-bold")}>
                      {text.percent(p.percent)}
                    </span>
                  </span>
                  <span aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-game-nav">
                    <span
                      className="block h-full rounded-full bg-game-ink-soft"
                      style={{ width: `${p.percent}%` }}
                    />
                  </span>
                </li>
              ))}
            </ol>
            {view.total >= DISTRIBUTION_MIN ? (
              <div className="flex flex-col gap-2 border-t border-game-edge pt-3">
                <h3 className="text-sm font-semibold">{text.spreadTitle}</h3>
                <ul className="flex flex-col gap-1.5">
                  {view.ranges.map((range) => {
                    const label = text.range(range.min, range.max);
                    return (
                      <li
                        key={range.min}
                        aria-label={text.rangeLabel(label, range.count, range.percent, range.mine)}
                        className="flex items-center gap-2 text-sm"
                      >
                        <span aria-hidden="true" className="w-16 shrink-0">
                          {label}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-2 flex-1 overflow-hidden rounded-full bg-game-nav"
                        >
                          <span
                            className={cn(
                              "block h-full rounded-full",
                              range.mine ? "bg-game-gold" : "bg-game-ink-soft",
                            )}
                            style={{ width: `${range.percent}%` }}
                          />
                        </span>
                        <span
                          aria-hidden="true"
                          className={cn(gameNumber, "w-10 shrink-0 text-right")}
                        >
                          {text.percent(range.percent)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-game-ink-soft">{text.spreadLater(DISTRIBUTION_MIN)}</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
