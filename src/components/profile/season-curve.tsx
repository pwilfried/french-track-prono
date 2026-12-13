"use client";

import Link from "next/link";
import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { TIME_ZONE } from "@/domain/competition";
import type { CurvePoint } from "@/domain/player-season";
import type { ScoreReason } from "@/domain/scoring";
import { GOLD_POINTS } from "@/components/game/gold-points";
import { SECTION_TITLE } from "@/components/game/section-title";

const text = messages.profile;
const t = text.curveView;

const dayKey = (iso: string) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: TIME_ZONE }).format(new Date(iso));

/** The top of the chart: the highest value rounded up to the next 50. */
const chartTop = (value: number) => Math.max(50, Math.ceil(value / 50) * 50);

function reasonText(reason: ScoreReason | null): string {
  switch (reason?.kind) {
    case "perfect_podium":
      return t.reason.perfect;
    case "exact":
      return [t.reason.winner, t.reason.second, t.reason.third][reason.slot - 1] ?? "";
    case "on_podium":
      return t.reason.onPodium;
    case "flair":
      return t.reason.flair;
    case "odds":
      return t.reason.odds;
    case "mark":
      return t.reason.mark;
    default:
      return t.nothing;
  }
}

/**
 * « Ma saison » (#1279): the cumulative points, one step per computed event, with axes. Each point
 * is a button that opens its detail under the chart; the last event is chosen by default.
 */
