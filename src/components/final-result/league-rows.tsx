"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import { gameNumber, HitMark } from "@/components/my-predictions/format";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { PickHit } from "@/domain/prediction-history";
import { cn } from "@/lib/utils";
import { sendSafely } from "@/lib/safe-action";

const text = messages.finalResult;

/** My place on the final in a league, or among all the players (`id` null). */
export type LeagueRow = {
  id: string | null;
  name: string;
  rank: number;
  count: number;
  best: { pseudo: string; points: number };
  mineBest: boolean;
};

/** What a league's sheet shows (#1453), read when it opens. */
export type LeagueSheetView = {
  favourite: { name: string; count: number; total: number; right: boolean } | null;
  perfect: { count: number; total: number };
  lines: {
    key: string;
    rank: number | null;
    pseudo: string;
    mine: boolean;
    picks: { name: string; hit: Exclude<PickHit, "pending"> }[];
    points: number | null;
  }[];
};

/** Under the name: the best prediction, or that it is mine. */
function phrase(row: LeagueRow) {
  if (row.id !== null && row.count === 1) return text.leagues.alone;
  if (row.mineBest) return row.id === null ? text.leagues.mineBestAll : text.leagues.mineBest;
  return text.leagues.best(row.best.pseudo, row.best.points);
}

function RowBody({ row }: { row: LeagueRow }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold break-words">{row.name}</span>
        <span className="text-sm text-game-ink-soft">{phrase(row)}</span>
      </span>
      <span aria-hidden="true" className="flex shrink-0 items-baseline gap-1">
        <span className={cn(gameNumber, "text-3xl font-black text-game-ink")}>
          {text.leagues.rank(row.rank)}
        </span>
        <span className="text-sm text-game-ink-soft">{text.leagues.of(row.count)}</span>
      </span>
    </>
  );
}

/**
 * « Toi dans tes ligues sur cette finale » (#1453): a line per league where my podium counts, then
 * « Tous les joueurs ». A league opens its sheet, read when it opens (`load`); all the players open
 * nothing: their podiums are never shown one by one.
 */
export function LeagueRows({
  rows,
  load,
}: {
  rows: LeagueRow[];
  load: (leagueId: string) => Promise<LeagueSheetView | "error">;
}) {
  const [open, setOpen] = useState<LeagueRow | null>(null);
  const [sheet, setSheet] = useState<LeagueSheetView | "error" | null>(null);
  const [pending, start] = useTransition();

  const show = (row: LeagueRow) => {
    setOpen(row);
    setSheet(null);
    start(async () => {
      const read = await sendSafely(() => load(row.id!));
      setSheet(typeof read === "object" && "error" in read ? "error" : read);
    });
  };

  return (
    <section aria-labelledby="final-leagues" className="flex flex-col gap-2">
      <h2 id="final-leagues" className="text-lg font-bold">
        {text.leagues.title}
      </h2>
      <ul className="flex flex-col overflow-hidden rounded-[14px] bg-game-card ring-1 ring-game-edge">
        {rows.map((row, n) => (
          <li key={row.id ?? "all"} className={cn(n > 0 && "border-t border-game-edge")}>
            {row.id === null ? (
              <div className="flex min-h-15 items-center gap-3 px-3.5 py-2">
                <RowBody row={row} />
                <span className="sr-only">
                  {text.leagues.rank(row.rank)} {text.leagues.of(row.count)}
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => show(row)}
                aria-label={text.leagues.rowLabel(row.name, row.rank, row.count)}
                className="flex min-h-15 w-full items-center gap-3 px-3.5 py-2 text-left focus-visible:ring-2 focus-visible:ring-game-gold focus-visible:outline-none"
              >
                <RowBody row={row} />
                <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
                  <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth={2} />
                </svg>
              </button>
            )}
          </li>
        ))}
      </ul>
      <BottomSheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.name ?? ""}
        className="bg-game-inset text-game-ink"
      >
        {pending || sheet === null ? (
          <p role="status" className="py-6 text-center text-sm text-game-ink-soft">
            {text.sheet.loading}
          </p>
        ) : sheet === "error" ? (
          <p role="alert" className="py-6 text-center text-sm">
            {text.sheet.error}
          </p>
        ) : (
          <LeagueSheetContent sheet={sheet} />
        )}
      </BottomSheet>
    </section>
  );
}

/** The sheet of a league: its favourite, its perfect podiums, then its podiums best first. */
export function LeagueSheetContent({ sheet }: { sheet: LeagueSheetView }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        <p className="flex flex-col rounded-xl bg-game-card p-3 text-sm">
          <strong className="text-base">
            {sheet.favourite ? text.sheet.favourite(sheet.favourite.name) : text.sheet.shared}
          </strong>
          {sheet.favourite
            ? text.sheet.favouriteText(
                sheet.favourite.count,
                sheet.favourite.total,
                sheet.favourite.right,
              )
            : text.sheet.sharedText}
        </p>
        <p className="flex flex-col rounded-xl bg-game-card p-3 text-sm">
          <strong className={cn(gameNumber, "text-lg")}>
            {text.sheet.perfect(sheet.perfect.count, sheet.perfect.total)}
          </strong>
          {text.sheet.perfectText}
        </p>
      </div>
      <h3 className="text-sm text-game-ink-soft">{text.sheet.listTitle}</h3>
      <ol className="flex flex-col gap-2">
        {sheet.lines.map((line) => (
          <li
            key={line.key}
            aria-current={line.mine ? "true" : undefined}
            className={cn(
              "flex min-h-14 items-center gap-3 rounded-xl px-3 py-2",
              line.mine ? "bg-game-action/15 ring-1 ring-game-action" : "bg-game-card",
            )}
          >
            <span className={cn(gameNumber, "w-6 shrink-0 text-center text-lg font-bold")}>
              {line.rank ?? ""}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold break-words">
                {line.mine ? text.sheet.me : line.pseudo}
              </span>
              <span
                className="flex flex-col text-sm break-words text-game-ink-soft"
                aria-label={text.sheet.picks}
              >
                {line.picks.map((pick, i) => (
                  <span key={i}>
                    <HitMark hit={pick.hit} />
                    {pick.name}
                  </span>
                ))}
              </span>
            </span>
            <span
              className={cn(
                gameNumber,
                "shrink-0 text-xl font-bold",
                line.points && line.points > 0 ? "text-game-win-text" : "",
              )}
            >
              {line.points === null ? "" : text.sheet.points(line.points)}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
