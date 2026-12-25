"use client";

import { useState, useTransition, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { DisciplineReview, DisciplineRulesChange } from "@/application/disciplines";
import type { ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import { Animal } from "@/components/band/animal";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronRight } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { animalOrHare } from "@/domain/band";
import { formatMark, parseMark, type Discipline, type MarkUnit } from "@/domain/discipline";
import { MARK_MAX_LENGTH, type MarkRange } from "@/domain/mark-range";

const text = messages.disciplines;

/**
 * A discipline of the list; `review`: what its marks say of its bounds and whether it can go
 * (#2379); `sheet`: its texts and records, under its rules when it is open.
 */
export type DisciplineItem = Discipline & { review?: DisciplineReview; sheet?: ReactNode };

export type SaveRules = (
  change: DisciplineRulesChange,
) => Promise<{ undoId: string } | { error: ErrorCode }>;
type RemoveDiscipline = (name: string) => Promise<{ error?: ErrorCode }>;
type UndoRules = (id: string) => Promise<{ outcome: UndoOutcome } | { error: ErrorCode }>;

/**
 * Back-office › Disciplines (#1320, boards/1310 `Disciplines` and `DisciplineFiche`): the
 * disciplines by family with their tolerance, their « Chrono » margin and their plausible marks,
 * under the ones to look at (#2379). A tap opens the sheet of one: its rules, for it alone or for its
 * family, « Annuler » once saved, then its texts and records, and its end when nothing uses it.
 */
export function DisciplineBoard({
  disciplines,
  next,
  save,
  undo,
  remove,
}: {
  /** In the order they are shown: by family. */
  disciplines: readonly DisciplineItem[];
  /** The first competition a change counts for; null when none is planned. */
  next: string | null;
  save: SaveRules;
  undo: UndoRules;
  remove: RemoveDiscipline;
}) {
  const [openName, setOpenName] = useState<string | null>(null);
  const open = disciplines.find((d) => d.name === openName);
  // Just deleted, no longer in the list: the sheet stays to say so.
  const [removed, setRemoved] = useState<string | null>(null);
  const close = () => {
    setOpenName(null);
    setRemoved(null);
  };
  const families = [...new Set(disciplines.map((d) => d.family))];

  return (
    <div className="flex flex-col gap-5">
      <WatchCard disciplines={disciplines} onOpen={setOpenName} />
      {families.map((family) => (
        <section key={family} aria-labelledby={`family-${family}`} className="flex flex-col gap-2">
          <h2
            id={`family-${family}`}
            className="flex items-center gap-2 font-game text-xl leading-none font-black uppercase"
          >
            <Animal kind={animalOrHare(family)} className="size-8" />
            {text.family[family]}
          </h2>
          <ul className="divide-y divide-border overflow-hidden rounded-card border border-border bg-card">
            {disciplines
              .filter((d) => d.family === family)
              .map((d) => (
                <li key={d.name}>
                  <button
                    type="button"
                    onClick={() => setOpenName(d.name)}
                    className="flex min-h-15 w-full items-center gap-3 px-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="font-semibold [overflow-wrap:anywhere]">{d.name}</span>
                      <span className="text-[13px] text-muted-foreground">
                        {text.rules.line(
                          messages.picker.tolerance(d.tolerance, d.unit),
                          messages.picker.tolerance(d.chronoMargin, d.unit),
                          messages.picker.rangeMark(d.markRange.min, d.unit),
                          messages.picker.rangeMark(d.markRange.max, d.unit),
                        )}
                      </span>
                    </span>
                    {outOf(d) > 0 && (
                      <span className="shrink-0 text-[13px] font-semibold text-gold-ink">
                        {text.watch.title}
                      </span>
                    )}
                    <ChevronRight className="size-5 shrink-0" />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}

      <BottomSheet
        game
        open={!!open || removed !== null}
        onClose={close}
        title={removed ?? open?.name ?? ""}
      >
        {removed !== null ? (
          <p role="status" className="font-semibold">
            {text.use.removed(removed)}
          </p>
        ) : null}
        {open && removed === null && (
          <div className="flex flex-col gap-4">
            {open.review && <UseLine family={text.family[open.family]} review={open.review} />}
            <RulesForm
              key={open.name}
              discipline={open}
              familySize={disciplines.filter((d) => d.family === open.family).length}
              next={next}
              save={save}
              undo={undo}
            />
            {open.sheet}
            {open.review?.used === false && (
              <RemoveButton
                key={`remove-${open.name}`}
                name={open.name}
                remove={remove}
                onRemoved={() => setRemoved(open.name)}
              />
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

/** How many results of this month are out of the bounds of the discipline. */
const outOf = ({ review }: DisciplineItem) =>
  review ? review.outThisMonth.below + review.outThisMonth.above : 0;

const WATCHED = 3;

/** « À regarder » (#2379): the disciplines whose results left the bounds this month, most first. */
function WatchCard({
  disciplines,
  onOpen,
}: {
  disciplines: readonly DisciplineItem[];
  onOpen: (name: string) => void;
}) {
  const watched = disciplines.filter((d) => outOf(d) > 0).sort((a, b) => outOf(b) - outOf(a));
  if (watched.length === 0) return null;
  const others = watched.length - WATCHED;
  return (
    <section
      aria-labelledby="disciplines-watch"
      className="flex flex-col gap-1 rounded-card border border-game-gold-stroke bg-card p-3.5"
    >
      <h2 id="disciplines-watch" className="text-[13px] font-bold text-gold-ink">
        {text.watch.title}
      </h2>
      <ul className="divide-y divide-border">
        {watched.slice(0, WATCHED).map((d) => {
          const out = d.review!.outThisMonth;
          return (
            <li key={d.name}>
              <button
                type="button"
                onClick={() => onOpen(d.name)}
                className="flex min-h-11 w-full items-center gap-3 py-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-bold [overflow-wrap:anywhere]">
                    {text.watch.line(d.name, outOf(d))}
                  </span>
                  <span className="text-[13px] text-muted-foreground">
                    {text.watch.ifTrue(
                      outOf(d),
                      (["below", "above"] as const)
                        .filter((side) => out[side] > 0)
                        .map((side) => text.watch.advice[side]),
                    )}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0" />
              </button>
            </li>
          );
        })}
      </ul>
      {others > 0 && (
        <p className="text-[13px] text-muted-foreground">{text.watch.others(others)}</p>
      )}
    </section>
  );
}

/** Under the name: the family, how many events use the discipline, whether it can go. */
function UseLine({ family, review }: { family: string; review: DisciplineReview }) {
  return (
    <p className="text-[13px] text-game-ink-soft">
      {review.events > 0
        ? text.use.events(family, review.events)
        : review.used
          ? text.use.elsewhere(family)
          : text.use.never(family)}
    </p>
  );
}

/** « Supprimer la discipline », asked twice: there is no « Annuler » after it. */
function RemoveButton({
  name,
  remove,
  onRemoved,
}: {
  name: string;
  remove: RemoveDiscipline;
  onRemoved: () => void;
}) {
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [pending, start] = useTransition();
  if (!asked) {
    return (
      <button type="button" onClick={() => setAsked(true)} className={GAME_OUTLINE_BUTTON}>
        {text.use.remove}
      </button>
    );
  }
  const confirm = () =>
    start(async () => {
      setError(null);
      const result = await remove(name);
      if (result.error) setError(result.error);
      else onRemoved();
    });
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border-2 border-game-edge-strong p-3">
      <p className="font-semibold">{text.use.ask(name)}</p>
      {error && (
        <p role="alert" className="text-sm font-semibold text-game-alert-text">
          {messages.errors[error]}
        </p>
      )}
      <button type="button" disabled={pending} onClick={confirm} className={GAME_ACTION_BUTTON}>
        {pending ? text.use.removing : text.use.confirm}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => setAsked(false)}
        className={GAME_OUTLINE_BUTTON}
      >
        {text.use.keep}
      </button>
    </div>
  );
}

/** What was typed, « 0,05 » or « 0.05 », as a number; an empty field is 0, never a valid value. */
const read = (typed: string) => Number(typed.replace(",", "."));
const written = (value: number) => String(value).replace(".", ",");
/** A bound as athletics writes it, « 45,94 » or « 1:02,00 ». */
const writtenMark = (value: number, unit: MarkUnit) => formatMark(value, unit).replace(".", ",");
const MARK_KEYBOARD = { time: "text", distance: "decimal", points: "numeric" } as const;

type Notice =
  | { kind: "saved"; text: string; undoId: string }
  | { kind: "undone" }
  | { kind: "error"; text: string };

function RulesForm({
  discipline,
  familySize,
  next,
  save,
  undo,
}: {
  discipline: DisciplineItem;
  familySize: number;
  next: string | null;
  save: SaveRules;
  undo: UndoRules;
}) {
  const { name, unit } = discipline;
  const family = text.family[discipline.family];
  // What the admin typed; null: the value in force, which « Annuler » puts back.
  const [tolerance, setTolerance] = useState<string | null>(null);
  const [margin, setMargin] = useState<string | null>(null);
  const [min, setMin] = useState<string | null>(null);
  const [max, setMax] = useState<string | null>(null);
  const [wholeFamily, setWholeFamily] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();
  // An unreadable bound is no number, never a valid one.
  const markRange: MarkRange = {
    min: min === null ? discipline.markRange.min : (parseMark(min, unit) ?? NaN),
    max: max === null ? discipline.markRange.max : (parseMark(max, unit) ?? NaN),
  };
  const boundsChanged =
    markRange.min !== discipline.markRange.min || markRange.max !== discipline.markRange.max;
  const suggested = discipline.review?.suggested;
  const change = {
    name,
    tolerance: tolerance === null ? discipline.tolerance : read(tolerance),
    chronoMargin: margin === null ? discipline.chronoMargin : read(margin),
    wholeFamily,
    ...(boundsChanged ? { markRange } : {}),
  };
  const gapsChanged =
    wholeFamily ||
    change.tolerance !== discipline.tolerance ||
    change.chronoMargin !== discipline.chronoMargin;
  const changed = gapsChanged || boundsChanged;

  const reset = () => {
    setTolerance(null);
    setMargin(null);
    setMin(null);
    setMax(null);
    setWholeFamily(false);
  };
  const submit = () =>
    start(async () => {
      const result = await save(change);
      if ("error" in result) {
        setNotice({ kind: "error", text: messages.errors[result.error] });
        return;
      }
      const what = wholeFamily ? text.rules.family(family) : name;
      setNotice({
        kind: "saved",
        text: !boundsChanged
          ? text.rules.saved(what, next)
          : gapsChanged
            ? text.rules.savedBoth(what, next)
            : text.rules.savedBounds(what),
        undoId: result.undoId,
      });
      reset();
    });
  const goBack = (undoId: string) =>
    start(async () => {
      const result = await undo(undoId);
      if ("error" in result) {
        setNotice({ kind: "error", text: messages.errors[result.error] });
      } else if (result.outcome === "undone") {
        setNotice({ kind: "undone" });
        reset();
      } else {
        setNotice({ kind: "error", text: messages.adminLog.undoOutcome[result.outcome] });
      }
    });
  const typing = (set: (value: string) => void) => (value: string) => {
    setNotice(null);
    set(value);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-3"
    >
      <GapField
        label={text.rules.tolerance}
        hint={text.rules.toleranceHint}
        unit={text.unit[unit]}
        value={tolerance ?? written(discipline.tolerance)}
        onChange={typing(setTolerance)}
      />
      <GapField
        label={text.rules.margin}
        hint={text.rules.marginHint}
        unit={text.unit[unit]}
        value={margin ?? written(discipline.chronoMargin)}
        onChange={typing(setMargin)}
      />
      {familySize > 1 && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={wholeFamily}
            onChange={(event) => {
              setNotice(null);
              setWholeFamily(event.target.checked);
            }}
            className="size-6 shrink-0 accent-game-gold"
          />
          {text.rules.wholeFamily(family, familySize)}
        </label>
      )}
      <p className="text-sm text-game-ink-soft">{text.rules.from(next)}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-bold">{text.bounds.title}</legend>
        <p className="text-[13px] text-game-ink-soft">{text.bounds.hint}</p>
        <div className="flex items-center gap-2">
          <BoundField
            label={text.bounds.min}
            unit={unit}
            value={min ?? writtenMark(discipline.markRange.min, unit)}
            onChange={typing(setMin)}
          />
          <span aria-hidden="true">{text.bounds.to}</span>
          <BoundField
            label={text.bounds.max}
            unit={unit}
            value={max ?? writtenMark(discipline.markRange.max, unit)}
            onChange={typing(setMax)}
          />
          <span className="w-7 text-sm">{text.unit[unit]}</span>
        </div>
        {suggested &&
          (suggested.range.min !== markRange.min || suggested.range.max !== markRange.max) && (
            <div className="flex items-center gap-2.5 rounded-xl border border-game-gold-stroke px-3 py-2.5">
              <p className="min-w-0 flex-1 text-[13px]">
                {text.bounds.suggested(
                  suggested.count,
                  messages.picker.rangeMark(suggested.range.min, unit),
                  messages.picker.rangeMark(suggested.range.max, unit),
                )}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setMin(writtenMark(suggested.range.min, unit));
                  setMax(writtenMark(suggested.range.max, unit));
                }}
                className="min-h-11 shrink-0 rounded-[10px] bg-game-gold px-3.5 font-bold text-game-night focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-game-ink"
              >
                {text.bounds.take}
              </button>
            </div>
          )}
      </fieldset>
      {notice?.kind === "saved" ? (
        <div className="flex flex-col gap-2.5 rounded-xl border-2 border-game-gold-stroke p-3">
          <p role="status" className="font-semibold">
            {notice.text}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => goBack(notice.undoId)}
            className={GAME_OUTLINE_BUTTON}
          >
            {pending ? text.rules.undoing : text.rules.undo}
          </button>
        </div>
      ) : (
        <>
          {notice?.kind === "undone" && (
            <p role="status" className="text-sm font-semibold">
              {text.rules.undone}
            </p>
          )}
          {notice?.kind === "error" && (
            <p role="alert" className="text-sm font-semibold text-game-alert-text">
              {notice.text}
            </p>
          )}
          <button type="submit" disabled={pending || !changed} className={GAME_ACTION_BUTTON}>
            {pending ? text.rules.saving : text.save}
          </button>
        </>
      )}
    </form>
  );
}

/** One bound, written like a mark: « 1:02,00 » as well as « 62 ». */
function BoundField({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: MarkUnit;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      aria-label={label}
      inputMode={MARK_KEYBOARD[unit]}
      autoComplete="off"
      maxLength={MARK_MAX_LENGTH}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="min-h-12 w-0 min-w-0 flex-1 rounded-xl border-2 border-game-edge-strong bg-background px-2.5 font-mono text-base text-foreground tabular-nums"
    />
  );
}

/** One gap, ± in the unit of the discipline. */
function GapField({
  label,
  hint,
  unit,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-bold">{label}</span>
        <span className="text-[13px] text-game-ink-soft">{hint}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span aria-hidden="true">±</span>
        <input
          aria-label={label}
          inputMode="decimal"
          autoComplete="off"
          maxLength={6}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-h-12 w-20 rounded-xl border-2 border-game-edge-strong bg-background px-2.5 font-mono text-base text-foreground tabular-nums"
        />
        <span className="w-7 text-sm">{unit}</span>
      </span>
    </label>
  );
}
