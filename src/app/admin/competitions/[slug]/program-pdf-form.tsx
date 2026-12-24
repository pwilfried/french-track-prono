"use client";

import { useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import type { ProgramPreview } from "@/application/preview-program-pdf";
import { buttonVariants } from "@/components/ui/button";
import { TIME_ZONE } from "@/domain/competition";
import { isNearName, type MatchedFinal } from "@/domain/program-match";
import {
  STADIUM_ZONES,
  competitionDays,
  scheduleProgram,
  stadiumInstant,
} from "@/domain/program-time";
import { MAX_PASTE_CHARS } from "@/domain/race-history";
import type { ImportLine } from "@/domain/start-list-import";

import { previewProgramPdfAction } from "./program-pdf-actions";

const text = messages.adminCompetitions.programPdf;
const field = "min-h-12 w-full rounded-xl border-2 border-border bg-card px-3 text-base";
const card = "flex flex-col gap-3 rounded-card border-2 border-secondary bg-card p-3.5 text-sm";
const outline = buttonVariants({ variant: "outline", className: "flex-1 border-2 font-bold" });
const primary = buttonVariants({ className: "flex-1 font-bold" });

const parisTime = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" })
    .format(new Date(iso))
    .replace(" ", "");
const dayName = (day: string) => {
  const label = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${day}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** The name of an event: its known discipline, else as written in the PDF. */
const eventName = (e: MatchedFinal) =>
  messages.events.name(e.discipline?.name ?? e.final.discipline, e.final.gender);

/** The stadium zone guessed from the competition's city; the admin still confirms it. */
function guessZone(city: string | null): string {
  const wanted = (city ?? "").trim().toLowerCase();
  return (
    STADIUM_ZONES.find((zone) => text.cities[zone]?.toLowerCase() === wanted) ?? STADIUM_ZONES[0]
  );
}

/** Cuts for `days` days: the suggested ones first, the missing ones at the end. */
function initialCuts(suggested: number[], days: number, count: number): number[] {
  const cuts = suggested.slice(0, Math.max(0, days - 1));
  while (cuts.length < days - 1) cuts.push(count);
  return cuts;
}

/**
 * Gives the start list PDF (or its text) of a competition, then shows the program it holds
 * (#2057, boards/2057): the points to settle (stadium city, days, unknown disciplines, near
 * names), the finals by day in Paris time, the athletes to create, pace makers and races left
 * out. Nothing is created: the server reads the file, never keeps it.
 */
export function ProgramPdfForm({
  city,
  startsOn,
  endsOn,
}: {
  city: string | null;
  startsOn: string;
  endsOn: string;
}) {
  const [source, setSource] = useState<"pdf" | "text">("pdf");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [preview, setPreview] = useState<ProgramPreview | null>(null);
  const [zone, setZone] = useState(() => guessZone(city));
  const [zoneDone, setZoneDone] = useState(false);
  const [cuts, setCuts] = useState<number[]>([]);
  const [daysDone, setDaysDone] = useState(false);
  const [editCuts, setEditCuts] = useState(false);
  const [ignored, setIgnored] = useState<number[]>([]);
  // Near names: "eventIndex:lineIndex" to the athlete linked, or "new" to create one.
  const [names, setNames] = useState<Record<string, string>>({});
  const days = competitionDays(startsOn, endsOn);

  const read = (data: FormData) => {
    startTransition(async () => {
      const outcome = await previewProgramPdfAction(data);
      if ("error" in outcome) {
        setError(outcome.error);
        setPreview(null);
        return;
      }
      setError(null);
      setPreview(outcome.preview);
      setZoneDone(false);
      setDaysDone(days.length === 1);
      setEditCuts(false);
      setIgnored([]);
      setNames({});
      setCuts(initialCuts(outcome.preview.dayCuts, days.length, outcome.preview.events.length));
    });
  };

  if (!preview) {
    return (
      <form action={read} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="source" value={source} />
        <div className="flex flex-col items-center gap-2 rounded-card border-2 border-dashed border-border p-4 text-center">
          <p className="text-sm text-muted-foreground">{text.intro}</p>
          {source === "pdf" ? (
            <label className="flex w-full flex-col gap-1.5 text-left text-sm font-semibold">
              {text.file}
              <input
                type="file"
                name="file"
                accept="application/pdf,.pdf"
                required
                className={`${field} py-2`}
              />
            </label>
          ) : (
            <label className="flex w-full flex-col gap-1.5 text-left text-sm font-semibold">
              {text.paste}
              <textarea
                name="text"
                rows={8}
                required
                maxLength={MAX_PASTE_CHARS}
                spellCheck={false}
                className="rounded-xl border-2 border-border bg-card p-3 font-mono text-sm"
              />
            </label>
          )}
          <p className="text-sm text-muted-foreground">{text.limits}</p>
          <button type="submit" disabled={pending} className={buttonVariants()}>
            {pending ? text.reading : source === "pdf" ? text.read : text.readText}
          </button>
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-accent-text">
            {messages.errors[error]}
          </p>
        )}
        <button
          type="button"
          onClick={() => setSource(source === "pdf" ? "text" : "pdf")}
          className={buttonVariants({ variant: "outline", className: "border-2" })}
        >
          {source === "pdf" ? text.pasteInstead : text.pdfInstead}
        </button>
      </form>
    );
  }

  const events = preview.events;
  const kept = events.flatMap((e, i) => (ignored.includes(i) ? [] : [{ e, i }]));
  const schedule = scheduleProgram(
    events.map((e) => e.final.time),
    days,
    cuts,
    zone,
  );
  const key = (i: number, j: number) => `${i}:${j}`;
  const willCreate = (i: number, j: number, line: ImportLine) =>
    line.status === "new" || names[key(i, j)] === "new";
  const toCreate = kept.flatMap(({ e, i }) =>
    e.athletes.flatMap((line, j) => (willCreate(i, j, line) ? [{ line, e }] : [])),
  );
  const nearOpen = kept.flatMap(({ e, i }) =>
    e.athletes.flatMap((line, j) => (isNearName(line) ? [{ e, i, j, line }] : [])),
  );
  const unknown = events.flatMap((e, i) => (e.discipline ? [] : [{ e, i }]));
  const noTime = kept.filter(({ e }) => e.discipline && !e.final.time);
  const points =
    (zoneDone ? 0 : 1) +
    (daysDone ? 0 : 1) +
    unknown.filter(({ i }) => !ignored.includes(i)).length +
    noTime.length +
    nearOpen.filter(({ i, j }) => !names[key(i, j)]).length;
  const entries = kept.reduce((n, { e }) => n + e.athletes.length, 0);
  const pacers = kept.flatMap(({ e }) => e.final.pacers.map((p) => ({ p, e })));
  const firstTimed = kept.find(({ e }) => e.final.time);
  const cityName = text.cities[zone] ?? zone;
  const sample = firstTimed && stadiumInstant(days[0]!, firstTimed.e.final.time!, zone);
  const byDay = days.map((day) => ({
    day,
    list: kept.filter(({ i }) => schedule[i]!.day === day),
  }));
  const warnings = [
    ...kept
      .filter(({ e }) => e.athletes.length === 0)
      .map(({ e }) => text.warnings.noEntry(eventName(e))),
    ...kept
      .filter(({ e }) => e.final.sameCountryTeams.length > 0)
      .map(({ e }) => text.warnings.sameCountry(eventName(e), e.final.sameCountryTeams.join(", "))),
    ...preview.skipped
      .filter((s) => s.reason === "UNREADABLE_ROUND")
      .map((s) => text.warnings.unreadable(messages.events.name(s.discipline, s.gender), s.round)),
  ];

  return (
    <div className="mt-2 flex flex-col gap-4">
      <div>
        <h3 className="font-display text-3xl uppercase">{text.heading}</h3>
        <p className="text-sm text-muted-foreground">{text.nothingCreated}</p>
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            [kept.length, text.stats.events(kept.length)],
            [entries, text.stats.entries(entries)],
            [toCreate.length, text.stats.toCreate(toCreate.length)],
          ] as const
        ).map(([n, label], k) => (
          <div key={k} className="flex flex-col rounded-card bg-muted p-3">
            <dt className="order-2 text-sm text-muted-foreground">{label}</dt>
            <dd className="font-mono text-2xl font-bold">{n}</dd>
          </div>
        ))}
      </dl>

      <section aria-labelledby="program-settle" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h4 id="program-settle" className="font-display text-xl uppercase">
            {text.toSettle}
          </h4>
          <span className="text-sm text-muted-foreground">{text.left(points)}</span>
        </div>

        {zoneDone ? (
          <p className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm font-semibold">
            {text.zone.done(cityName)}
            <button type="button" onClick={() => setZoneDone(false)} className="min-h-11 underline">
              {text.zone.change}
            </button>
          </p>
        ) : (
          <div className={card}>
            <h5 className="text-base font-bold">{text.zone.title}</h5>
            <p>
              {firstTimed && sample
                ? text.zone.text(
                    eventName(firstTimed.e),
                    firstTimed.e.final.time!,
                    cityName,
                    parisTime(sample),
                  )
                : text.zone.textNoTime}
            </p>
            <label className="flex flex-col gap-1.5 font-semibold">
              {text.zone.label}
              <select value={zone} onChange={(e) => setZone(e.target.value)} className={field}>
                {STADIUM_ZONES.map((z) => (
                  <option key={z} value={z}>
                    {text.cities[z]}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-muted-foreground">{text.zone.hint}</p>
            <button type="button" onClick={() => setZoneDone(true)} className={primary}>
              {text.zone.confirm(cityName)}
            </button>
          </div>
        )}

        {days.length > 1 &&
          (daysDone ? (
            <p className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm font-semibold">
              {text.day.done}
              <button
                type="button"
                onClick={() => setDaysDone(false)}
                className="min-h-11 underline"
              >
                {text.day.change}
              </button>
            </p>
          ) : (
            <div className={card}>
              <h5 className="text-base font-bold">{text.day.title}</h5>
              <p>{preview.dayCuts.length > 0 ? text.day.text : text.day.noCut}</p>
              <ul className="flex flex-col gap-1">
                {byDay.map(({ day, list }) => (
                  <li key={day}>
                    {text.day.summary(
                      dayName(day),
                      list.length,
                      list[0] ? eventName(list[0].e) : "",
                      list.at(-1) ? eventName(list.at(-1)!.e) : "",
                    )}
                  </li>
                ))}
              </ul>
              {editCuts &&
                cuts.map((cut, c) => (
                  <label key={c} className="flex flex-col gap-1.5 font-semibold">
                    {text.day.startsWith(dayName(days[c + 1]!))}
                    <select
                      value={cut}
                      onChange={(e) =>
                        setCuts(cuts.map((v, k) => (k === c ? Number(e.target.value) : v)))
                      }
                      className={field}
                    >
                      {events.map((e, i) => (
                        <option key={i} value={i}>
                          {`${e.final.time ?? text.noTimeShort} · ${eventName(e)}`}
                        </option>
                      ))}
                      <option value={events.length}>—</option>
                    </select>
                  </label>
                ))}
              <div className="flex gap-2">
                {!editCuts && (
                  <button type="button" onClick={() => setEditCuts(true)} className={outline}>
                    {text.day.elsewhere}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDaysDone(true);
                    setEditCuts(false);
                  }}
                  className={primary}
                >
                  {text.day.confirm}
                </button>
              </div>
            </div>
          ))}

        {unknown.map(({ e, i }) =>
          ignored.includes(i) ? (
            <p
              key={i}
              className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm"
            >
              {text.unknown.ignored(eventName(e))}
              <button
                type="button"
                onClick={() => setIgnored(ignored.filter((k) => k !== i))}
                className="min-h-11 font-semibold underline"
              >
                {text.unknown.undo}
              </button>
            </p>
          ) : (
            <div key={i} className={card}>
              <h5 className="text-base font-bold">{text.unknown.title}</h5>
              <p>{text.unknown.text(eventName(e), e.athletes.length)}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIgnored([...ignored, i])}
                  className={outline}
                >
                  {text.unknown.ignore}
                </button>
                <a
                  href={`/admin/disciplines?nom=${encodeURIComponent(e.final.discipline)}`}
                  target="_blank"
                  rel="noopener"
                  className={primary}
                >
                  {text.unknown.add}
                </a>
              </div>
            </div>
          ),
        )}

        {noTime.map(({ e, i }) => (
          <div key={i} className={card}>
            <h5 className="text-base font-bold">{text.noTime.title}</h5>
            <p>{text.noTime.text(eventName(e))}</p>
            <button type="button" onClick={() => setIgnored([...ignored, i])} className={outline}>
              {text.unknown.ignore}
            </button>
          </div>
        ))}

        {nearOpen.map(({ e, i, j, line }) => {
          const chosen = names[key(i, j)];
          const choices =
            line.status === "ambiguous"
              ? line.choices
              : line.status === "matched"
                ? [line.athlete]
                : [];
          if (chosen) {
            const to = choices.find((c) => c.athleteId === chosen);
            return (
              <p
                key={key(i, j)}
                className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm"
              >
                {to ? text.near.linked(line.row.name, to.name) : text.near.created(line.row.name)}
                <button
                  type="button"
                  onClick={() => {
                    setNames(
                      Object.fromEntries(Object.entries(names).filter(([k]) => k !== key(i, j))),
                    );
                  }}
                  className="min-h-11 font-semibold underline"
                >
                  {text.near.change}
                </button>
              </p>
            );
          }
          return (
            <div key={key(i, j)} className={card}>
              <h5 className="text-base font-bold">{text.near.title}</h5>
              <p>{text.near.text(line.row.name, line.row.countryCode ?? "", eventName(e))}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setNames({ ...names, [key(i, j)]: "new" })}
                  className={outline}
                >
                  {text.near.other}
                </button>
                {choices.map((c) => (
                  <button
                    key={c.athleteId}
                    type="button"
                    onClick={() => setNames({ ...names, [key(i, j)]: c.athleteId })}
                    className={primary}
                  >
                    {text.near.link(`${c.name} (${c.countryCode})`)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        {warnings.length > 0 && (
          <ul className="flex flex-col gap-1.5" aria-label={text.toSettle}>
            {warnings.map((w) => (
              <li key={w} role="alert" className="rounded-card bg-muted p-3 text-sm font-semibold">
                {w}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="program-list" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between">
          <h4 id="program-list" className="font-display text-xl uppercase">
            {text.program}
          </h4>
          <span className="text-sm text-muted-foreground">{text.parisTime}</span>
        </div>
        {byDay
          .filter(({ list }) => list.length > 0)
          .map(({ day, list }) => (
            <details key={day} open className="flex flex-col gap-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-bold">
                {text.dayTitle(
                  dayName(day),
                  list.length,
                  list.reduce((n, { e }) => n + e.athletes.length, 0),
                )}
              </summary>
              <ol className="mt-2 flex flex-col divide-y divide-border rounded-card bg-card">
                {list.map(({ e, i }) => {
                  const startsAt = schedule[i]!.startsAt;
                  const create = e.athletes.filter((l, j) => willCreate(i, j, l)).length;
                  return (
                    <li key={i}>
                      <details className="p-3">
                        <summary className="flex min-h-11 cursor-pointer items-center gap-3">
                          <span className="w-14 font-mono text-lg font-bold">
                            {startsAt ? parisTime(startsAt) : text.noTimeShort}
                          </span>
                          <span className="flex flex-col">
                            <span className="font-bold">{eventName(e)}</span>
                            <span className="text-sm text-muted-foreground">
                              {text.eventLine(e.athletes.length, create)}
                            </span>
                          </span>
                        </summary>
                        <ul className="mt-2 flex flex-col gap-1 text-sm">
                          {e.athletes.map((line, j) => (
                            <li key={j} className="flex justify-between gap-2">
                              <span>
                                {line.row.name} ({line.row.countryCode})
                              </span>
                              <span className="text-muted-foreground">
                                {willCreate(i, j, line)
                                  ? text.status.new
                                  : isNearName(line) && !names[key(i, j)]
                                    ? text.status.near
                                    : text.status.matched}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    </li>
                  );
                })}
              </ol>
            </details>
          ))}

        <div className="flex flex-col divide-y divide-border rounded-card bg-card">
          {toCreate.length > 0 && (
            <details className="p-3">
              <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
                <span className="font-bold">{text.toCreateList(toCreate.length)}</span>
                <span className="text-sm text-muted-foreground">{text.toCreateHint}</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {toCreate.map(({ line, e }, k) => (
                  <li key={k}>
                    {line.row.name} ({line.row.countryCode}), {eventName(e)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {pacers.length > 0 && (
            <details className="p-3">
              <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
                <span className="font-bold">{text.pacers(pacers.length)}</span>
                <span className="text-sm text-muted-foreground">{text.pacersHint}</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {pacers.map(({ p, e }, k) => (
                  <li key={k}>
                    {p.name} ({p.countryCode}), {eventName(e)}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {preview.skipped.length > 0 && (
            <details className="p-3">
              <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
                <span className="font-bold">{text.skipped(preview.skipped.length)}</span>
                <span className="text-sm text-muted-foreground">{text.skippedHint}</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {preview.skipped.map((s, k) => (
                  <li key={k}>
                    {messages.events.name(s.discipline, s.gender)}, {text.round(s.round)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </section>

      <div className="flex flex-col gap-2">
        <button type="button" disabled className={buttonVariants({ size: "lg" })}>
          {text.create}
        </button>
        <p role="status" className="text-center text-sm text-muted-foreground">
          {points > 0 ? text.remaining(points) : text.notYet}
        </p>
        <button
          type="button"
          onClick={() => setPreview(null)}
          className={buttonVariants({ variant: "outline", className: "border-2" })}
        >
          {text.another}
        </button>
      </div>
    </div>
  );
}
