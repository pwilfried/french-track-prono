"use client";

import { useEffect, useId, useRef, useState } from "react";

import type { DisciplineSheetView } from "@/application/discipline-sheets";
import { messages } from "@/app/messages.fr";
import { Info } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { DisciplineFamily } from "@/domain/discipline";
import { diagramOf } from "@/domain/discipline-sheet";
import type { EventGender } from "@/domain/event";
import { cn } from "@/lib/utils";

import { DisciplineDiagram } from "./discipline-diagram";

const t = messages.disciplineSheet;

/** What the sheet holds while it opens: being read, read (null: no sheet), or not readable. */
export type SheetState = "loading" | "error" | DisciplineSheetView | null;

/**
 * The sheet of a discipline for a beginner (#1352, track B « L'épreuve dessinée », chosen by Prince
 * on 22 Dec 2026), in this order: the drawing of the event, what it is, the records, the prediction
 * tip, the favourites. A part with nothing in it is left out; no emoji.
 */
export function DisciplineSheetContent({
  discipline,
  gender,
  state,
  onRetry,
}: {
  discipline: string;
  gender: EventGender;
  state: SheetState;
  onRetry?: () => void;
}) {
  const id = useId();
  const diagram = diagramOf(discipline, gender);
  const label = messages.events.name(discipline, gender);
  const view = state !== "loading" && state !== "error" ? state : null;
  const empty =
    !diagram &&
    state !== "loading" &&
    state !== "error" &&
    (!view ||
      (!view.description &&
        !view.tip &&
        view.records.length === 0 &&
        view.favourites.length === 0));

  return (
    <div className="flex flex-col gap-5">
      {/* The drawing is known here: it shows at once, the texts follow. */}
      {diagram && <DisciplineDiagram diagram={diagram} label={t.drawing(label)} />}
      {state === "loading" && (
        <p role="status" className="text-sm text-game-ink-soft">
          {t.loading}
        </p>
      )}
      {state === "error" && (
        <div role="alert" className="flex flex-col items-start gap-2">
          <p className="text-sm font-semibold text-game-alert-text">{t.error}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex min-h-11 items-center rounded-xl bg-game-inset px-4 text-sm font-bold ring-1 ring-game-edge"
            >
              {t.retry}
            </button>
          )}
        </div>
      )}
      {empty && <p className="text-sm text-game-ink-soft">{t.empty}</p>}
      {view?.description && <p className="text-[17px] leading-relaxed">{view.description}</p>}
      {view && view.records.length > 0 && (
        <section aria-labelledby={`${id}-records`} className="flex flex-col gap-2">
          <h3 id={`${id}-records`} className="sr-only">
            {t.records}
          </h3>
          <ul className="grid grid-cols-2 gap-2.5">
            {view.records.map((record) => (
              <li
                key={record.scope}
                className="flex min-w-0 flex-col gap-0.5 rounded-[14px] bg-game-inset p-3"
              >
                <span className="text-sm text-game-ink-soft">{t.record[record.scope]}</span>
                <span className="font-game text-3xl leading-none font-black tabular-nums">
                  {record.mark}
                </span>
                <span className="text-sm break-words">{t.holder(record.holder, record.year)}</span>
                <span className="text-xs text-game-ink-soft">{t.updatedOn(record.updatedOn)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {view?.tip && (
        <section
          aria-labelledby={`${id}-tip`}
          className="flex flex-col gap-1.5 rounded-[18px] bg-game-inset p-4"
        >
          <h3 id={`${id}-tip`} className="font-game text-lg font-black uppercase">
            {t.tip}
          </h3>
          <p className="leading-relaxed">{view.tip}</p>
        </section>
      )}
      {view && view.favourites.length > 0 && (
        <section aria-labelledby={`${id}-favourites`} className="flex flex-col gap-1">
          <h3 id={`${id}-favourites`} className="font-game text-lg font-black uppercase">
            {t.favourites(gender)}
          </h3>
          <ol className="flex flex-col">
            {view.favourites.map((f) => (
              <li
                key={f.athleteId}
                className="flex min-h-12 items-center gap-3 border-b border-game-edge last:border-b-0"
              >
                <span className="w-10 shrink-0 text-sm font-bold text-game-ink-soft">
                  {f.countryCode}
                </span>
                <span className="min-w-0 flex-1 break-words">{f.name}</span>
                <span className="flex shrink-0 flex-col items-end">
                  {f.mark && (
                    <span className="font-game text-xl font-black tabular-nums">{f.mark}</span>
                  )}
                  {f.odds !== null && (
                    <span className="text-xs text-game-ink-soft">{t.odds(f.odds)}</span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/**
 * « C'est quoi ? » (#1352): a line-icon button that opens the sheet of the discipline over the
 * page, so that a podium in progress stays as it is. The sheet is read when it first opens;
 * Escape, the × and a touch outside close it.
 */
export function DisciplineSheetButton({
  discipline,
  gender,
  family,
  load,
  className,
}: {
  discipline: string;
  gender: EventGender;
  family?: DisciplineFamily | null;
  load: () => Promise<SheetState>;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);

  // The sheet goes away with its dialog: once it is gone, the focus comes back to « C'est quoi ? ».
  useEffect(() => {
    if (open) opened.current = true;
    else if (opened.current) button.current?.focus();
  }, [open]);
  const [state, setState] = useState<SheetState | undefined>(undefined);
  const name = messages.events.name(discipline, gender);

  const read = () => {
    setState("loading");
    load().then(setState, () => setState("error"));
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-label={t.openLabel(name)}
        onClick={() => {
          setOpen(true);
          if (state === undefined || state === "error") read();
        }}
        className={cn(
          "inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-game-ink ring-1 ring-game-edge focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-game-gold",
          className,
        )}
      >
        <Info className="size-4" />
        {t.open}
      </button>
      {/* Mounted only while open: a closed sheet leaves no hidden text on a list of cards. */}
      {open && (
        <BottomSheet
          game
          open
          onClose={() => setOpen(false)}
          title={name}
          header={
            family ? (
              <p className="-mt-2 text-sm text-game-ink-soft">
                {messages.disciplines.family[family]}
              </p>
            ) : undefined
          }
        >
          <DisciplineSheetContent
            discipline={discipline}
            gender={gender}
            state={state ?? "loading"}
            onRetry={read}
          />
        </BottomSheet>
      )}
    </>
  );
}
