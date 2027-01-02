"use client";

import { useMemo, useState, useTransition } from "react";

import { messages } from "@/app/messages.fr";
import type { ErrorCode } from "@/application/errors";
import type { ProgramPreview } from "@/application/preview-program-pdf";
import { buttonVariants } from "@/components/ui/button";
import { isOrderUnknown } from "@/domain/athlete-name";
import { parisDay, TIME_ZONE } from "@/domain/competition";
import { ALL_NATIONS, nationName, NATIONS } from "@/domain/nation";
import { isNearName, withCountries, type MatchedFinal } from "@/domain/program-match";
import {
  absentKey,
  athletesToCreate,
  enteredCount,
  markUpdates,
  MAX_PROGRAM_ATHLETES,
  MAX_PROGRAM_FINALS,
  nameChoiceKey,
  needsCountry,
  newFinals,
  openPoints,
  programLimits,
  programUpdates,
  readEntries,
  repeatedFinals,
  type MarkUpdate,
  type ProgramChoices,
  type ProgramDuplicate,
} from "@/domain/program-plan";
import { printedElsewhere, type PrintedDays } from "@/domain/program-heading";
import {
  STADIUM_ZONES,
  competitionDays,
  cutsOfDays,
  dayIndexes,
  dayRuns,
  moveRun,
  scheduleProgram,
  searchZones,
  stadiumInstant,
  startingCuts,
  zoneCity,
  zoneOfCity,
} from "@/domain/program-time";
import { MAX_PASTE_CHARS } from "@/domain/race-history";
import { COUNTRY_SKIP } from "@/domain/relay-country";
import { sexToTell } from "@/domain/same-athlete";
import { MAX_START_LIST } from "@/domain/start-list";
import type { ImportLine } from "@/domain/start-list-import";

import { importProgramPdfAction, previewProgramPdfAction } from "./program-pdf-actions";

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
/** « 30 décembre 2026 », « 7 janvier 2027 au 8 janvier 2027 »: with the year, it may be another one. */
const datesName = ({ from, to }: PrintedDays) => {
  const name = (day: string) =>
    new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", dateStyle: "long" })
      .format(new Date(`${day}T12:00:00Z`))
      .replace(/^1 /, "1er ");
  return from === to ? name(from) : `${name(from)} au ${name(to)}`;
};

/** The name of an event: its known discipline, else as written in the PDF. */
const eventName = (e: MatchedFinal) =>
  messages.events.name(e.discipline?.name ?? e.final.discipline, e.final.gender);

/** « PB 10.47 · SB 10.72 », what the PDF gives of both. */
const marksOf = ({ row }: ImportLine) =>
  [
    row.personalBest && messages.picker.personalBest(row.personalBest),
    row.seasonBest && messages.picker.seasonBest(row.seasonBest),
  ]
    .filter(Boolean)
    .join(" · ");

/** An event the admin left out, which one tap brings back. */
function IgnoredEvent({ event, onUndo }: { event: MatchedFinal; onUndo: () => void }) {
  return (
    <p className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm">
      {text.unknown.ignored(eventName(event))}
      <button type="button" onClick={onUndo} className="min-h-11 font-semibold underline">
        {text.unknown.undo}
      </button>
    </p>
  );
}

/** What the database refused, named when it is known. */
const refusal = (error: ErrorCode, duplicate: ProgramDuplicate | null) => {
  if (!duplicate) return messages.errors[error];
  if (duplicate.kind === "final") {
    return text.duplicate.final(messages.events.name(duplicate.discipline, duplicate.gender));
  }
  if (duplicate.kind === "twice") return text.duplicate.twice(duplicate.name);
  if (duplicate.kind === "mixed") return text.duplicate.mixed(duplicate.name);
  return duplicate.kind === "team"
    ? text.duplicate.team(
        messages.events.name(duplicate.name, duplicate.gender),
        duplicate.countryCode,
      )
    : text.duplicate.athlete(duplicate.name, duplicate.countryCode);
};

