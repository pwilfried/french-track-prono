"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type {
  NewSelectedAthlete,
  PublishedSelection,
  SelectionDates,
} from "@/application/national-selection";
import { buttonVariants } from "@/components/ui/button";
import {
  namesakeSex,
  readAnnouncedNames,
  SELECTION_TEXT_MAX,
  selectionChanges,
  sexToSay,
  type FrenchAthlete,
  type NameAnswer,
} from "@/domain/national-selection";
import { reportError } from "@/lib/report-error";
import { cn } from "@/lib/utils";

const text = messages.adminNationalSelection;
const FIELD = "w-full min-w-0 rounded-xl border-2 border-border bg-card px-3 text-base font-normal";
const CARD = "flex flex-col gap-3 rounded-card border border-border bg-card p-3.5";

export type SelectionInput = SelectionDates & { text: string; answers: NameAnswer[] };
type Outcome = { error?: string };

/** One number of the report: « 58 reconnus ». */
function Tile({ n, label, warn = false }: { n: number; label: string; warn?: boolean }) {
  return (
    <li className="rounded-card border border-border bg-card px-3 py-2.5">
      <span
        className={cn(
          "block font-display text-[28px] leading-none font-extrabold tabular-nums",
          warn && n > 0 && "text-accent-text",
        )}
      >
        {n}
      </span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </li>
  );
}

/**
 * « La vraie sélection » (#2343, boards/2098 overview 8): the names pasted are read as they are
 * typed; the admin confirms the ones almost recognised, creates the missing athletes, then
 * publishes. The list published is there on the next visit, to add a wave or correct a name.
 */