export function SeasonCurve({
  curve,
  average,
  firstPronoHref,
}: {
  curve: CurvePoint[];
  /** The players' average running total, one value per point of the curve. */
  average: number[];
  firstPronoHref?: string | null;
}) {
  const [chosen, setChosen] = useState<number | null>(null);
  const count = curve.length;
  const selected = Math.min(chosen ?? count - 1, count - 1);
  const total = curve.at(-1)?.total ?? 0;
  const averageTotal = average.at(-1) ?? 0;
  const top = chartTop(Math.max(total, averageTotal));
  const xOf = (i: number) => ((i + 1) / Math.max(1, count)) * 100;
  const yOf = (value: number) => 100 - (value / top) * 100;
  const best = curve.reduce(
    (found, p, i) => (p.points > (curve[found]?.points ?? 0) ? i : found),
    -1,
  );

  const heading = (
    <h2 id="my-season" className={SECTION_TITLE}>
      {text.mySeason}
    </h2>
  );
  const shell =
    "flex flex-col gap-3 rounded-card bg-game-card p-4 text-game-ink ring-1 ring-game-line";

  if (count === 0) {
    return (
      <section aria-labelledby="my-season" className={shell}>
        {heading}
        <svg viewBox="0 0 350 80" aria-hidden="true" className="h-20 w-full opacity-40">
          <path
            d="M0 75 L90 60 L180 45 L270 25 L350 8"
            fill="none"
            strokeWidth="3"
            strokeDasharray="6 6"
            className="stroke-current"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <p className="text-sm opacity-80">{t.emptyBody}</p>
        {firstPronoHref ? (
          <Link
            href={firstPronoHref}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-game-action px-4 font-extrabold text-white shadow-[0_3px_0_var(--game-action-shadow)]"
          >
            {t.emptyAction}
          </Link>
        ) : null}
      </section>
    );
  }

  const point = curve[selected]!;
  const lastDay = dayKey(curve.at(-1)!.startsAt);
  const lastEvening = curve
    .filter((p) => dayKey(p.startsAt) === lastDay)
    .reduce((sum, p) => sum + p.points, 0);
  const line = (values: number[]) =>
    [0, ...values].map((v, i) => `${(i / count) * 100} ${yOf(v)}`).join(" L");
  const mid = Math.floor((count - 1) / 2);
  const dateIndexes = [...new Set([0, mid, count - 1])];
  const eventName = (p: CurvePoint) => messages.events.name(p.discipline, p.gender);

  return (
    <section aria-labelledby="my-season" className={shell}>
      {heading}

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p
            className={`w-fit font-game text-[40px] font-black leading-none tabular-nums ${GOLD_POINTS}`}
          >
            {t.total(total)}
          </p>
          <p className="mt-1 text-sm opacity-80">{t.since(count, t.date(curve[0]!.startsAt))}</p>
        </div>
        {lastEvening > 0 ? (
          <p className="shrink-0 rounded-full bg-game-win/20 px-3 py-1 text-sm font-bold text-game-win-text">
            {t.lastEvening(lastEvening)}
          </p>
        ) : null}
      </div>

      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="relative my-5 w-8 shrink-0 font-game text-xs tabular-nums opacity-80"
        >
          {[top, top / 2, 0].map((v) => (
            <span
              key={v}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${yOf(v)}%` }}
            >
              {v}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative mx-5 my-5 h-36" role="group" aria-label={t.chart(count, total)}>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
              className="absolute inset-0 size-full overflow-visible"
            >
              {[0, 50, 100].map((y) => (
                <line
                  key={y}
                  x1="0"
                  x2="100"
                  y1={y}
                  y2={y}
                  strokeWidth="1"
                  className="stroke-current opacity-20"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <path
                d={`M${line(curve.map((p) => p.total))} L100 100 L0 100 Z`}
                className="fill-game-gold"
                opacity="0.15"
              />
              <path
                d={`M${line(curve.map((p) => p.total))}`}
                fill="none"
                strokeWidth="3"
                strokeLinejoin="round"
                className="stroke-game-gold-stroke"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={`M${line(average)}`}
                fill="none"
                strokeWidth="2"
                strokeDasharray="4 4"
                className="stroke-game-ink-soft"
                vectorEffect="non-scaling-stroke"
              />
              <line
                x1={xOf(selected)}
                x2={xOf(selected)}
                y1={yOf(point.total)}
                y2="100"
                strokeWidth="1.5"
                strokeDasharray="3 3"
                className="stroke-game-gold-stroke"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {curve.map((p, i) => {
              const active = i === selected;
              return (
                <button
                  key={p.eventId}
                  type="button"
                  aria-pressed={active}
                  aria-label={t.pointLabel(eventName(p), t.date(p.startsAt), p.points, p.total)}
                  onClick={() => setChosen(i)}
                  className="absolute flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-game-gold"
                  style={{ left: `${xOf(i)}%`, top: `${yOf(p.total)}%` }}
                >
                  {i === best && !active ? (
                    <span
                      aria-hidden="true"
                      className="size-4 rounded-full border-[3px] border-game-gold-stroke bg-game-inset"
                      data-best="true"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`block rounded-full ${
                        active
                          ? "size-4 bg-game-gold ring-4 ring-game-gold/40"
                          : p.points > 0
                            ? "size-3 bg-game-ink"
                            : "size-3 bg-game-ink-muted"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div aria-hidden="true" className="relative mx-5 h-4 text-xs opacity-80">
            {dateIndexes.map((i) => (
              <span
                key={i}
                className="absolute -translate-x-1/2 whitespace-nowrap"
                style={{ left: `${xOf(i)}%` }}
              >
                {t.date(curve[i]!.startsAt)}
              </span>
            ))}
          </div>
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-game-ink-soft">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded bg-game-gold-stroke" />
          {t.you}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="w-4 border-t-2 border-dashed border-game-ink-soft" />
          {t.average(Math.round(averageTotal))}
        </span>
      </p>

      <div
        aria-live="polite"
        className="flex flex-col gap-1 rounded-card border border-game-gold p-3"
      >
        <p className="text-xs opacity-80">{t.detailTotal(t.date(point.startsAt), point.total)}</p>
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-bold [overflow-wrap:anywhere]">{eventName(point)}</p>
          <p
            className={`shrink-0 font-game font-bold tabular-nums ${
              point.points > 0 ? "text-game-win-text" : "opacity-70"
            }`}
          >
            {messages.format.gain(point.points)}
          </p>
        </div>
        <p className="text-sm">{reasonText(point.reason)}</p>
      </div>

      <p className="text-xs opacity-80">{t.help}</p>
    </section>
  );
}
