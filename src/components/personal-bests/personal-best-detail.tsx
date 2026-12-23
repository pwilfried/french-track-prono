import Link, { type LinkProps } from "next/link";

import { messages } from "@/app/messages.fr";
import { gameNumber } from "@/components/my-predictions/format";
import type { PbFinal } from "@/domain/personal-best";
import { cn } from "@/lib/utils";

import { pbDay } from "./format";

const text = messages.personalBests;

/** Finals listed at once on the page of a discipline, and added by each « Voir plus ». */
export const FINALS_PAGE = 7;

function Tile({ label, value, gold }: { label: string; value: number | null; gold?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-card bg-game-card p-4 ring-1 ring-game-line">
      <span className="text-sm text-game-ink-soft">{label}</span>
      {value === null ? (
        <span className="text-sm">{text.noSb}</span>
      ) : (
        <span
          className={cn(
            gameNumber,
            "text-5xl leading-none font-black",
            gold ? "text-game-gold-text" : "text-game-ink",
          )}
        >
          {value}
        </span>
      )}
    </div>
  );
}

/**
 * The page of one discipline in « Mes PB » (#1828): the PB, the SB of the season, then the latest
 * finals as bars (the PB in gold), cut after `shown` with « Voir plus ».
 */
export function PersonalBestDetail({
  pb,
  sb,
  season,
  finals,
  shown,
  moreHref,
}: {
  pb: number;
  sb: number | null;
  /** « 2026-27 ». */
  season: string;
  /** Latest first. */
  finals: PbFinal[];
  shown: number;
  moreHref: LinkProps["href"];
}) {
  const top = Math.max(1, ...finals.map((f) => f.points));
  // The final that holds the PB: the first one that reached it, as the list of PBs says.
  const holder = [...finals].reverse().find((f) => f.points === pb);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-3">
        <Tile label={text.pb} value={pb} gold />
        <Tile label={text.sb(season)} value={sb} />
      </div>
      <section aria-labelledby="pb-finals" className="flex flex-col gap-2">
        <h2 id="pb-finals" className="font-game text-2xl leading-none font-black uppercase">
          {text.lastFinals}
        </h2>
        <ol className="-mx-4 flex flex-col divide-y divide-game-lane/60 bg-game-tartan text-white">
          {finals.slice(0, shown).map((f) => {
            const best = f === holder;
            return (
              <li key={f.eventId} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span className="flex w-28 shrink-0 flex-col text-sm leading-tight">
                  <span className="font-bold [overflow-wrap:anywhere]">{f.place}</span>
                  <span>{pbDay(f.startsAt)}</span>
                </span>
                <span aria-hidden="true" className="h-4 min-w-0 flex-1">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      best ? "bg-game-gold" : "bg-white/85",
                    )}
                    style={{ width: `${Math.max(4, (f.points / top) * 100)}%` }}
                  />
                </span>
                <span
                  className={cn(
                    gameNumber,
                    "w-8 shrink-0 text-right text-2xl font-black",
                    best && "text-game-gold",
                  )}
                >
                  <span aria-hidden="true">{f.points}</span>
                  <span className="sr-only">
                    {messages.format.pts(f.points)}
                    {best ? `, ${text.pb}` : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
        {finals.length > shown && (
          <Link
            href={moreHref}
            scroll={false}
            className="mt-2 flex min-h-12 items-center justify-center rounded-xl border border-game-edge-strong px-4 font-bold"
          >
            {text.more}
          </Link>
        )}
      </section>
      <p className="text-sm text-game-ink-soft">{text.footnote}</p>
    </div>
  );
}