/** Every time zone the browser knows, the usual stadiums first. */
function allZones(): string[] {
  const known =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return [...new Set<string>([...STADIUM_ZONES, ...known])];
}

/** The city of a zone, in French when the messages name it. */
const cityOf = (zone: string) => (zone ? (text.cities[zone] ?? zoneCity(zone)) : text.zone.none);

/** Zones shown at once in the list: the search narrows them. */
const ZONES_SHOWN = 50;

/** Dates of the PDF told when they are not the competition's. */
const DATES_SHOWN = 3;

/** New finals shown before « Voir plus ». */
const FINALS_SHOWN = 5;

/** Lines shown at once in the list of marks; the rest opens under it. */
const MARKS_SHOWN = 5;

/** The marks the files would take: the old one, then the new one. */
function MarkList({ updates, events }: { updates: MarkUpdate[]; events: MatchedFinal[] }) {
  const lines = (list: MarkUpdate[]) => (
    <ul className="flex flex-col gap-1">
      {list.map((u) => (
        <li key={`${u.index}:${u.athleteId}:${u.kind}`}>
          <span className="font-bold">{u.name}</span>, {eventName(events[u.index]!)}
          {"\u00a0: "}
          {text.marks.change(
            u.kind === "pr" ? messages.athlete.pr : messages.athlete.sb,
            u.from,
            u.to,
          )}
        </li>
      ))}
    </ul>
  );
  const more = updates.slice(MARKS_SHOWN);
  return (
    <>
      {lines(updates.slice(0, MARKS_SHOWN))}
      {more.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline">
            {text.marks.more(more.length)}
          </summary>
          {lines(more)}
        </details>
      )}
    </>
  );
}

/**
 * Gives the start list PDF (or its text) of a competition, then shows the program it holds
 * (#2057, boards/2057): the points to settle (stadium city, days, unknown disciplines, near
 * names), the finals by day in Paris time, the athletes to create, pace makers and races left
 * out. Nothing is created: the server reads the file, never keeps it.
 */
