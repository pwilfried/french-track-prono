"use client";

import { useState, useTransition, type ReactNode } from "react";

import { messages } from "@/app/messages.fr";
import type { DisciplineRulesChange } from "@/application/disciplines";
import type { ErrorCode } from "@/application/errors";
import type { UndoOutcome } from "@/application/list-admin-actions";
import { Animal } from "@/components/band/animal";
import { GAME_ACTION_BUTTON, GAME_OUTLINE_BUTTON } from "@/components/game/game-buttons";
import { ChevronRight } from "@/components/game/icons";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { animalOrHare } from "@/domain/band";
import type { Discipline } from "@/domain/discipline";

const text = messages.disciplines;

/** A discipline of the list; `sheet`: its texts and records, under its rules when it is open. */
export type DisciplineItem = Discipline & { sheet?: ReactNode };

export type SaveRules = (
  change: DisciplineRulesChange,
) => Promise<{ undoId: string } | { error: ErrorCode }>;
type UndoRules = (id: string) => Promise<{ outcome: UndoOutcome } | { error: ErrorCode }>;

/**
 * Back-office › Disciplines (#1320, boards/1310 `Disciplines` and `DisciplineFiche`): the
 * disciplines by family with their tolerance and their « Chrono » margin. A tap opens the sheet of
 * one: its rules, for it alone or for its family, « Annuler » once saved, then its texts and records.
 */
export function DisciplineBoard({
  disciplines,
  next,
  save,
  undo,
}: {
  /** In the order they are shown: by family. */
  disciplines: readonly DisciplineItem[];
  /** The first competition a change counts for; null when none is planned. */
  next: string | null;
  save: SaveRules;
  undo: UndoRules;
}) {
  const [openName, setOpenName] = useState<string | null>(null);
  const open = disciplines.find((d) => d.name === openName);
  const families = [...new Set(disciplines.map((d) => d.family))];

  return (
    <div className="flex flex-col gap-5">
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
                        )}
                      </span>
                    </span>
                    <ChevronRight className="size-5 shrink-0" />
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}

      <BottomSheet game open={!!open} onClose={() => setOpenName(null)} title={open?.name ?? ""}>
        {open && (
          <div className="flex flex-col gap-4">
            <RulesForm
              key={open.name}
              discipline={open}
              familySize={disciplines.filter((d) => d.family === open.family).length}
              next={next}
              save={save}
              undo={undo}
            />
            {open.sheet}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}

/** What was typed, « 0,05 » or « 0.05 », as a number; an empty field is 0, never a valid value. */
const read = (typed: string) => Number(typed.replace(",", "."));
const written = (value: number) => String(value).replace(".", ",");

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
  discipline: Discipline;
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
  const [wholeFamily, setWholeFamily] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();
  const change = {
    name,
    tolerance: tolerance === null ? discipline.tolerance : read(tolerance),
    chronoMargin: margin === null ? discipline.chronoMargin : read(margin),
    wholeFamily,
  };
  const changed =
    wholeFamily ||
    change.tolerance !== discipline.tolerance ||
    change.chronoMargin !== discipline.chronoMargin;

  const reset = () => {
    setTolerance(null);
    setMargin(null);
    setWholeFamily(false);
  };
  const submit = () =>
    start(async () => {
      const result = await save(change);
      if ("error" in result) {
        setNotice({ kind: "error", text: messages.errors[result.error] });
        return;
      }
      setNotice({
        kind: "saved",
        text: text.rules.saved(wholeFamily ? text.rules.family(family) : name, next),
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
          <p className="text-sm text-game-ink-soft">{text.rules.from(next)}</p>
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