export function RealSelectionForm({
  french,
  published,
  dates,
  publish,
  create,
}: {
  french: FrenchAthlete[];
  published: Pick<PublishedSelection, "athletes"> | null;
  dates: SelectionDates;
  publish: (input: SelectionInput) => Promise<Outcome>;
  create: (athletes: NewSelectedAthlete[]) => Promise<Outcome>;
}) {
  const byId = useMemo(() => new Map(french.map((a) => [a.athleteId, a])), [french]);
  const [names, setNames] = useState(
    () =>
      published?.athletes
        .map((a) => {
          const athlete = byId.get(a.athleteId);
          return text.named(a.name, athlete ? namesakeSex(athlete, french) : null);
        })
        .join("\n") ?? "",
  );
  const [announcedOn, setAnnouncedOn] = useState(dates.announcedOn);
  const [nextOn, setNextOn] = useState(dates.nextOn ?? "");
  const [answers, setAnswers] = useState<NameAnswer[]>([]);
  const [genders, setGenders] = useState<Record<string, "F" | "M">>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [creating, startCreate] = useTransition();
  const [publishing, startPublish] = useTransition();
  const busy = creating || publishing;

  // Reading a long list takes a moment: typing never waits for it.
  const readNames = useDeferredValue(names);
  const { lines, unreadable } = useMemo(
    () =>
      readAnnouncedNames(
        readNames,
        french,
        answers,
        published?.athletes.map((a) => a.athleteId),
      ),
    [readNames, french, answers, published],
  );
  const recognised = lines.flatMap((l) => (l.status === "recognised" ? [l.athlete] : []));
  const toCheck = lines.flatMap((l) => (l.status === "toCheck" ? [l] : []));
  const missing = lines.flatMap((l) => (l.status === "missing" ? [l.name] : []));
  /** The name of an athlete offered for a name read, with their sex when the name does not tell. */
  const said = (read: string, athlete: FrenchAthlete) =>
    messages.withSex(athlete.name, sexToSay(read, athlete, french));
  const given = answers.filter((a) => lines.some((l) => l.name === a.name));
  const removed = selectionChanges(
    published?.athletes.map((a) => a.athleteId) ?? [],
    recognised.map((a) => a.athleteId),
  ).removed.map((id) => published!.athletes.find((a) => a.athleteId === id)!.name);
  const left = toCheck.length + unreadable.length;

  const send = (start: typeof startCreate, run: () => Promise<Outcome>, after: () => void) =>
    start(async () => {
      setDone(false);
      setError(null);
      const outcome = await run().catch((cause: unknown) => {
        reportError(cause, "national-selection");
        return { error: messages.errors.NATIONAL_SELECTION_UNAVAILABLE };
      });
      if (outcome.error) setError(outcome.error);
      else after();
    });
  /** Any change makes the last message old. */
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      setDone(false);
      setError(null);
      set(value);
    };
  const answer = (name: string, athleteId: string, same: boolean) =>
    edit(setAnswers)([...answers, { name, athleteId, same }]);

  const day = (label: string, value: string, set: (value: string) => void) => (
    <label className="flex min-w-0 flex-col justify-end gap-1 text-sm font-semibold">
      {label}
      <input
        type="date"
        value={value}
        onChange={(event) => edit(set)(event.target.value)}
        className={`${FIELD} min-h-12`}
      />
    </label>
  );

  return (
    <div className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {text.names}
        <textarea
          rows={6}
          value={names}
          maxLength={SELECTION_TEXT_MAX}
          onChange={(event) => edit(setNames)(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={`${FIELD} py-3`}
        />
      </label>
      <ul aria-label={text.counts} className="grid grid-cols-3 gap-2">
        <Tile n={recognised.length} label={text.recognised(recognised.length)} />
        <Tile n={left} label={text.toCheck} warn />
        <Tile n={missing.length} label={text.missing(missing.length)} />
      </ul>
      {unreadable.length > 0 && (
        <p className="text-sm font-semibold break-words text-accent-text">
          {text.unreadable(unreadable)}
        </p>
      )}
      {toCheck.map(({ name, athlete }, i) => (
        <section
          key={`${name} ${athlete.athleteId} ${i}`}
          aria-label={name}
          className={cn(CARD, "border-2 border-accent-text")}
        >
          <div className="break-words">
            <b>{name}</b>
            <p className="mt-1 text-sm">
              {text.isIt(said(name, athlete), athlete.disciplines[0]?.name ?? null)}
            </p>
            {namesakeSex(athlete, french) && (
              <p className="mt-1 text-sm text-muted-foreground">{text.both(athlete.name)}</p>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy}
              aria-label={text.yesLabel(name, said(name, athlete))}
              onClick={() => answer(name, athlete.athleteId, true)}
              className={buttonVariants({ variant: "outline" })}
            >
              {text.yes}
            </button>
            <button
              type="button"
              disabled={busy}
              aria-label={text.noLabel(name, said(name, athlete))}
              onClick={() => answer(name, athlete.athleteId, false)}
              className={buttonVariants({ variant: "outline" })}
            >
              {text.no}
            </button>
          </div>
        </section>
      ))}
      {given.length > 0 && (
        <ul aria-label={text.answers} className="flex flex-col gap-1">
          {given.map((a) => {
            const known = byId.get(a.athleteId);
            const athlete = known ? said(a.name, known) : "";
            return (
              <li
                key={`${a.name} ${a.athleteId}`}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 break-words">{text.answer(a.name, athlete, a.same)}</span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={text.undoLabel(a.name, athlete)}
                  onClick={() => edit(setAnswers)(answers.filter((other) => other !== a))}
                  className="min-h-11 shrink-0 px-2 font-bold underline underline-offset-4"
                >
                  {text.undo}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {missing.length > 0 && (
        <section aria-labelledby="missing-athletes" className={CARD}>
          <div className="break-words">
            <h2 id="missing-athletes" className="font-bold">
              {text.absent(missing)}
            </h2>
            <p className="mt-1 text-sm">{text.absentHelp(missing.length)}</p>
          </div>
          {missing.map((name) => (
            <fieldset key={name} className="flex flex-wrap items-center gap-x-4">
              {/* Alone, its name is already the title of the card. */}
              <legend
                className={
                  missing.length === 1 ? "sr-only" : "min-w-0 text-sm font-semibold break-words"
                }
              >
                {name}
              </legend>
              {(["F", "M"] as const).map((gender) => (
                <label key={gender} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name={`gender ${name}`}
                    checked={genders[name] === gender}
                    onChange={() => setGenders({ ...genders, [name]: gender })}
                    className="size-5 accent-primary"
                  />
                  {text.genders[gender]}
                </label>
              ))}
            </fieldset>
          ))}
          <button
            type="button"
            disabled={busy || missing.some((name) => !genders[name])}
            onClick={() =>
              send(
                startCreate,
                () => create(missing.map((name) => ({ name, gender: genders[name]! }))),
                () => {},
              )
            }
            className={buttonVariants({ variant: "outline" })}
          >
            {creating ? text.creating : text.create(missing.length)}
          </button>
        </section>
      )}
      {removed.length > 0 && (
        <p className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold break-words">
          {text.removed(removed)}
        </p>
      )}
      {/* One column on a phone: two dates do not fit side by side at 320 px. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {day(text.announcedOn, announcedOn, setAnnouncedOn)}
        {day(text.nextOn, nextOn, setNextOn)}
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold text-accent-text"
        >
          {error}
        </p>
      )}
      {done && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.done}
        </p>
      )}
      <button
        type="button"
        disabled={busy || left > 0 || recognised.length === 0 || readNames !== names}
        onClick={() =>
          send(
            startPublish,
            () => publish({ text: names, answers: given, announcedOn, nextOn: nextOn || null }),
            () => setDone(true),
          )
        }
        className={buttonVariants()}
      >
        {publishing
          ? text.publishing
          : left > 0
            ? text.toCheckFirst(left)
            : published
              ? text.publishAgain
              : text.publish}
      </button>
      <p className="text-center text-sm text-muted-foreground">{text.help}</p>
    </div>
  );
}