export function ProgramPdfForm({
  competition,
  city,
  startsOn,
  endsOn,
}: {
  competition: string;
  city: string | null;
  startsOn: string;
  endsOn: string;
}) {
  const [source, setSource] = useState<"pdf" | "text">("pdf");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const [preview, setPreview] = useState<ProgramPreview | null>(null);
  const zones = useMemo(() => allZones(), []);
  // Never Paris in silence (#2057): a city the zones do not name leaves the choice empty.
  const [zone, setZone] = useState(() => zoneOfCity(zones, city, text.cities));
  const [zoneQuery, setZoneQuery] = useState("");
  const [zoneDone, setZoneDone] = useState(false);
  // What the admin gave, sent again on « Créer »: the server reads it again, trusts nothing.
  const [given, setGiven] = useState<FormData | null>(null);
  const [creating, startCreate] = useTransition();
  const [createError, setCreateError] = useState<string | null>(null);
  const [times, setTimes] = useState<ProgramChoices["times"]>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [cuts, setCuts] = useState<number[]>([]);
  const [daysDone, setDaysDone] = useState(false);
  // The PDF prints another day or city: the admin says it is the right one.
  const [pdfConfirmed, setPdfConfirmed] = useState(false);
  const [editCuts, setEditCuts] = useState(false);
  const [ignored, setIgnored] = useState<number[]>([]);
  // New finals of an update the admin does not want (#2983), apart: each has its own way back.
  const [declined, setDeclined] = useState<number[]>([]);
  const [allFinals, setAllFinals] = useState(false);
  // Near names: "eventIndex:lineIndex" to the athlete linked, or "new" to create one.
  const [names, setNames] = useState<Record<string, string>>({});
  // Teams and athletes without a known country: "eventIndex:lineIndex" to a country code, or "skip".
  const [countries, setCountries] = useState<Record<string, string>>({});
  // The marks of the PDF for athletes already known: one answer for all of them.
  const [marks, setMarks] = useState<ProgramChoices["marks"]>();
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
      setCreateError(null);
      setGiven(data);
      setTimes({});
      setRemoved([]);
      setPreview(outcome.preview);
      setZoneDone(false);
      setDaysDone(days.length === 1);
      setPdfConfirmed(false);
      setEditCuts(false);
      setIgnored([]);
      setDeclined([]);
      setAllFinals(false);
      setNames({});
      setCountries({});
      setMarks(undefined);
      setCuts(
        startingCuts(
          outcome.preview.events.map((e) => e.final),
          days,
        ).cuts,
      );
    });
  };

  if (!preview) {
    return (
      <form action={read} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="source" value={source} />
        <input type="hidden" name="competition" value={competition} />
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

  const events = withCountries(preview.events, preview.teams, countries);
  const leftOut = [...ignored, ...declined];
  const kept = events.flatMap((e, i) => (leftOut.includes(i) ? [] : [{ e, i }]));
  const schedule = scheduleProgram(
    events.map((e) => e.final.time),
    days,
    cuts,
    zone,
  );
  const key = nameChoiceKey;
  const nearOpen = kept.flatMap(({ e, i }) =>
    e.athletes.flatMap((line, j) => (isNearName(line) ? [{ e, i, j, line }] : [])),
  );
  const unknown = events.flatMap((e, i) => (e.discipline ? [] : [{ e, i }]));
  const noTime = kept.filter(({ e }) => e.discipline && !e.final.time);
  const choices: ProgramChoices = {
    zone,
    cuts,
    ignored: leftOut,
    names,
    times,
    removed,
    countries,
    marks,
  };
  const existing = preview.existing;
  const reads = events.map((e, i) => readEntries(e, i, choices));
  const repeated = repeatedFinals(events);
  // Known events left out from the program list; the other ones left out are shown in their point.
  const ignoredKnown = ignored.filter(
    (i) =>
      events[i]!.discipline &&
      !repeated.some((group) => group.includes(i) && group.some((k) => !ignored.includes(k))),
  );
  /** The start in Paris time once the city is chosen, else as the PDF writes it. */
  const timeOf = (i: number) => {
    const startsAt = schedule[i]!.startsAt;
    return startsAt ? parisTime(startsAt) : (events[i]!.final.time ?? text.noTimeShort);
  };
  const updates = programUpdates(events, schedule, existing, choices);
  const open = openPoints(events, schedule, existing, choices, preview.catalogue).filter(
    (p) => p.kind !== "zone",
  );
  const newMarks = markUpdates(events, existing, choices, preview.catalogue);
  // Settled or still open; none for a locked final or a near name not answered yet. As first read: a
  // relay line keeps its question, and its answer, once the country is chosen.
  const countryLines = kept.flatMap(({ e, i }) =>
    preview.events[i]!.athletes.flatMap((line, j) =>
      needsCountry(e, line, names[key(i, j)]) &&
      (countries[key(i, j)] ||
        open.some((p) => p.kind === "country" && p.index === i && p.line === j))
        ? [{ e, i, j, line }]
        : [],
    ),
  );
  /** The country of a line: the one the admin chose, else as the PDF writes it. */
  const countryOf = (i: number, j: number, line: ImportLine) => {
    const answer = countries[key(i, j)];
    return answer && answer !== COUNTRY_SKIP && needsCountry(events[i]!, line, names[key(i, j)])
      ? answer
      : line.row.countryCode;
  };
  const elsewhere = printedElsewhere(preview.heading, { startsOn, endsOn, city });
  const locked = updates.filter((u) => u.final.locked).map((u) => u.index);
  const toCreate = athletesToCreate(
    events,
    kept.map(({ i }) => i).filter((i) => !locked.includes(i)),
    choices,
  );
  const limits = programLimits(events, existing, choices);
  const points =
    limits.length +
    (elsewhere && !pdfConfirmed ? 1 : 0) +
    (zoneDone && zone ? 0 : 1) +
    (daysDone ? 0 : 1) +
    open.length;
  const indexes = dayIndexes(events.length, cuts);
  const runs = dayRuns(indexes);
  const daySource = startingCuts(
    events.map((e) => e.final),
    days,
  ).source;
  const live = updates.filter((u) => !u.final.locked);
  const added = newFinals(events, existing, { ignored });
  const addedCount = added.filter((i) => !declined.includes(i)).length;
  const moved = live.filter((u) => u.newStart);
  const absents = live.flatMap((u) => u.absents.map((a) => ({ a, u })));
  const newcomers = live.reduce((n, u) => n + u.newcomers, 0);
  const takeBack = (i: number) => setIgnored(ignored.filter((k) => k !== i));
  const create = () => {
    if (!given) return;
    const data = new FormData();
    for (const name of ["source", "file", "text", "competition"]) {
      const value = given.get(name);
      if (value !== null) data.set(name, value);
    }
    data.set("choices", JSON.stringify(choices));
    startCreate(async () => {
      const outcome = await importProgramPdfAction(data);
      if (outcome && "error" in outcome) {
        setCreateError(refusal(outcome.error, outcome.duplicate ?? null));
      }
    });
  };
  const entries = kept.reduce((n, { i }) => n + enteredCount(reads[i]!), 0);
  const pacers = kept.flatMap(({ e }) => e.final.pacers.map((p) => ({ p, e })));
  const firstTimed = kept.find(({ e }) => e.final.time);
  const cityName = cityOf(zone);
  const sample = firstTimed && zone && stadiumInstant(days[0]!, firstTimed.e.final.time!, zone);
  const shownZones = searchZones(zones, zoneQuery, text.cities);
  const byDay = days.map((day) => ({
    day,
    list: kept.filter(({ i }) => schedule[i]!.day === day),
  }));
  const skipped = preview.skipped.filter((s) => s.reason !== "UNKNOWN_TITLE");
  const unread = preview.skipped.filter((s) => s.reason === "UNKNOWN_TITLE");
  const capitals = toCreate.filter(({ athlete }) => !athlete.team && isOrderUnknown(athlete.name));
  const warnings = [
    ...(unread.length > 0
      ? [
          text.warnings.unread(
            unread.map((s) => `${messages.events.name(s.discipline, s.gender)} « ${s.round} »`),
          ),
        ]
      : []),
    ...(capitals.length > 0
      ? [text.warnings.capitals([...new Set(capitals.map(({ athlete }) => athlete.name))])]
      : []),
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

        {limits.map((limit) =>
          limit.kind === "entrants" ? (
            <div key={limit.index} className={card}>
              <h5 className="text-base font-bold">{text.tooMany.entrants.title}</h5>
              <p>
                {text.tooMany.entrants.text(
                  eventName(events[limit.index]!),
                  limit.count,
                  MAX_START_LIST,
                )}
              </p>
              <button
                type="button"
                onClick={() => setIgnored([...ignored, limit.index])}
                className={outline}
              >
                {text.unknown.ignore}
              </button>
            </div>
          ) : (
            <div key={limit.kind} className={card}>
              <h5 className="text-base font-bold">{text.tooMany[limit.kind].title}</h5>
              <p>
                {text.tooMany[limit.kind].text(
                  limit.count,
                  limit.kind === "finals" ? MAX_PROGRAM_FINALS : MAX_PROGRAM_ATHLETES,
                )}
              </p>
            </div>
          ),
        )}

        {elsewhere &&
          (pdfConfirmed ? (
            <p className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm font-semibold">
              {text.elsewhere.done}
              <button
                type="button"
                onClick={() => setPdfConfirmed(false)}
                className="min-h-11 underline"
              >
                {text.elsewhere.change}
              </button>
            </p>
          ) : (
            <div className={card}>
              <h5 className="text-base font-bold">{text.elsewhere.title}</h5>
              {elsewhere.days.length > 0 && (
                <p>
                  {text.elsewhere.days(
                    elsewhere.days.slice(0, DATES_SHOWN).map(datesName).join(text.elsewhere.and),
                    datesName({ from: startsOn, to: endsOn }),
                  )}
                </p>
              )}
              {elsewhere.city && <p>{text.elsewhere.city(elsewhere.city, city ?? "")}</p>}
              <p className="text-muted-foreground">{text.elsewhere.hint}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPreview(null)} className={outline}>
                  {text.elsewhere.other}
                </button>
                <button type="button" onClick={() => setPdfConfirmed(true)} className={primary}>
                  {text.elsewhere.confirm}
                </button>
              </div>
            </div>
          ))}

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
              {text.zone.search}
              <input
                type="search"
                value={zoneQuery}
                maxLength={40}
                onChange={(e) => setZoneQuery(e.target.value)}
                placeholder={text.zone.searchHint}
                className={field}
              />
            </label>
            <label className="flex flex-col gap-1.5 font-semibold">
              {text.zone.label}
              <select value={zone} onChange={(e) => setZone(e.target.value)} className={field}>
                <option value="" disabled>
                  {text.zone.choose}
                </option>
                {zone && !shownZones.includes(zone) && <option value={zone}>{cityOf(zone)}</option>}
                {shownZones.slice(0, ZONES_SHOWN).map((z) => (
                  <option key={z} value={z}>
                    {text.cities[z] ? text.cities[z] : `${zoneCity(z)} (${z})`}
                  </option>
                ))}
              </select>
            </label>
            {shownZones.length === 0 && <p role="status">{text.zone.noMatch}</p>}
            <p className="text-muted-foreground">{text.zone.hint}</p>
            <button
              type="button"
              disabled={!zone}
              onClick={() => setZoneDone(true)}
              className={primary}
            >
              {zone ? text.zone.confirm(cityName) : text.zone.choose}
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
              <p>{text.day.text[daySource]}</p>
              {runs.map(({ day, first, last }, r) => (
                <label key={r} className="flex flex-col gap-1.5 font-semibold">
                  {text.day.run(
                    last - first + 1,
                    eventName(events[first]!),
                    eventName(events[last]!),
                  )}
                  <select
                    value={day}
                    onChange={(e) =>
                      setCuts(cutsOfDays(moveRun(indexes, r, Number(e.target.value)), days.length))
                    }
                    className={field}
                  >
                    {/* Each evening keeps a day of its own: the others need room around it. */}
                    {days.slice(r, days.length - runs.length + r + 1).map((d, k) => (
                      <option key={d} value={r + k}>
                        {dayName(d)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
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
            <IgnoredEvent key={i} event={e} onUndo={() => takeBack(i)} />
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

        {repeated.map((group) => {
          const left = group.filter((i) => !ignored.includes(i));
          const event = events[group[0]!]!;
          if (left.length === 1) {
            const only = left[0]!;
            return (
              <p
                key={group[0]}
                className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm"
              >
                {text.repeated.kept(eventName(event), events[only]!.final.discipline, timeOf(only))}
                <button
                  type="button"
                  onClick={() => {
                    setIgnored(ignored.filter((i) => !group.includes(i)));
                    setDeclined(declined.filter((i) => !group.includes(i)));
                  }}
                  className="min-h-11 font-semibold underline"
                >
                  {text.repeated.change}
                </button>
              </p>
            );
          }
          // A final already locked changes nothing: nothing to choose.
          if (!open.some((p) => p.kind === "repeated" && p.indexes[0] === left[0])) return null;
          return (
            <div key={group[0]} className={card}>
              <h5 className="text-base font-bold">{text.repeated.title}</h5>
              <p>{text.repeated.text(eventName(event), left.length)}</p>
              <div className="flex flex-col gap-2">
                {left.map((i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setIgnored([...ignored, ...left.filter((k) => k !== i)])}
                    className={buttonVariants({
                      variant: "outline",
                      className: "h-auto min-h-11 w-full border-2 py-2 font-bold whitespace-normal",
                    })}
                  >
                    {text.repeated.keep(
                      events[i]!.final.discipline,
                      timeOf(i),
                      enteredCount(reads[i]!),
                    )}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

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
                {to
                  ? text.near.linked(
                      line.row.name,
                      messages.withSex(to.name, sexToTell(to, e.final.gender, choices)),
                    )
                  : text.near.created(line.row.name)}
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
                    {text.near.link(c.name, c.countryCode, sexToTell(c, e.final.gender, choices))}
                  </button>
                ))}
              </div>
            </div>
          );
        })}

        {countryLines.map(({ e, i, j, line }) => {
          const answer = countries[key(i, j)];
          if (answer) {
            return (
              <p
                key={key(i, j)}
                className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm"
              >
                {answer === COUNTRY_SKIP
                  ? text.country.skipped(line.row.name)
                  : text.country.chosen(line.row.name, nationName(answer))}
                <button
                  type="button"
                  onClick={() =>
                    setCountries(
                      Object.fromEntries(
                        Object.entries(countries).filter(([k]) => k !== key(i, j)),
                      ),
                    )
                  }
                  className="min-h-11 font-semibold underline"
                >
                  {text.country.change}
                </button>
              </p>
            );
          }
          return (
            <div key={key(i, j)} className={card}>
              <h5 className="text-base font-bold">{text.country.title}</h5>
              <p>
                {e.final.relay
                  ? text.country.text(line.row.name, eventName(e))
                  : text.country.athleteText(
                      line.row.name,
                      line.row.countryCode ?? "",
                      eventName(e),
                    )}
              </p>
              <label className="flex flex-col gap-1.5 font-semibold">
                {e.final.relay ? text.country.label : text.country.athleteLabel}
                <select
                  value=""
                  onChange={(ev) => {
                    if (ev.target.value)
                      setCountries({ ...countries, [key(i, j)]: ev.target.value });
                  }}
                  className={field}
                >
                  <option value="">{text.country.choose}</option>
                  {(e.final.relay ? NATIONS : ALL_NATIONS).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={() => setCountries({ ...countries, [key(i, j)]: COUNTRY_SKIP })}
                className={outline}
              >
                {e.final.relay ? text.country.skip : text.country.athleteSkip}
              </button>
            </div>
          );
        })}

        {moved.map((u) => {
          const choice = times[u.final.slug];
          // Another day in Paris: the time alone would read « 04:20 devient 04:20 » (#3056).
          const newDay = parisDay(u.final.startsAt) !== parisDay(u.newStart!);
          const when = newDay ? messages.leagues.shortWhen : parisTime;
          const from = when(u.final.startsAt);
          const to = when(u.newStart!);
          const name = eventName(events[u.index]!);
          if (choice) {
            return (
              <p
                key={u.index}
                className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm"
              >
                {choice === "take" ? text.update.taken(name, to) : text.update.kept(name, from)}
                <button
                  type="button"
                  onClick={() =>
                    setTimes(
                      Object.fromEntries(Object.entries(times).filter(([k]) => k !== u.final.slug)),
                    )
                  }
                  className="min-h-11 font-semibold underline"
                >
                  {text.near.change}
                </button>
              </p>
            );
          }
          return (
            <div key={u.index} className={card}>
              <h5 className="text-base font-bold">
                {newDay ? text.update.movedDayTitle(name) : text.update.movedTitle(name)}
              </h5>
              <p>{newDay ? text.update.movedDayText(from, to) : text.update.movedText(from, to)}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTimes({ ...times, [u.final.slug]: "keep" })}
                  className={outline}
                >
                  {text.update.keep(from)}
                </button>
                <button
                  type="button"
                  onClick={() => setTimes({ ...times, [u.final.slug]: "take" })}
                  className={primary}
                >
                  {text.update.take(to)}
                </button>
              </div>
            </div>
          );
        })}

        {newMarks.length > 0 &&
          (marks ? (
            <p className="flex items-center justify-between gap-2 rounded-card bg-muted p-3 text-sm">
              {marks === "take" ? text.marks.taken(newMarks.length) : text.marks.kept}
              <button
                type="button"
                onClick={() => setMarks(undefined)}
                className="min-h-11 font-semibold underline"
              >
                {text.near.change}
              </button>
            </p>
          ) : (
            <div className={card}>
              <h5 className="text-base font-bold">{text.marks.title}</h5>
              <p>{text.marks.text(newMarks.length)}</p>
              <MarkList updates={newMarks} events={events} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setMarks("keep")} className={outline}>
                  {text.marks.keep}
                </button>
                <button type="button" onClick={() => setMarks("take")} className={primary}>
                  {text.marks.take}
                </button>
              </div>
            </div>
          ))}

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

      {updates.length > 0 && (
        <section aria-labelledby="program-update" className="flex flex-col gap-3">
          <div>
            <h4 id="program-update" className="font-display text-xl uppercase">
              {text.update.title}
            </h4>
            <p className="text-sm text-muted-foreground">{text.update.intro}</p>
          </div>
          <dl className="grid grid-cols-2 gap-2">
            {(
              [
                [addedCount, text.update.finals(addedCount)],
                [newcomers, text.update.newcomers(newcomers)],
                [absents.length, text.update.absents(absents.length)],
                [moved.length, text.update.moved(moved.length)],
              ] as const
            ).map(([n, label], k) => (
              <div key={k} className="flex flex-col rounded-card bg-muted p-3">
                <dt className="order-2 text-sm text-muted-foreground">{label}</dt>
                <dd className="font-mono text-2xl font-bold">{n}</dd>
              </div>
            ))}
          </dl>
          {added.length > 0 && (
            <div className="flex flex-col divide-y divide-border rounded-card bg-card">
              <div className="p-3">
                <h5 className="font-bold">{text.update.finalsTitle}</h5>
                <p className="text-sm text-muted-foreground">{text.update.finalsHint}</p>
              </div>
              {added.slice(0, allFinals ? undefined : FINALS_SHOWN).map((i) => {
                const name = eventName(events[i]!);
                const out = declined.includes(i);
                return (
                  <div key={i} className="flex flex-col gap-2 p-3 text-sm">
                    <p>
                      <span className="font-bold">{name}</span>
                      <br />
                      {text.update.finalLine(timeOf(i), enteredCount(reads[i]!))}
                    </p>
                    <button
                      type="button"
                      aria-pressed={out}
                      onClick={() =>
                        setDeclined(out ? declined.filter((k) => k !== i) : [...declined, i])
                      }
                      className={buttonVariants({
                        variant: out ? "default" : "outline",
                        className: "h-auto min-h-11 border-2 py-2 font-bold whitespace-normal",
                      })}
                    >
                      {out ? text.update.declined(name) : text.update.decline(name)}
                    </button>
                  </div>
                );
              })}
              {!allFinals && added.length > FINALS_SHOWN && (
                <button
                  type="button"
                  onClick={() => setAllFinals(true)}
                  className="min-h-11 p-3 text-sm font-semibold underline"
                >
                  {text.update.moreFinals(added.length - FINALS_SHOWN)}
                </button>
              )}
            </div>
          )}
          {absents.length > 0 && (
            <div className="flex flex-col divide-y divide-border rounded-card bg-card">
              <div className="p-3">
                <h5 className="font-bold">{text.update.absentsTitle}</h5>
                <p className="text-sm text-muted-foreground">{text.update.absentsHint}</p>
              </div>
              {absents.map(({ a, u }) => {
                const k = absentKey(u.final.slug, a.athleteId);
                const gone = removed.includes(k);
                return (
                  <div key={k} className="flex flex-col gap-2 p-3 text-sm">
                    <p>
                      <span className="font-bold">
                        {a.name} ({a.countryCode})
                      </span>
                      , {eventName(events[u.index]!)}
                      <br />
                      <span
                        className={
                          a.podiums > 0 ? "font-semibold text-accent-text" : "font-semibold"
                        }
                      >
                        {text.update.podiums(a.podiums)}
                      </span>
                    </p>
                    {a.podiums === 0 && (
                      <button
                        type="button"
                        aria-pressed={gone}
                        onClick={() =>
                          setRemoved(gone ? removed.filter((r) => r !== k) : [...removed, k])
                        }
                        className={gone ? primary : outline}
                      >
                        {gone ? text.update.removed(a.name) : text.update.remove(a.name)}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {updates
            .filter((u) => u.final.locked)
            .map((u) => (
              <p key={u.final.slug} className="text-sm text-muted-foreground">
                {text.update.locked(eventName(events[u.index]!))}
              </p>
            ))}
        </section>
      )}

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
                  list.reduce((n, { i }) => n + enteredCount(reads[i]!), 0),
                )}
              </summary>
              <ol className="mt-2 flex flex-col divide-y divide-border rounded-card bg-card">
                {list.map(({ e, i }) => {
                  // A locked final no longer changes: nobody is created for it.
                  const create = locked.includes(i)
                    ? 0
                    : reads[i]!.filter((r) => r.status === "new").length;
                  return (
                    <li key={i}>
                      <details className="p-3">
                        <summary className="flex min-h-11 cursor-pointer items-center gap-3">
                          <span className="w-14 font-mono text-lg font-bold">{timeOf(i)}</span>
                          <span className="flex flex-col">
                            <span className="font-bold">{eventName(e)}</span>
                            <span className="text-sm text-muted-foreground">
                              {text.eventLine(enteredCount(reads[i]!), create)}
                            </span>
                          </span>
                        </summary>
                        <ul className="mt-2 flex flex-col gap-1 text-sm">
                          {e.athletes.map((line, j) => (
                            <li key={j} className="flex justify-between gap-2">
                              <span className="min-w-0 break-words">
                                {line.row.name} ({countryOf(i, j, line)})
                                {marksOf(line) && (
                                  <span className="block text-muted-foreground">
                                    {marksOf(line)}
                                  </span>
                                )}
                              </span>
                              <span className="shrink-0 text-muted-foreground">
                                {reads[i]![j]!.status === "new" && locked.includes(i)
                                  ? null
                                  : text.status[reads[i]![j]!.status]}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          onClick={() => setIgnored([...ignored, i])}
                          className={buttonVariants({
                            variant: "outline",
                            className: "mt-3 w-full border-2 font-bold",
                          })}
                        >
                          {text.unknown.ignore}
                        </button>
                      </details>
                    </li>
                  );
                })}
              </ol>
            </details>
          ))}
        {ignoredKnown.map((i) => (
          <IgnoredEvent key={i} event={events[i]!} onUndo={() => takeBack(i)} />
        ))}

        <div className="flex flex-col divide-y divide-border rounded-card bg-card">
          {toCreate.length > 0 && (
            <details className="p-3">
              <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
                <span className="font-bold">{text.toCreateList(toCreate.length)}</span>
                <span className="text-sm text-muted-foreground">{text.toCreateHint}</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {toCreate.map(({ athlete, event, line }) => (
                  <li key={athlete.index}>
                    {athlete.name} ({athlete.countryCode}), {eventName(events[event]!)}
                    {marksOf(events[event]!.athletes[line]!) &&
                      ` : ${marksOf(events[event]!.athletes[line]!)}`}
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
          {skipped.length > 0 && (
            <details className="p-3">
              <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
                <span className="font-bold">{text.skipped(skipped.length)}</span>
                <span className="text-sm text-muted-foreground">{text.skippedHint}</span>
              </summary>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {skipped.map((s, k) => (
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
        <button
          type="button"
          disabled={points > 0 || creating}
          onClick={create}
          className={buttonVariants({ size: "lg" })}
        >
          {creating ? text.creating : updates.length > 0 ? text.update.submit : text.create}
        </button>
        {createError && (
          <p role="alert" className="text-center text-sm font-semibold text-accent-text">
            {createError}
          </p>
        )}
        <p role="status" className="text-center text-sm text-muted-foreground">
          {points > 0 ? text.remaining(points) : text.ready}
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
