"use client";

import { useState } from "react";

import { messages } from "@/app/messages.fr";
import { SubmitButton } from "@/components/account/submit-button";
import { parseTimetable, timetableReport, type TimetableLine } from "@/domain/timetable-import";

import { addTimetableAction } from "../actions";

const field = "min-h-11 w-full rounded-xl border-2 border-border bg-background px-2.5 text-base";

/** Paste a timetable, check the report (fix unknown disciplines), then create every event. */
export function TimetableForm({
  competition,
  year,
  disciplines,
  existingSlugs,
}: {
  competition: string;
  year: string;
  disciplines: string[];
  existingSlugs: string[];
}) {
  const [text, setText] = useState("");
  const [empty, setEmpty] = useState(false);
  const [lines, setLines] = useState<TimetableLine[] | null>(null);
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [lockMinutes, setLockMinutes] = useState("5");

  const analyse = () => {
    const parsed = parseTimetable(text, year);
    if ("error" in parsed) {
      setEmpty(true);
      setLines(null);
      return;
    }
    setEmpty(false);
    setChosen({});
    setLines(timetableReport(parsed.rows, disciplines, competition, existingSlugs));
  };

  // A line with a chosen discipline is checked again against the others.
  const checked = lines
    ? timetableReport(
        lines.map((l, i) => ({
          ...l.row,
          discipline: chosen[i] ?? l.row.discipline,
        })),
        disciplines,
        competition,
        existingSlugs,
      )
    : [];
  const kept = checked.flatMap((l) =>
    l.problems.length === 0
      ? [
          {
            discipline: l.discipline!,
            gender: l.row.gender!,
            round: l.row.round!,
            localStart: l.row.localStart!,
          },
        ]
      : [],
  );

  return (
    <div className="mt-2 flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-sm font-semibold">
        {messages.adminCompetitions.timetable.paste}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          maxLength={20000}
          spellCheck={false}
          placeholder={messages.adminCompetitions.timetable.placeholder}
          className="rounded-xl border-2 border-border bg-card p-3 font-mono text-sm"
        />
      </label>
      <p className="text-sm text-muted-foreground">{messages.adminCompetitions.timetable.hint}</p>
      <button
        type="button"
        onClick={analyse}
        className="min-h-12 rounded-full border-2 border-border bg-background px-6 font-bold"
      >
        {messages.adminCompetitions.timetable.analyse}
      </button>
      {empty && (
        <p role="alert" className="text-sm font-semibold text-accent-text">
          {messages.adminCompetitions.timetable.empty}
        </p>
      )}
      {lines && (
        <form action={addTimetableAction} className="flex flex-col gap-3">
          <input type="hidden" name="competition" value={competition} />
          <input type="hidden" name="events" value={JSON.stringify(kept)} />
          <p role="status" className="rounded-2xl bg-muted px-3.5 py-3 text-sm font-semibold">
            {messages.adminCompetitions.timetable.summary(
              kept.length,
              checked.length - kept.length,
            )}
          </p>
          <ol
            aria-label={messages.adminCompetitions.timetable.report}
            className="flex flex-col gap-2"
          >
            {checked.map((line, i) => (
              <li
                key={i}
                className="flex flex-col gap-1.5 rounded-card border border-border bg-card p-3 text-sm"
              >
                <span className="font-bold">
                  {line.problems.length === 0
                    ? `${messages.events.name(line.discipline!, line.row.gender!)} · ${messages.rounds.name[line.row.round!]}`
                    : line.row.discipline || "—"}
                </span>
                <span className="text-muted-foreground">
                  {line.row.localStart?.replace("T", " ") ?? "—"}
                </span>
                {line.problems.map((p) => (
                  <span key={p} role="alert" className="font-semibold text-accent-text">
                    {messages.adminCompetitions.timetable.problems[p]}
                  </span>
                ))}
                {line.problems.includes("UNKNOWN_DISCIPLINE") && (
                  <select
                    aria-label={messages.adminCompetitions.timetable.chooseDiscipline}
                    value={chosen[i] ?? ""}
                    onChange={(e) => setChosen({ ...chosen, [i]: e.target.value })}
                    className={field}
                  >
                    <option value="">
                      {messages.adminCompetitions.timetable.chooseDiscipline}
                    </option>
                    {disciplines.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ol>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {messages.adminCompetitions.lock}
            <select
              name="lockMinutes"
              value={lockMinutes}
              onChange={(e) => setLockMinutes(e.target.value)}
              className={field}
            >
              {[0, 5, 15, 30, 60].map((m) => (
                <option key={m} value={m}>
                  {messages.adminCompetitions.lockBefore(m)}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton
            pendingLabel={messages.adminCompetitions.timetable.submitting}
            disabled={kept.length === 0}
          >
            {kept.length === 0
              ? messages.adminCompetitions.timetable.none
              : messages.adminCompetitions.timetable.submit(kept.length)}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}
