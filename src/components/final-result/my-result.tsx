import Link from "next/link";

import { messages } from "@/app/messages.fr";
import { gameNumber, HitMark } from "@/components/my-predictions/format";
import type { PickHit } from "@/domain/prediction-history";
import { cn } from "@/lib/utils";

const text = messages.finalResult.mine;
const MEDALS = ["border-game-medal-gold", "border-game-medal-silver", "border-game-medal-bronze"];

/** A pick of my podium against the result: where the athlete finished. */
export type MyResultPick = {
  name: string;
  hit: Exclude<PickHit, "pending">;
  /** Their place in the result, null when not ranked. */
  finished: number | null;
};

/** One line of « D'où viennent tes points »; `points` null for a joker that changes none. */
export type MyResultLine = { label: string; points: number | null };

/**
 * « Ton résultat » (#1453): my points on the final, my podium line by line (« bien placé »,
 * « finit 3e », « pas sur le podium »), and where the points come from, folded, with the jokers
 * played on it. Same marks as « Corrigés » (#1445). `points` null while they are not computed.
 */
export function MyResult({
  points,
  picks,
  lines,
  jokers = [],
}: {
  points: number | null;
  picks: MyResultPick[];
  lines: MyResultLine[];
  /** The jokers played on the final, league by league, with what they changed there. */
  jokers?: MyResultLine[];
}) {
  return (
    <section
      aria-labelledby="my-result"
      className="flex flex-col gap-3 rounded-[14px] bg-game-win/12 p-4 ring-1 ring-game-win"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="my-result" className="text-lg font-bold">
          {text.title}
        </h2>
        {points !== null && (
          <span
            className={cn(
              gameNumber,
              "inline-flex h-11 min-w-16 items-center justify-center rounded-full px-4 text-3xl font-black whitespace-nowrap",
              points > 0 ? "bg-game-win text-game-night" : "bg-game-tile text-game-ink",
            )}
          >
            {text.points(points)}
          </span>
        )}
      </div>
      <ol className="flex flex-col divide-y divide-game-edge">
        {picks.map((pick, i) => (
          <li
            key={i}
            aria-label={text.pickLabel(i + 1, pick.name)}
            className="flex min-h-12 items-center gap-3 py-1.5"
          >
            <span
              aria-hidden="true"
              className={cn(
                gameNumber,
                "grid size-7 shrink-0 place-items-center rounded-md border-t-4 bg-game-lane text-base font-black text-game-night",
                MEDALS[i],
              )}
            >
              {i + 1}
            </span>
            <span className="min-w-0 flex-1 font-semibold break-words">{pick.name}</span>
            <span className="inline-flex shrink-0 items-center text-sm whitespace-nowrap text-game-ink-soft">
              <HitMark hit={pick.hit} />
              <span aria-hidden="true">
                {pick.hit === "exact"
                  ? text.hit.exact
                  : pick.hit === "misplaced"
                    ? text.hit.misplaced(pick.finished)
                    : text.hit.missed}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {points === null ? (
        <p className="text-sm text-game-ink-soft">{text.notComputed}</p>
      ) : (
        <details className="group border-t border-game-edge pt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-game-ink-soft [&::-webkit-details-marker]:hidden">
            {text.why(points)}
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="size-4 shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none"
            >
              <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth={2} />
            </svg>
          </summary>
          <dl className="flex flex-col gap-1.5 pb-1 text-sm">
            {lines.map((line, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3">
                <dt className="min-w-0">{line.label}</dt>
                {line.points !== null && (
                  <dd
                    className={cn(gameNumber, "shrink-0 text-base font-bold text-game-gold-text")}
                  >
                    {messages.breakdown.signed(line.points)}
                  </dd>
                )}
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-3 border-t border-game-edge pt-1.5 font-bold">
              <dt>{text.total}</dt>
              <dd className={cn(gameNumber, "text-base text-game-gold-text")}>
                {text.points(points)}
              </dd>
            </div>
            {jokers.map((line, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3">
                <dt className="min-w-0">{line.label}</dt>
                {line.points !== null && (
                  <dd
                    className={cn(gameNumber, "shrink-0 text-base font-bold text-game-gold-text")}
                  >
                    {messages.breakdown.signed(line.points)}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}

/** « Ton résultat » without a prediction: a link to the next open final, when there is one. */
export function NoResult({ nextHref }: { nextHref: string | null }) {
  return (
    <section className="flex flex-col gap-3 rounded-[14px] bg-game-card p-4 ring-1 ring-game-edge">
      <h2 className="text-lg font-bold">{text.title}</h2>
      <p className="text-sm text-game-ink-soft">{text.none}</p>
      {nextHref && (
        <Link
          href={nextHref}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-game-action px-5 font-bold text-white shadow-[0_3px_0_var(--game-action-shadow)]"
        >
          {text.nextOpen}
        </Link>
      )}
    </section>
  );
}
