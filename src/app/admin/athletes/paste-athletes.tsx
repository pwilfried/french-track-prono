"use client";

import { useState, useTransition } from "react";

import type { ErrorCode } from "@/application/errors";
import { messages } from "@/app/messages.fr";
import { buttonVariants } from "@/components/ui/button";
import type { AthleteImportLine } from "@/domain/athlete-import";
import { oppositeSex } from "@/domain/same-athlete";

import { importAthletesAction, previewAthletesAction } from "./actions";

const text = messages.adminAthletes.paste;

/** The lines created unless the admin says otherwise: the new ones, never those to confirm. */
const createdByDefault = (lines: AthleteImportLine[]) =>
  new Set(lines.flatMap((line, i) => (line.status === "new" ? [i] : [])));

/**
 * « Coller des athlètes » (#1214): paste, read the report (to create, already known, to confirm,
 * invalid), untick what should not be created, then create them all at once.
 */
export function PasteAthletes() {
  const [paste, setPaste] = useState("");
  const [lines, setLines] = useState<AthleteImportLine[] | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const [error, setError] = useState<ErrorCode | null>(null);
  const [created, setCreated] = useState<number | null>(null);
  const [analysing, startAnalyse] = useTransition();
  const [creating, startCreate] = useTransition();

  const analyse = () =>
    startAnalyse(async () => {
      setCreated(null);
      const outcome = await previewAthletesAction(paste);
      if ("error" in outcome) {
        setError(outcome.error);
        setLines(null);
        return;
      }
      setError(null);
      setLines(outcome.lines);
      setChosen(createdByDefault(outcome.lines));
    });

  const create = () =>
    startCreate(async () => {
      const outcome = await importAthletesAction(paste, [...chosen]);
      if ("error" in outcome) {
        setError(outcome.error);
        return;
      }
      setError(null);
      setCreated(outcome.created);
      setLines(null);
      setPaste("");
    });

  const toggle = (index: number, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(index);
    else next.delete(index);
    setChosen(next);
  };
  const count = (status: AthleteImportLine["status"]) =>
    (lines ?? []).filter((line) => line.status === status).length;

  return (
    <div className="mt-2 flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {text.label}
        <textarea
          value={paste}
          onChange={(e) => {
            setPaste(e.target.value);
            setLines(null);
          }}
          rows={6}
          maxLength={100_000}
          spellCheck={false}
          placeholder={text.placeholder}
          className="rounded-xl border-2 border-border bg-background p-3 font-mono text-sm"
        />
      </label>
      <p className="text-sm text-muted-foreground">{text.hint}</p>
      <button
        type="button"
        onClick={analyse}
        disabled={analysing || paste.trim() === ""}
        className={buttonVariants({ variant: "outline" })}
      >
        {analysing ? text.analysing : text.analyse}
      </button>
      {error && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.errors[error]}
        </p>
      )}
      {created !== null && (
        <p
          role="status"
          className="rounded-2xl bg-success/15 px-3.5 py-3 text-sm font-semibold text-success-text"
        >
          {text.created(created)}
        </p>
      )}

      {lines && (
        <>
          <p role="status" className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold">
            {text.summary(count("new"), count("known"), count("to_confirm"), count("invalid"))}
          </p>
          <ol aria-label={text.report} className="flex flex-col gap-2">
            {lines.map((line, i) => (
              <li key={i} className="flex flex-col gap-1.5 rounded-card border border-border p-3">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 break-words font-semibold">
                    {line.row.name || "?"}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {line.row.countryCode || "?"} · {line.row.mainDiscipline || "?"}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-muted-foreground">
                    {text.status[line.status]}
                  </span>
                </span>
                {line.status === "invalid" && (
                  <span className="text-sm text-accent-text">{text.problems[line.problem]}</span>
                )}
                {line.status === "known" && (
                  <span className="text-sm">
                    {text.knownAs(line.athlete.name, line.athlete.countryCode)}
                  </span>
                )}
                {line.status === "to_confirm" && (
                  <span className="text-sm">
                    {line.athlete
                      ? text.closeTo(
                          line.athlete.name,
                          line.athlete.countryCode,
                          line.athlete.team
                            ? null
                            : oppositeSex(line.athlete.gender, line.draft.gender),
                        )
                      : text.repeated}
                  </span>
                )}
                {(line.status === "new" || line.status === "to_confirm") && (
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={chosen.has(i)}
                      onChange={(e) => toggle(i, e.target.checked)}
                      className="size-5"
                    />
                    {text.create}
                  </label>
                )}
              </li>
            ))}
          </ol>
          <button
            type="button"
            onClick={create}
            disabled={creating || chosen.size === 0}
            className={buttonVariants()}
          >
            {creating ? text.applying : text.apply(chosen.size)}
          </button>
        </>
      )}
    </div>
  );
}
