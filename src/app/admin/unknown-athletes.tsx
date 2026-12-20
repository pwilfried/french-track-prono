"use client";

import { useRef } from "react";

import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import { MAX_CREATED_ATHLETES, newAthleteOf, type MeetingLine } from "@/domain/race-history";

const text = messages.adminRaces;

/** The lines of a report the admin may create as athletes: unknown and complete (#1914). */
export function creatableIndexes(lines: MeetingLine[]): number[] {
  return lines.flatMap((line, i) =>
    line.status === "unknown" && typeof newAthleteOf(line) !== "string" ? [i] : [],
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
}: {
  lines: MeetingLine[];
  selected: number[];
  onChange: (selected: number[]) => void;
  disabled?: boolean;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const open = creatableIndexes(lines)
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
