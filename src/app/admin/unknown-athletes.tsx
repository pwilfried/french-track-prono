"use client";

import { useRef } from "react";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import {
  lineGender,
  MAX_CREATED_ATHLETES,
  nearMatchOf,
  newAthleteOf,
  type MeetingLine,
} from "@/domain/race-history";
import { sexToTell } from "@/domain/same-athlete";

const text = messages.adminRaces;

/** The lines of a report the admin may create as athletes: unknown and complete (#1914). */
export function creatableIndexes(lines: MeetingLine[], held: number[] = []): number[] {
  return lines.flatMap((line, i) =>
    line.status === "unknown" && !held.includes(i) && typeof newAthleteOf(line) !== "string"
      ? [i]
      : [],
  );
}

/** The unknown lines that look like an athlete of the catalogue and wait for the admin's tap. */
export function pendingNearIndexes(
  lines: MeetingLine[],
  confirmed: number[],
  refused: number[],
): number[] {
  return lines.flatMap((line, i) =>
    !confirmed.includes(i) && !refused.includes(i) && nearMatchOf(line) ? [i] : [],
  );
}

/**
 * The create buttons of the unknown athletes of a list, to reuse in every place that pastes a
 * list of athletes (#1914, #1918). `selected` holds the numbers of the lines to create; nothing is
 * written until the page saves: the confirmation below only lists what will be created.
 */
export function CreateAllUnknown({
  lines,
  selected,
  onChange,
  disabled,
  held,
}: {
  lines: MeetingLine[];
  selected: number[];
  onChange: (selected: number[]) => void;
  disabled?: boolean;
  /** Lines waiting for another answer (a near match to confirm): not offered for creation. */
  held?: number[];
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const open = creatableIndexes(lines, held)
    .filter((i) => !selected.includes(i))
    .slice(0, Math.max(0, MAX_CREATED_ATHLETES - selected.length));
  if (open.length === 0 && selected.length === 0) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-muted px-3.5 py-3">
      {selected.length > 0 && (
        <p role="status" className="text-sm font-semibold text-success-text">
          {text.createdCount(selected.length)}
        </p>
      )}
      {open.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => sheet.current?.showModal()}
          className={buttonVariants({ variant: "outline" })}
        >
          {text.createAll(open.length)}
        </button>
      )}
      {selected.length > 0 && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([])}
          className={buttonVariants({ variant: "muted" })}
        >
          {text.undoCreate}
        </button>
      )}
      <dialog
        ref={sheet}
        aria-labelledby="create-all-title"
        className="m-auto w-[min(92vw,26rem)] rounded-card border border-border bg-background p-4 text-foreground backdrop:bg-black/50"
      >
        <h3 id="create-all-title" className="font-semibold">
          {text.createAllTitle(open.length)}
        </h3>
        <ul className="my-2 max-h-60 list-disc overflow-y-auto pl-5 text-sm">
          {open.map((i) => (
            <li key={i} className="break-words">
              {lines[i]!.name}
            </li>
          ))}
        </ul>
        <p className="mb-3 text-sm text-muted-foreground">{text.createAllHint}</p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            className={buttonVariants()}
            onClick={() => {
              onChange([...selected, ...open]);
              sheet.current?.close();
            }}
          >
            {text.createAllConfirm}
          </button>
          <button
            type="button"
            className={buttonVariants({ variant: "outline" })}
            onClick={() => sheet.current?.close()}
          >
            {text.createAllCancel}
          </button>
        </div>
      </dialog>
    </div>
  );
}

/** The « Créer » button of one unknown line, or why it cannot be created. */
export function CreateOne({
  line,
  index,
  selected,
  onChange,
  disabled,
}: {
  line: MeetingLine;
  index: number;
  selected: number[];
  onChange: (selected: number[]) => void;
  disabled?: boolean;
}) {
  const fields = newAthleteOf(line);
  if (typeof fields === "string") {
    return <p className="text-sm text-muted-foreground">{text.cannotCreate[fields]}</p>;
  }
  if (selected.includes(index)) {
    return (
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-success-text">{text.created}</span>
        <button
          type="button"
          aria-label={text.undoCreateLine(line.name)}
          onClick={() => onChange(selected.filter((i) => i !== index))}
          className={buttonVariants({ variant: "muted" })}
        >
          {text.undoCreate}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={text.createLine(line.name)}
      disabled={disabled || selected.length >= MAX_CREATED_ATHLETES}
      onClick={() => onChange([...selected, index])}
      className={buttonVariants({ variant: "outline" })}
    >
      {text.create}
    </button>
  );
}

/**
 * « Nom presque reconnu » (#1914): an unknown name that looks like an athlete of the catalogue.
 * « Oui, la relier » links it and keeps the name read as a variant; « Non, un autre » sends it to
 * the unknown. Nothing is linked without the tap, and nothing is written before the page saves.
 */
export function NearMatchCard({
  line,
  onYes,
  onNo,
  disabled,
}: {
  line: MeetingLine;
  onYes: () => void;
  onNo: () => void;
  disabled?: boolean;
}) {
  const match = nearMatchOf(line);
  if (!match) return null;
  const sex = sexToTell(match, lineGender(line), [match]);
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-muted px-3.5 py-3">
      <p className="text-sm font-semibold">
        {text.nearTitle(line.name, messages.withSex(`${match.name} · ${match.countryCode}`, sex))}
      </p>
      <p className="text-sm text-muted-foreground">{text.nearWhy}</p>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          aria-label={text.nearYesLine(line.name)}
          disabled={disabled}
          onClick={onYes}
          className={buttonVariants()}
        >
          {text.nearYes}
        </button>
        <button
          type="button"
          aria-label={text.nearNoLine(line.name)}
          disabled={disabled}
          onClick={onNo}
          className={buttonVariants({ variant: "outline" })}
        >
          {text.nearNo}
        </button>
      </div>
    </div>
  );
}

/** A near match the admin confirmed: linked, with a way back. */
export function NearMatchLinked({
  line,
  onUndo,
  disabled,
}: {
  line: MeetingLine;
  onUndo: () => void;
  disabled?: boolean;
}) {
  const match = nearMatchOf(line);
  if (!match) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-semibold text-success-text">
        {text.linkedTo(match.name)} · {text.nearKept}
      </span>
      <button
        type="button"
        aria-label={text.undoCreateLine(line.name)}
        disabled={disabled}
        onClick={onUndo}
        className={buttonVariants({ variant: "muted" })}
      >
        {text.undoCreate}
      </button>
    </div>
  );
}
